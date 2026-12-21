import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { verifyEsignWebhookSecret, fetchSignedPdfFromProvider } from '@/lib/esign';
import { buildAgreementPdfKey, uploadFileToR2 } from '@/lib/r2Storage';
import {
  sendAutoDealNotification,
  buildBookingTokenMessage,
  buildPurchaseMessage,
  buildSaleMessage,
} from '@/lib/messaging';

function noStoreJson(data, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

function sanitizeMaskedAadhaar(raw) {
  if (!raw) return null;
  const digits = String(raw).replace(/[^\d]/g, '');
  if (digits.length >= 4) {
    return `XXXX-XXXX-${digits.slice(-4)}`;
  }
  const cleaned = String(raw).trim();
  if (/^X{4}[- ]?X{4}[- ]?\d{4}$/i.test(cleaned)) {
    return cleaned.toUpperCase().replace(/\s+/g, '-');
  }
  return null;
}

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
      return noStoreJson({ error: 'Invalid or unconfigured webhook secret.' }, 401);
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
      return noStoreJson({ error: 'Missing transactionId or agreementId.' }, 400);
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
      return noStoreJson({ error: 'Agreement record not found.' }, 404);
    }

    // Idempotency guard: ignore duplicate callback retries once already finalized
    if (agreement.status === 'COMPLETED' && agreement.signedPdfKey) {
      return noStoreJson({
        success: true,
        alreadyCompleted: true,
        agreementId: agreement.id,
        status: agreement.status,
        signedPdfKey: agreement.signedPdfKey,
      });
    }

    const prevTrail =
      agreement.auditTrail &&
      typeof agreement.auditTrail === 'object' &&
      !Array.isArray(agreement.auditTrail)
        ? agreement.auditTrail
        : {};

    const rawStatus = String(
      payload?.status || payload?.event || payload?.data?.status || 'COMPLETED'
    ).toUpperCase();

    if (['FAILED', 'REJECTED', 'EXPIRED', 'CANCELLED'].some((s) => rawStatus.includes(s))) {
      const nextStatus = rawStatus.includes('EXPIRED') ? 'EXPIRED' : 'FAILED';
      const incomingTrail =
        payload?.auditTrail && typeof payload.auditTrail === 'object' && !Array.isArray(payload.auditTrail)
          ? payload.auditTrail
          : { providerStatus: rawStatus, failedAt: new Date().toISOString() };
      await prisma.vehicleAgreement.update({
        where: { id: agreement.id },
        data: {
          status: nextStatus,
          failureReason: payload?.reason || payload?.message || `Provider status: ${rawStatus}`,
          auditTrail: {
            ...prevTrail,
            ...incomingTrail,
          },
        },
      });
      return noStoreJson({ success: true, status: nextStatus });
    }

    const signedBuffer = await resolveSignedPdfBuffer(payload, agreement, transactionId);
    if (!signedBuffer) {
      return noStoreJson(
        { error: 'Signed PDF payload or URL could not be retrieved from webhook or provider API.' },
        400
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
      sanitizeMaskedAadhaar(
        payload?.maskedAadhaar ||
        payload?.data?.maskedAadhaar ||
        agreement.maskedAadhaar
      ) || null;

    const completedTrail =
      payload?.auditTrail && typeof payload.auditTrail === 'object' && !Array.isArray(payload.auditTrail)
        ? payload.auditTrail
        : {
            provider: agreement.esignProvider,
            transactionId: transactionId || agreement.esignTransactionId,
            receivedAt: new Date().toISOString(),
          };

    const updated = await prisma.vehicleAgreement.update({
      where: { id: agreement.id },
      data: {
        signedPdfKey,
        maskedAadhaar,
        status: 'COMPLETED',
        signedAt: new Date(),
        failureReason: null,
        auditTrail: {
          ...prevTrail,
          ...completedTrail,
        },
      },
    });

    // Best-effort automated deal confirmation (WhatsApp primary, SMS fallback, deduplicated)
    if (agreement.signerMobile && agreement.vehicle) {
      const vehicleLabel = `${agreement.vehicle.make} ${agreement.vehicle.model}${
        agreement.vehicle.registration ? ` (${agreement.vehicle.registration})` : ''
      }`;

      await sendAutoDealNotification({
        eventType: agreement.agreementType,
        mobile: agreement.signerMobile,
        referenceId: agreement.id,
        buildMessage: (lang) => {
          if (agreement.agreementType === 'BOOKING_TOKEN') {
            return buildBookingTokenMessage({
              customerName: agreement.signerName,
              vehicleLabel,
              tokenAmount: agreement.token?.amount || agreement.dealAmount,
              agreedSalePrice: agreement.token?.agreedSalePrice,
              lang,
            });
          }
          if (agreement.agreementType === 'PURCHASE') {
            return buildPurchaseMessage({
              sellerName: agreement.signerName,
              vehicleLabel,
              purchasePrice: agreement.dealAmount,
              lang,
            });
          }
          return buildSaleMessage({
            customerName: agreement.signerName,
            vehicleLabel,
            salePrice: agreement.dealAmount,
            pendingBalance: agreement.vehicle.salePendingBalance,
            lang,
          });
        },
      });
    }

    return noStoreJson({
      success: true,
      agreementId: updated.id,
      status: updated.status,
      signedPdfKey: updated.signedPdfKey,
    });
  } catch (error) {
    console.error('e-Sign webhook error:', error);
    return noStoreJson({ error: error.message || 'Webhook processing failed.' }, 500);
  }
}
