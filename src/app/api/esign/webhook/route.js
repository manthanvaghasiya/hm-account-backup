import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import prisma from '@/lib/prisma';
import {
  verifyEsignWebhookSecret,
  fetchSignedArtifactFromProvider,
  hasValidPdfSignature,
  isAgreementTrulyCompleted,
} from '@/lib/esign';
import { buildAgreementPdfKey, uploadFileToR2, deleteFileFromR2, isSafeDocumentKey } from '@/lib/r2Storage';
import { driveConfigured, driveUploadVerified } from '@/lib/googleDrive';
import { resolveCarFolderParts } from '@/lib/driveCarFolder';
import { redactRawGovIds, sanitizeAuditObject } from '@/lib/validations';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { logStructuredError, toFriendlyErrorMessage } from '@/lib/auditLog';
import {
  sendAutoDealNotification,
  sendMetaWhatsAppDocumentTemplate,
  resolveWhatsAppTemplateName,
  resolveSignedDocumentTemplateCandidates,
  buildSignedDocumentTemplateParams,
  getWhatsAppCloudToken,
  buildBookingTokenMessage,
  buildPurchaseMessage,
  buildSaleMessage,
  cleanTenDigitMobile,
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

    let payload;
    try {
      payload = JSON.parse(rawBody || '{}');
    } catch {
      return noStoreJson({ error: 'Malformed JSON webhook payload.' }, 400);
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return noStoreJson({ error: 'Invalid webhook payload object.' }, 400);
    }
    const transactionId =
      payload?.transactionId ||
      payload?.documentId ||
      payload?.data?.documentId ||
      payload?.data?.document?.id ||
      payload?.result?.transactionId ||
      null;
    const agreementId =
      payload?.agreementId ||
      payload?.irn ||
      payload?.referenceId ||
      payload?.data?.irn ||
      payload?.data?.document?.irn ||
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
        payload?.data?.document?.status ||
        (payload?.error ? 'FAILED' : '')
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
      await prisma.vehicleAgreement.updateMany({
        where: {
          id: agreement.id,
          status: { notIn: ['COMPLETED', 'OFFLINE_SIGNED'] },
        },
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

    // Ignore non-terminal informational webhooks (SENT, VIEWED, OPENED, REMINDER, INVITEE_NOTIFIED, etc.)
    // so an unsigned document is NEVER mistakenly marked COMPLETED.
    const isNonTerminalEvent =
      rawStatus &&
      ['SENT', 'VIEWED', 'OPENED', 'CREATED', 'DRAFT', 'PENDING', 'REMINDER', 'NOTIFIED', 'INITIATED'].some((s) =>
        rawStatus.includes(s)
      ) &&
      !['COMPLETED', 'SIGNED'].some((s) => rawStatus.includes(s));
    if (isNonTerminalEvent) {
      return noStoreJson({ success: true, ignored: true, status: agreement.status, event: rawStatus });
    }

    const artifact = await resolveSignedArtifact(payload, agreement, transactionId);
    const signedBuffer = artifact?.pdfBuffer;
    const providerVerified = artifact?.providerStatus
      ? isAgreementTrulyCompleted({
          provider: agreement.esignProvider,
          providerStatus: artifact.providerStatus,
          invitationsSummary: artifact.invitationsSummary,
          pdfBuffer: signedBuffer,
        })
      : hasValidPdfSignature(signedBuffer);

    if (!providerVerified) {
      return noStoreJson(
        {
          success: true,
          pending: true,
          status: agreement.status,
          providerStatus: artifact?.providerStatus || rawStatus || 'PENDING',
          note: 'Document does not have a completed cryptographic digital signature yet.',
        },
        200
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
    if (
      artifact?.auditPdfBuffer &&
      artifact.auditPdfBuffer.length >= 100 &&
      artifact.auditPdfBuffer.subarray(0, 5).toString('ascii') === '%PDF-'
    ) {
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

    // Best-effort Google Drive mirror (Primary Archive) + Option A Auto-Clean of redundant unsigned R2 draft
    let cleanedUnsignedKey = false;
    if (driveConfigured() && agreement.vehicle?.registration) {
      try {
        const section = agreement.agreementType === 'PURCHASE' ? 'PURCHASE E-SIGN DOC' : 'HARIRAM KARAR';
        const yearHint = agreement.vehicle.purchaseDate
          ? new Date(agreement.vehicle.purchaseDate).getFullYear()
          : undefined;
        const folderParts = await resolveCarFolderParts({
          section,
          registration: agreement.vehicle.registration,
          carLabel: `${agreement.vehicle.make || ''} ${agreement.vehicle.model || ''}`.trim(),
          yearHints: yearHint ? [yearHint] : [],
        });
        const safeReg = agreement.vehicle.registration.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
        const uploaded = await driveUploadVerified({
          folderParts,
          fileName: `${safeReg}-${agreement.agreementType}-SIGNED.pdf`,
          buffer: signedBuffer,
          replaceExisting: true,
        });
        if (uploaded?.path) {
          completedTrail.drivePath = uploaded.path;
          if (
            artifact?.auditPdfBuffer &&
            artifact.auditPdfBuffer.length >= 100 &&
            artifact.auditPdfBuffer.subarray(0, 5).toString('ascii') === '%PDF-'
          ) {
            const auditUp = await driveUploadVerified({
              folderParts,
              fileName: `${safeReg}-${agreement.agreementType}-AUDIT.pdf`,
              buffer: artifact.auditPdfBuffer,
              replaceExisting: true,
            }).catch(() => null);
            if (auditUp?.path) completedTrail.driveAuditPath = auditUp.path;
          }
          if (agreement.unsignedPdfKey && isSafeDocumentKey(agreement.unsignedPdfKey)) {
            await deleteFileFromR2(agreement.unsignedPdfKey)
              .then(() => {
                cleanedUnsignedKey = true;
                completedTrail.unsignedCleanedFromR2 = true;
              })
              .catch(() => {});
          }
        }
      } catch {}
    }

    // Atomic completion claim: prevents webhook and POLL_V33 racing into duplicate Drive uploads or WhatsApp sends
    const claim = await prisma.vehicleAgreement.updateMany({
      where: {
        id: agreement.id,
        status: { notIn: ['COMPLETED', 'OFFLINE_SIGNED'] },
      },
      data: {
        signedPdfKey,
        ...(cleanedUnsignedKey ? { unsignedPdfKey: null } : {}),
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
    if (claim.count === 0) {
      return noStoreJson({
        success: true,
        alreadyCompleted: true,
        agreementId: agreement.id,
        status: 'COMPLETED',
      });
    }
    const updated = await prisma.vehicleAgreement.findUnique({ where: { id: agreement.id } });
    try {
      revalidatePath('/inventory');
      revalidatePath('/agreements');
      revalidatePath('/bill-desk');
      revalidatePath('/profit');
    } catch {}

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

      const notifyLang = process.env.AUTO_NOTIFY_LANG || 'EN';
      const buildFallbackText = (lang) => {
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
      };

      // Try sending the permanent signed PDF as a WhatsApp DOCUMENT header when configured
      const templateCandidates =
        agreement.agreementType === 'PURCHASE' || agreement.agreementType === 'SALE'
          ? resolveSignedDocumentTemplateCandidates(agreement.agreementType)
          : [resolveWhatsAppTemplateName(agreement.agreementType)].filter(Boolean);
      const mobile10 = cleanTenDigitMobile(agreement.signerMobile);
      let pdfSent = false;
      if (templateCandidates.length > 0 && mobile10 && getWhatsAppCloudToken() && process.env.WHATSAPP_PHONE_NUMBER_ID) {
        const safeReg = String(agreement.vehicle.registration || 'UNREG').replace(/[^A-Za-z0-9_-]/g, '').toUpperCase();
        const fileName = `Hariram-${agreement.agreementType}-${safeReg}-signed.pdf`;
        let lastDocRes = null;
        let usedTemplateName = templateCandidates[0];
        const docBodyParams = buildSignedDocumentTemplateParams({
          signerName: agreement.signerName,
          vehicleLabel,
        });
        for (const candidateName of templateCandidates) {
          usedTemplateName = candidateName;
          lastDocRes = await sendMetaWhatsAppDocumentTemplate({
            mobile: mobile10,
            pdfBuffer: signedBuffer,
            fileName,
            templateName: candidateName,
            bodyParams: candidateName === 'purchase_signed_document_v2' ||
              candidateName === 'sell_signed_document_v2' ||
              candidateName === 'signed_document' ||
              candidateName === 'sell_signed_document'
              ? docBodyParams
              : templateParams,
            lang: notifyLang,
          }).catch((err) => ({ success: false, error: err?.message || 'Document send failed' }));
          if (lastDocRes?.success) break;
        }
        const docRes = lastDocRes;

        await prisma.messageLog
          .create({
            data: {
              channel: 'WHATSAPP',
              eventType: agreement.agreementType,
              recipientMobile: mobile10,
              referenceId: agreement.id,
              provider: 'META_CLOUD_DOC',
              status: docRes?.success ? 'SENT' : 'FAILED',
              errorMessage: docRes?.success ? null : redactRawGovIds(docRes?.error || 'PDF template send failed'),
              payload: {
                fileName,
                templateName: usedTemplateName,
                attemptedTemplates: templateCandidates,
                message: buildFallbackText(notifyLang),
                lang: notifyLang,
              },
            },
          })
          .catch(() => {});

        pdfSent = Boolean(docRes?.success);
      }

      if (!pdfSent) {
        await sendAutoDealNotification({
          eventType: agreement.agreementType,
          mobile: agreement.signerMobile,
          referenceId: agreement.id,
          templateParams,
          buildMessage: buildFallbackText,
        });
      }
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
