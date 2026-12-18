'use server';

import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/authGuard';
import { revalidatePath } from 'next/cache';
import { generateAgreementPdfBuffer } from '@/lib/pdfAgreement';
import {
  buildAgreementPdfKey,
  uploadFileToR2,
  getFileBufferFromR2,
  deleteFileFromR2,
  isSafeDocumentKey,
} from '@/lib/r2Storage';
import { createEmbeddedEsignSession } from '@/lib/esign';
import {
  sendDealNotification,
  buildEsignLinkMessage,
  buildBookingTokenMessage,
  buildPurchaseMessage,
  buildSaleMessage,
} from '@/lib/messaging';
import { headers } from 'next/headers';

function serializeAgreement(a) {
  if (!a) return null;
  const { vehicle: _rawVehicle, token: _rawToken, ...rest } = a;
  return {
    ...rest,
    dealAmount: Number(a.dealAmount || 0),
    signedAt: a.signedAt ? a.signedAt.toISOString() : null,
    createdAt: a.createdAt ? a.createdAt.toISOString() : null,
    updatedAt: a.updatedAt ? a.updatedAt.toISOString() : null,
  };
}

/**
 * Generates (or refreshes an unsigned draft) A4 PDF agreement and saves it to Cloudflare R2.
 */
export async function generateVehicleAgreement({
  vehicleId,
  tokenId = null,
  agreementType = 'SALE',
  checklistDocs = null,
  forceRegenerate = false,
}) {
  try {
    await requireAdmin();

    if (!vehicleId || !['PURCHASE', 'SALE', 'BOOKING_TOKEN'].includes(agreementType)) {
      return { success: false, error: 'Invalid vehicle or agreement type.' };
    }

    const vehicle = await prisma.vehicle.findUnique({
      where: { id: vehicleId },
      include: {
        tokens: { orderBy: { createdAt: 'desc' } },
        agreements: { orderBy: { createdAt: 'desc' } },
      },
    });

    if (!vehicle) {
      return { success: false, error: 'Vehicle not found.' };
    }

    // If a signed agreement already exists and forceRegenerate isn't requested, return it.
    const existingMatching = vehicle.agreements.find(
      (a) =>
        a.agreementType === agreementType &&
        (agreementType !== 'BOOKING_TOKEN' || !tokenId || a.tokenId === tokenId)
    );

    if (
      existingMatching &&
      !forceRegenerate &&
      ['COMPLETED', 'OFFLINE_SIGNED'].includes(existingMatching.status)
    ) {
      return { success: true, agreement: serializeAgreement(existingMatching) };
    }

    let partyType = 'CUSTOMER';
    let partyName = 'Customer';
    let partyMobile = '';
    let dealDate = new Date();
    let financials = {};
    let resolvedTokenId = tokenId || null;

    if (agreementType === 'PURCHASE') {
      partyType = vehicle.purchasePartyType || 'CUSTOMER';
      partyName = vehicle.sellerName || 'Seller';
      partyMobile = vehicle.sellerMobile || '';
      dealDate = vehicle.purchaseDate || new Date();
      const totalAmount = Number(vehicle.purchasePrice || 0);
      const pendingAmount = Number(vehicle.purchasePendingBalance || 0);
      financials = {
        totalAmount,
        paidAmount: Math.max(0, totalAmount - pendingAmount),
        pendingAmount,
      };
    } else if (agreementType === 'SALE') {
      if (vehicle.status !== 'SOLD' || !vehicle.salePrice) {
        return { success: false, error: 'Vehicle must be marked as SOLD before generating a Sale Agreement.' };
      }
      partyType = vehicle.salePartyType || 'CUSTOMER';
      partyName = vehicle.customerName || 'Buyer';
      partyMobile = vehicle.customerMobile || '';
      dealDate = vehicle.saleDate || new Date();
      const totalAmount = Number(vehicle.salePrice || 0);
      const pendingAmount = Number(vehicle.salePendingBalance || 0);
      financials = {
        totalAmount,
        paidAmount: Math.max(0, totalAmount - pendingAmount),
        pendingAmount,
      };
    } else {
      const token =
        (tokenId && vehicle.tokens.find((t) => t.id === tokenId)) ||
        vehicle.tokens.find((t) => t.status === 'ACTIVE') ||
        vehicle.tokens[0];

      if (!token) {
        return { success: false, error: 'No booking token found for this vehicle.' };
      }

      resolvedTokenId = token.id;
      partyType = token.partyType || 'CUSTOMER';
      partyName = token.customerName || 'Customer';
      partyMobile = token.customerMobile || '';
      dealDate = token.date || new Date();
      const tokenAmt = Number(token.amount || 0);
      const agreedSalePrice = token.agreedSalePrice ? Number(token.agreedSalePrice) : null;
      financials = {
        agreedSalePrice,
        totalAmount: agreedSalePrice || tokenAmt,
        paidAmount: tokenAmt,
        pendingAmount: agreedSalePrice ? Math.max(0, agreedSalePrice - tokenAmt) : 0,
      };
    }

    const docsSnapshot = Array.isArray(checklistDocs)
      ? checklistDocs
      : Array.isArray(vehicle.receivedDocs)
      ? vehicle.receivedDocs
      : [];
    const uploadedDocsCount = Array.isArray(vehicle.uploadedDocs)
      ? vehicle.uploadedDocs.length
      : 0;

    // Create or reuse an unsigned DRAFT record first to obtain agreementId
    let agreementRecord;
    if (existingMatching && ['DRAFT', 'FAILED', 'EXPIRED'].includes(existingMatching.status)) {
      const prevTrail =
        existingMatching.auditTrail &&
        typeof existingMatching.auditTrail === 'object' &&
        !Array.isArray(existingMatching.auditTrail)
          ? existingMatching.auditTrail
          : {};
      agreementRecord = await prisma.vehicleAgreement.update({
        where: { id: existingMatching.id },
        data: {
          partyType,
          signerName: partyName,
          signerMobile: partyMobile,
          dealAmount: financials.totalAmount,
          checklistDocs: docsSnapshot,
          status: 'DRAFT',
          failureReason: null,
          auditTrail: {
            ...prevTrail,
            outdated: false,
            regeneratedAt: new Date().toISOString(),
          },
        },
      });
    } else {
      agreementRecord = await prisma.vehicleAgreement.create({
        data: {
          vehicleId: vehicle.id,
          tokenId: resolvedTokenId,
          agreementType,
          partyType,
          signerName: partyName,
          signerMobile: partyMobile,
          dealAmount: financials.totalAmount,
          checklistDocs: docsSnapshot,
          status: 'DRAFT',
        },
      });
    }

    const pdfBuffer = await generateAgreementPdfBuffer({
      agreementId: agreementRecord.id,
      agreementType,
      partyType,
      dealDate,
      partyName,
      partyMobile,
      vehicle: {
        id: vehicle.id,
        make: vehicle.make,
        model: vehicle.model,
        year: vehicle.year,
        registration: vehicle.registration,
      },
      financials,
      checklistDocs: docsSnapshot,
      uploadedDocsCount,
    });

    const pdfKey = buildAgreementPdfKey({
      vehicleId: vehicle.id,
      agreementId: agreementRecord.id,
      signed: false,
    });

    await uploadFileToR2({
      buffer: pdfBuffer,
      key: pdfKey,
      contentType: 'application/pdf',
      metadata: {
        agreementtype: agreementType,
        vehicleid: vehicle.id,
      },
    });

    const updated = await prisma.vehicleAgreement.update({
      where: { id: agreementRecord.id },
      data: {
        unsignedPdfKey: pdfKey,
      },
    });

    revalidatePath('/inventory');
    return {
      success: true,
      agreement: serializeAgreement(updated),
    };
  } catch (error) {
    console.error('Failed to generate vehicle agreement PDF:', error);
    return {
      success: false,
      error: error.message || 'Failed to generate agreement PDF.',
    };
  }
}

export async function getVehicleAgreements(vehicleId) {
  try {
    await requireAdmin();
    const list = await prisma.vehicleAgreement.findMany({
      where: { vehicleId },
      orderBy: { createdAt: 'desc' },
    });
    return {
      success: true,
      agreements: list.map(serializeAgreement),
    };
  } catch (error) {
    console.error('Failed to fetch vehicle agreements:', error);
    return { success: false, error: 'Failed to load agreements.' };
  }
}

export async function saveOfflineSignedAgreement({ agreementId, signedFileKey }) {
  try {
    await requireAdmin();
    if (!agreementId || !isSafeDocumentKey(signedFileKey)) {
      return { success: false, error: 'Invalid agreement or uploaded file key.' };
    }

    const existingBefore = await prisma.vehicleAgreement.findUnique({
      where: { id: agreementId },
      select: { status: true },
    });

    const updated = await prisma.vehicleAgreement.update({
      where: { id: agreementId },
      data: {
        signedPdfKey: signedFileKey,
        esignProvider: 'OFFLINE',
        status: 'OFFLINE_SIGNED',
        signedAt: new Date(),
      },
      include: { vehicle: true, token: true },
    });

    if (
      updated.signerMobile &&
      updated.vehicle &&
      existingBefore &&
      !['COMPLETED', 'OFFLINE_SIGNED'].includes(existingBefore.status)
    ) {
      const vehicleLabel = `${updated.vehicle.make} ${updated.vehicle.model}${
        updated.vehicle.registration ? ` (${updated.vehicle.registration})` : ''
      }`;
      const msg =
        updated.agreementType === 'BOOKING_TOKEN'
          ? buildBookingTokenMessage({
              customerName: updated.signerName,
              vehicleLabel,
              tokenAmount: updated.token?.amount || updated.dealAmount,
              agreedSalePrice: updated.token?.agreedSalePrice,
            })
          : updated.agreementType === 'PURCHASE'
          ? buildPurchaseMessage({
              sellerName: updated.signerName,
              vehicleLabel,
              purchasePrice: updated.dealAmount,
            })
          : buildSaleMessage({
              customerName: updated.signerName,
              vehicleLabel,
              salePrice: updated.dealAmount,
              pendingBalance: updated.vehicle.salePendingBalance,
            });
      await sendDealNotification({
        channel: 'SMS',
        eventType: updated.agreementType,
        mobile: updated.signerMobile,
        message: msg,
        referenceId: updated.id,
      }).catch(() => {});
    }

    revalidatePath('/inventory');
    return {
      success: true,
      agreement: serializeAgreement(updated),
    };
  } catch (error) {
    console.error('Failed to save offline signed agreement:', error);
    return { success: false, error: 'Failed to attach offline signed copy.' };
  }
}

export async function cancelOfflineSignedAgreement({ agreementId }) {
  try {
    await requireAdmin();
    if (!agreementId) {
      return { success: false, error: 'Agreement ID is required.' };
    }

    const existing = await prisma.vehicleAgreement.findUnique({
      where: { id: agreementId },
    });
    if (!existing) {
      return { success: false, error: 'Agreement not found.' };
    }
    if (existing.status !== 'OFFLINE_SIGNED') {
      return { success: false, error: 'Only offline wet-signed agreements can be cancelled.' };
    }

    const oldSignedKey = existing.signedPdfKey;
    const prevTrail =
      existing.auditTrail && typeof existing.auditTrail === 'object' && !Array.isArray(existing.auditTrail)
        ? existing.auditTrail
        : {};

    const reverted = await prisma.vehicleAgreement.update({
      where: { id: agreementId },
      data: {
        signedPdfKey: null,
        esignProvider: 'LEEGALITY',
        status: 'DRAFT',
        signedAt: null,
        failureReason: null,
        auditTrail: {
          ...prevTrail,
          offlineCancelledAt: new Date().toISOString(),
        },
      },
    });

    if (oldSignedKey && isSafeDocumentKey(oldSignedKey)) {
      await deleteFileFromR2(oldSignedKey).catch(() => {});
    }

    revalidatePath('/inventory');
    return {
      success: true,
      agreement: serializeAgreement(reverted),
    };
  } catch (error) {
    console.error('Failed to cancel offline signed agreement:', error);
    return { success: false, error: 'Failed to cancel offline wet-signed copy.' };
  }
}

async function resolveBaseUrl() {
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '');
  }
  const hdrs = await headers();
  const host = hdrs.get('x-forwarded-host') || hdrs.get('host') || 'localhost:3000';
  const proto = hdrs.get('x-forwarded-proto') || (host.includes('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}

/**
 * Initiates a No-Email In-App Embedded Aadhaar e-Sign session for an agreement.
 */
export async function initiateInAppEsign({ agreementId }) {
  try {
    await requireAdmin();
    const agreement = await prisma.vehicleAgreement.findUnique({
      where: { id: agreementId },
    });

    if (!agreement) {
      return { success: false, error: 'Agreement not found.' };
    }
    if (agreement.partyType === 'DEALER') {
      return { success: false, error: 'Dealer agreements skip Aadhaar OTP e-Sign.' };
    }
    if (['COMPLETED', 'OFFLINE_SIGNED'].includes(agreement.status)) {
      return { success: true, agreement: serializeAgreement(agreement), signingUrl: agreement.signingUrl };
    }
    if (!agreement.unsignedPdfKey) {
      return { success: false, error: 'Draft PDF has not been generated yet.' };
    }

    const { buffer } = await getFileBufferFromR2(agreement.unsignedPdfKey);
    const baseUrl = await resolveBaseUrl();
    const session = await createEmbeddedEsignSession({
      agreement,
      pdfBuffer: buffer,
      baseUrl,
    });

    const updated = await prisma.vehicleAgreement.update({
      where: { id: agreement.id },
      data: {
        esignProvider: session.provider,
        esignTransactionId: session.transactionId,
        signingUrl: session.signingUrl,
        status: 'PENDING_SIGN',
        failureReason: null,
      },
    });

    revalidatePath('/inventory');
    return {
      success: true,
      agreement: serializeAgreement(updated),
      signingUrl: session.signingUrl,
    };
  } catch (error) {
    console.error('Failed to initiate in-app e-Sign:', error);
    return { success: false, error: error.message || 'Could not start Aadhaar e-Sign.' };
  }
}

/**
 * Returns the latest status of an agreement (used for live polling during signing).
 */
export async function getAgreementStatus(agreementId) {
  try {
    await requireAdmin();
    const agreement = await prisma.vehicleAgreement.findUnique({
      where: { id: agreementId },
    });
    if (!agreement) {
      return { success: false, error: 'Agreement not found.' };
    }
    return { success: true, agreement: serializeAgreement(agreement) };
  } catch (error) {
    console.error('Failed to fetch agreement status:', error);
    return { success: false, error: 'Failed to check agreement status.' };
  }
}

/**
 * Sends the embedded signing link to the customer's mobile (SMS or WhatsApp) for phone deals.
 */
export async function sendEsignLinkToCustomer({ agreementId, channel = 'WHATSAPP', lang = 'EN' }) {
  try {
    await requireAdmin();
    const agreement = await prisma.vehicleAgreement.findUnique({
      where: { id: agreementId },
      include: { vehicle: true },
    });
    if (!agreement) {
      return { success: false, error: 'Agreement not found.' };
    }
    if (agreement.partyType === 'DEALER') {
      return { success: false, error: 'Dealer agreements skip Aadhaar OTP e-Sign.' };
    }

    let signingUrl = agreement.signingUrl;
    let currentAgreement = agreement;
    if (!signingUrl) {
      const initRes = await initiateInAppEsign({ agreementId });
      if (!initRes?.success) return initRes;
      signingUrl = initRes.signingUrl;
      currentAgreement = initRes.agreement;
    }

    const vehicleLabel = `${agreement.vehicle?.make || ''} ${agreement.vehicle?.model || ''}${
      agreement.vehicle?.registration ? ` (${agreement.vehicle.registration})` : ''
    }`.trim();

    const message = buildEsignLinkMessage({
      signerName: agreement.signerName,
      vehicleLabel,
      agreementType: agreement.agreementType,
      signingUrl,
      lang,
    });

    const dispatchRes = await sendDealNotification({
      channel,
      eventType: 'ESIGN_LINK',
      mobile: agreement.signerMobile,
      message,
      referenceId: agreement.id,
    });

    return {
      ...dispatchRes,
      agreement: serializeAgreement(currentAgreement),
      signingUrl,
    };
  } catch (error) {
    console.error('Failed to send e-Sign link:', error);
    return { success: false, error: error.message || 'Failed to send signing link.' };
  }
}

/**
 * Sends a booking/purchase/sale SMS or WhatsApp confirmation for an agreement.
 */
export async function sendDealConfirmationNotification({ agreementId, channel = 'SMS', lang = 'EN' }) {
  try {
    await requireAdmin();
    const agreement = await prisma.vehicleAgreement.findUnique({
      where: { id: agreementId },
      include: { vehicle: true, token: true },
    });
    if (!agreement || !agreement.vehicle) {
      return { success: false, error: 'Agreement or vehicle not found.' };
    }

    const vehicleLabel = `${agreement.vehicle.make} ${agreement.vehicle.model}${
      agreement.vehicle.registration ? ` (${agreement.vehicle.registration})` : ''
    }`;

    let message = '';
    if (agreement.agreementType === 'BOOKING_TOKEN') {
      message = buildBookingTokenMessage({
        customerName: agreement.signerName,
        vehicleLabel,
        tokenAmount: agreement.token?.amount || agreement.dealAmount,
        agreedSalePrice: agreement.token?.agreedSalePrice,
        lang,
      });
    } else if (agreement.agreementType === 'PURCHASE') {
      message = buildPurchaseMessage({
        sellerName: agreement.signerName,
        vehicleLabel,
        purchasePrice: agreement.dealAmount,
        lang,
      });
    } else {
      message = buildSaleMessage({
        customerName: agreement.signerName,
        vehicleLabel,
        salePrice: agreement.dealAmount,
        pendingBalance: agreement.vehicle.salePendingBalance,
        lang,
      });
    }

    return await sendDealNotification({
      channel,
      eventType: agreement.agreementType,
      mobile: agreement.signerMobile,
      message,
      referenceId: agreement.id,
    });
  } catch (error) {
    console.error('Failed to send deal confirmation:', error);
    return { success: false, error: error.message || 'Failed to send notification.' };
  }
}

/**
 * Automated SMS/WhatsApp dispatch for TransactionReceiptModal (server-side provider with free link fallback).
 */
export async function sendTransactionReceiptNotification({
  mobile,
  message,
  channel = 'WHATSAPP',
  eventType = 'TRANSACTION_RECEIPT',
  referenceId = null,
}) {
  try {
    await requireAdmin();
    if (!mobile || !message) {
      return { success: false, error: 'Mobile number and receipt text are required.' };
    }
    return await sendDealNotification({
      channel,
      eventType,
      mobile,
      message,
      referenceId,
    });
  } catch (error) {
    console.error('Failed to dispatch receipt notification:', error);
    return { success: false, error: error.message || 'Failed to send notification.' };
  }
}
