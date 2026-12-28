import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { verifyEsignWebhookSecret, fetchSignedArtifactFromProvider } from '@/lib/esign';
import { buildAgreementPdfKey, uploadFileToR2 } from '@/lib/r2Storage';
import { redactRawGovIds, sanitizeAuditObject } from '@/lib/validations';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { logStructuredError, toFriendlyErrorMessage } from '@/lib/auditLog';
import {
  sendAutoDealNotification,
  buildBookingTokenMessage,
  buildPurchaseMessage,
  buildSaleMessage,
} from '@/lib/messaging';

function noStoreJson(data, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: {
      'Cache-Control': 'no-store, private',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function isSafeExternalHttpsUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host === '0.0.0.0' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host === '::1' ||
      host.startsWith('[')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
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

async function resolveSignedArtifact(payload, agreement, transactionId) {
  const base64 =
    payload?.signedPdfBase64 ||
    payload?.file ||
    payload?.data?.file ||
    payload?.result?.signedPdfBase64;

  let auditPdfBuffer = null;
  if (typeof payload?.auditTrail === 'string' && payload.auditTrail.startsWith('JVBERi')) {
    auditPdfBuffer = Buffer.from(payload.auditTrail, 'base64');
  } else if (isSafeExternalHttpsUrl(payload?.auditTrailUrl)) {
    const aRes = await fetchWithTimeout(payload.auditTrailUrl, {}, 12_000).catch(() => null);
    if (aRes?.ok) auditPdfBuffer = Buffer.from(await aRes.arrayBuffer());
  }

  if (base64 && typeof base64 === 'string') {
    const cleaned = base64.replace(/^data:application\/pdf;base64,/, '');
    return { pdfBuffer: Buffer.from(cleaned, 'base64'), auditPdfBuffer, auditMeta: null };
  }

  const fileUrl =
    payload?.signedPdfUrl ||
    payload?.documentUrl ||
    payload?.data?.fileUrl ||
    payload?.result?.signedUrl;

  if (isSafeExternalHttpsUrl(fileUrl)) {
    const res = await fetchWithTimeout(fileUrl, {}, 12_000);
    if (!res.ok) {
      throw new Error(`Failed to fetch signed PDF from provider (${res.status})`);
    }
    const arr = await res.arrayBuffer();
    return { pdfBuffer: Buffer.from(arr), auditPdfBuffer, auditMeta: null };
  }

  // Webhook sent status JSON without inline PDF — fetch PDF + audit trail via Document Details API
  return await fetchSignedArtifactFromProvider({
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

    // Idempotency guard: ignore duplicate callback retries & never downgrade COMPLETED / OFFLINE_SIGNED
    if (['COMPLETED', 'OFFLINE_SIGNED'].includes(agreement.status) && agreement.signedPdfKey) {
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
      payload?.status ||
        payload?.event ||
        payload?.webhookType ||
        payload?.data?.status ||
        (payload?.error ? 'FAILED' : 'COMPLETED')
    ).toUpperCase();

    if (
      Boolean(payload?.error) ||
      ['FAILED', 'REJECTED', 'EXPIRED', 'CANCELLED', 'ERROR'].some((s) => rawStatus.includes(s))
    ) {
      const nextStatus = rawStatus.includes('EXPIRED') ? 'EXPIRED' : 'FAILED';
      const incomingTrail =
        payload?.auditTrail && typeof payload.auditTrail === 'object' && !Array.isArray(payload.auditTrail)
          ? sanitizeAuditObject(payload.auditTrail)
          : { providerStatus: rawStatus, failedAt: new Date().toISOString() };
      const safeReason = redactRawGovIds(
        payload?.reason || payload?.errorMessage || payload?.error || payload?.message || `Provider status: ${rawStatus}`
      );
      await prisma.vehicleAgreement.update({
        where: { id: agreement.id },
        data: {
          status: nextStatus,
          failureReason: safeReason,
          auditTrail: {
            ...prevTrail,
            ...incomingTrail,
          },
        },
      });
      return noStoreJson({ success: true, status: nextStatus });
    }

    const artifact = await resolveSignedArtifact(payload, agreement, transactionId);
    const signedBuffer = artifact?.pdfBuffer;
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

    let auditTrailPdfKey = prevTrail.auditTrailPdfKey || null;
    if (artifact?.auditPdfBuffer) {
      const auditKey = signedPdfKey.replace(/-signed\.pdf$/, '-audit.pdf');
      await uploadFileToR2({
        buffer: artifact.auditPdfBuffer,
        key: auditKey,
        contentType: 'application/pdf',
        metadata: {
          agreementtype: agreement.agreementType,
          vehicleid: agreement.vehicleId,
          kind: 'audit-trail',
        },
      }).then(() => {
        auditTrailPdfKey = auditKey;
      }).catch(() => {});
    }

    const maskedAadhaar =
      sanitizeMaskedAadhaar(
        payload?.maskedAadhaar ||
        payload?.data?.maskedAadhaar ||
        agreement.maskedAadhaar
      ) || null;

    const completedTrail =
      payload?.auditTrail && typeof payload.auditTrail === 'object' && !Array.isArray(payload.auditTrail)
        ? sanitizeAuditObject(payload.auditTrail)
        : sanitizeAuditObject({
            provider: agreement.esignProvider,
            transactionId: transactionId || agreement.esignTransactionId,
            receivedAt: new Date().toISOString(),
            ...(artifact?.auditMeta || {}),
          });
    if (auditTrailPdfKey) {
      completedTrail.auditTrailPdfKey = auditTrailPdfKey;
    }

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

      const templateParams =
        agreement.agreementType === 'BOOKING_TOKEN'
          ? [
              agreement.signerName || 'Customer',
              vehicleLabel,
              Number(agreement.token?.amount || agreement.dealAmount || 0).toLocaleString('en-IN'),
              Number(agreement.token?.agreedSalePrice || agreement.dealAmount || 0).toLocaleString('en-IN'),
            ]
          : agreement.agreementType === 'PURCHASE'
            ? [
                agreement.signerName || 'Customer',
                vehicleLabel,
                Number(agreement.dealAmount || 0).toLocaleString('en-IN'),
                Math.max(0, Number(agreement.vehicle.purchasePendingBalance || 0)).toLocaleString('en-IN'),
              ]
            : [
                agreement.signerName || 'Customer',
                vehicleLabel,
                Number(agreement.dealAmount || 0).toLocaleString('en-IN'),
                Math.max(0, Number(agreement.vehicle.salePendingBalance || 0)).toLocaleString('en-IN'),
              ];

      await sendAutoDealNotification({
        eventType: agreement.agreementType,
        mobile: agreement.signerMobile,
        referenceId: agreement.id,
        templateParams,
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
            const pendingBalance = Math.max(0, Number(agreement.vehicle.purchasePendingBalance || 0));
            return buildPurchaseMessage({
              sellerName: agreement.signerName,
              vehicleLabel,
              purchasePrice: agreement.dealAmount,
              paidAmount: Math.max(0, Number(agreement.dealAmount || 0) - pendingBalance),
              pendingBalance,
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
    logStructuredError({ route: '/api/esign/webhook', error });
    return noStoreJson(
      { error: toFriendlyErrorMessage(error, 'Webhook processing failed.') },
      500
    );
  }
}
