import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { verifyEsignWebhookSecret, fetchSignedPdfFromProvider } from '@/lib/esign';
import { buildAgreementPdfKey, uploadFileToR2 } from '@/lib/r2Storage';
import {
  sendDealNotification,
  buildBookingTokenMessage,
  buildPurchaseMessage,
  buildSaleMessage,
} from '@/lib/messaging';

async function resolveSignedPdfBuffer(payload, agreement, transactionId) {
  const base64 =
    payload?.signedPdfBase64 ||
    payload?.file ||
    payload?.data?.file ||
    payload?.result?.signedPdfBase64;

  if (base64 && typeof base64 === 'string') {
    const cleaned = base64.replace(/^data:application\/pdf;base64,/, '');
    return Buffer.from(cleaned, 'base64');
  }

  const fileUrl =
    payload?.signedPdfUrl ||
    payload?.documentUrl ||
    payload?.data?.fileUrl ||
    payload?.result?.signedUrl;

  if (fileUrl && typeof fileUrl === 'string' && fileUrl.startsWith('https://')) {
    const res = await fetch(fileUrl);
    if (!res.ok) {
      throw new Error(`Failed to fetch signed PDF from provider (${res.status})`);
    }
    const arr = await res.arrayBuffer();
    return Buffer.from(arr);
  }

  // Webhook sent status JSON without inline PDF — fetch via provider Document Details API
  return await fetchSignedPdfFromProvider({
    provider: agreement?.esignProvider,
    transactionId: transactionId || agreement?.esignTransactionId,
  });
}

export async function POST(request) {
  try {
    const rawBody = await request.text();
    if (!verifyEsignWebhookSecret(request, rawBody)) {
      return NextResponse.json({ error: 'Invalid or unconfigured webhook secret.' }, { status: 401 });
    }

    const payload = JSON.parse(rawBody || '{}');
    const transactionId =
      payload?.transactionId ||
      payload?.documentId ||
      payload?.data?.documentId ||
      payload?.result?.transactionId ||
      null;
    const agreementId =
      payload?.agreementId ||
      payload?.irn ||
      payload?.referenceId ||
      payload?.data?.irn ||
      null;

    if (!transactionId && !agreementId) {
      return NextResponse.json(
        { error: 'Missing transactionId or agreementId.' },
        { status: 400 }
      );
    }

    const agreement = await prisma.vehicleAgreement.findFirst({
      where: transactionId
        ? { OR: [{ esignTransactionId: transactionId }, ...(agreementId ? [{ id: agreementId }] : [])] }
        : { id: agreementId },
      include: {
        vehicle: true,
        token: true,
      },
    });

    if (!agreement) {
      return NextResponse.json({ error: 'Agreement record not found.' }, { status: 404 });
    }

    // Idempotency guard: ignore duplicate callback retries once already finalized
    if (agreement.status === 'COMPLETED' && agreement.signedPdfKey) {
      return NextResponse.json({
        success: true,
        alreadyCompleted: true,
        agreementId: agreement.id,
        status: agreement.status,
        signedPdfKey: agreement.signedPdfKey,
      });
    }

    const rawStatus = String(
      payload?.status || payload?.event || payload?.data?.status || 'COMPLETED'
    ).toUpperCase();

    if (['FAILED', 'REJECTED', 'EXPIRED', 'CANCELLED'].some((s) => rawStatus.includes(s))) {
      const nextStatus = rawStatus.includes('EXPIRED') ? 'EXPIRED' : 'FAILED';
      await prisma.vehicleAgreement.update({
        where: { id: agreement.id },
        data: {
          status: nextStatus,
          failureReason: payload?.reason || payload?.message || `Provider status: ${rawStatus}`,
          auditTrail: payload?.auditTrail || payload,
        },
      });
      return NextResponse.json({ success: true, status: nextStatus });
    }

    const signedBuffer = await resolveSignedPdfBuffer(payload, agreement, transactionId);
    if (!signedBuffer) {
      return NextResponse.json(
        { error: 'Signed PDF payload or URL could not be retrieved from webhook or provider API.' },
        { status: 400 }
      );
    }

    const signedPdfKey = buildAgreementPdfKey({
      vehicleId: agreement.vehicleId,
      agreementId: agreement.id,
      signed: true,
    });

    await uploadFileToR2({
      buffer: signedBuffer,
      key: signedPdfKey,
      contentType: 'application/pdf',
      metadata: {
        agreementtype: agreement.agreementType,
        vehicleid: agreement.vehicleId,
        signed: 'true',
      },
    });

    const maskedAadhaar =
      payload?.maskedAadhaar ||
      payload?.data?.maskedAadhaar ||
      agreement.maskedAadhaar ||
      null;

    const updated = await prisma.vehicleAgreement.update({
      where: { id: agreement.id },
      data: {
        signedPdfKey,
        maskedAadhaar,
        status: 'COMPLETED',
        signedAt: new Date(),
        failureReason: null,
        auditTrail: payload?.auditTrail || {
          provider: agreement.esignProvider,
          transactionId: transactionId || agreement.esignTransactionId,
          receivedAt: new Date().toISOString(),
        },
      },
    });

    // Best-effort automated deal SMS confirmation once signed
    if (agreement.signerMobile && agreement.vehicle) {
      const vehicleLabel = `${agreement.vehicle.make} ${agreement.vehicle.model}${
        agreement.vehicle.registration ? ` (${agreement.vehicle.registration})` : ''
      }`;
      let msg = '';
      if (agreement.agreementType === 'BOOKING_TOKEN') {
        msg = buildBookingTokenMessage({
          customerName: agreement.signerName,
          vehicleLabel,
          tokenAmount: agreement.token?.amount || agreement.dealAmount,
          agreedSalePrice: agreement.token?.agreedSalePrice,
        });
      } else if (agreement.agreementType === 'PURCHASE') {
        msg = buildPurchaseMessage({
          sellerName: agreement.signerName,
          vehicleLabel,
          purchasePrice: agreement.dealAmount,
        });
      } else {
        msg = buildSaleMessage({
          customerName: agreement.signerName,
          vehicleLabel,
          salePrice: agreement.dealAmount,
          pendingBalance: agreement.vehicle.salePendingBalance,
        });
      }

      await sendDealNotification({
        channel: 'SMS',
        eventType: agreement.agreementType,
        mobile: agreement.signerMobile,
        message: msg,
        referenceId: agreement.id,
      });
    }

    return NextResponse.json({
      success: true,
      agreementId: updated.id,
      status: updated.status,
      signedPdfKey: updated.signedPdfKey,
    });
  } catch (error) {
    console.error('e-Sign webhook error:', error);
    return NextResponse.json(
      { error: error.message || 'Webhook processing failed.' },
      { status: 500 }
    );
  }
}
