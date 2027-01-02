'use server';

import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/authGuard';
import { revalidatePath } from 'next/cache';
import { generateAgreementPdfBuffer } from '@/lib/pdfAgreement';
import { normalizeUploadedAgreementToPdf, isPdfBuffer } from '@/lib/wetSignPdf';
import {
  buildAgreementPdfKey,
  uploadFileToR2,
  getFileBufferFromR2,
  deleteFileFromR2,
  isSafeDocumentKey,
} from '@/lib/r2Storage';
import {
  createEmbeddedEsignSession,
  getConfiguredEsignProvider,
  getDealerSignMode,
  fetchSignedArtifactFromProvider,
  isAgreementTrulyCompleted,
} from '@/lib/esign';
import { driveConfigured } from '@/lib/googleDrive';
import { archiveAgreementToDrive } from '@/lib/driveArchive';
import { redactRawGovIds, sanitizeAuditObject } from '@/lib/validations';
import {
  sendDealNotification,
  sendAutoDealNotification,
  sendMetaWhatsAppDocumentTemplate,
  resolveWhatsAppTemplateName,
  resolveSignedDocumentTemplateCandidates,
  buildSignedDocumentTemplateParams,
  getWhatsAppCloudToken,
  cleanTenDigitMobile,
  buildEsignLinkMessage,
  buildBookingTokenMessage,
  buildPurchaseMessage,
  buildSaleMessage,
} from '@/lib/messaging';
import { headers } from 'next/headers';
import { logAuditEvent } from '@/lib/auditLog';
import { signTermsConsentToken } from '@/lib/consentToken';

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
  place = null,
  rcDetails = null,
  billBookDetails = null,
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

    const cleanPlace = (place || '').toString().trim().slice(0, 48);
    const cleanRcInput =
      rcDetails && typeof rcDetails === 'object'
        ? {
            engineNumber: String(rcDetails.engineNumber || '').trim().toUpperCase().slice(0, 30),
            chassisNumber: String(rcDetails.chassisNumber || '').trim().toUpperCase().slice(0, 30),
            odometerKm: String(rcDetails.odometerKm || '').replace(/[^\d]/g, '').slice(0, 8),
            color: String(rcDetails.color || '').trim().slice(0, 24),
            fuelType: String(rcDetails.fuelType || '').trim().slice(0, 16),
          }
        : null;

    const cleanBillInput =
      billBookDetails && typeof billBookDetails === 'object'
        ? {
            partyAddress: String(billBookDetails.partyAddress || '').trim().slice(0, 140),
            buyerCity: String(billBookDetails.buyerCity || '').trim().slice(0, 64),
            sellerName: String(billBookDetails.sellerName || '').trim().slice(0, 64),
            sellerMobile: String(billBookDetails.sellerMobile || '').replace(/[^\d]/g, '').slice(0, 10),
            handoverTime: String(billBookDetails.handoverTime || '').trim().slice(0, 20),
            deliveryDate: billBookDetails.deliveryDate ? String(billBookDetails.deliveryDate).slice(0, 10) : '',
            deliveryTime: String(billBookDetails.deliveryTime || '').trim().slice(0, 20),
            commissionAmount: Math.max(
              0,
              parseFloat(String(billBookDetails.commissionAmount || '0').replace(/,/g, '')) || 0
            ),
            deductionAmount: Math.max(
              0,
              parseFloat(String(billBookDetails.deductionAmount || '0').replace(/,/g, '')) || 0
            ),
            docsNote: String(billBookDetails.docsNote || '').trim().slice(0, 120),
            balanceDueDays: String(billBookDetails.balanceDueDays || '').replace(/[^\d]/g, '').slice(0, 3),
            aadhaarLast4: String(billBookDetails.aadhaarLast4 || '').replace(/\D/g, '').slice(-4),
            panLast4: String(billBookDetails.panLast4 || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-4),
            useEnglishFallback: Boolean(billBookDetails.useEnglishFallback),
          }
        : null;

    // Serialize draft creation/reuse per (vehicleId, agreementType, tokenId) to block concurrent duplicates
    const agrLockKey = `hm_agr_${vehicle.id}_${agreementType}_${resolvedTokenId || 'none'}`;
    let resolvedPlace = cleanPlace || 'Surat, Gujarat';
    let resolvedRcDetails = cleanRcInput || {};
    let resolvedBillDetails = cleanBillInput || {};

    const agreementRecord = await prisma.$transaction(async (tx) => {
      try {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${agrLockKey}))`;
      } catch {}

      const latestMatching = await tx.vehicleAgreement.findFirst({
        where: {
          vehicleId: vehicle.id,
          agreementType,
          ...(agreementType === 'BOOKING_TOKEN' && resolvedTokenId ? { tokenId: resolvedTokenId } : {}),
        },
        orderBy: { createdAt: 'desc' },
      });

      const canReuseExisting =
        latestMatching &&
        (['DRAFT', 'FAILED', 'EXPIRED'].includes(latestMatching.status) ||
          (forceRegenerate && latestMatching.status === 'PENDING_SIGN'));

      if (canReuseExisting) {
        const prevTrail =
          latestMatching.auditTrail &&
          typeof latestMatching.auditTrail === 'object' &&
          !Array.isArray(latestMatching.auditTrail)
            ? latestMatching.auditTrail
            : {};
        const wasPendingSign = latestMatching.status === 'PENDING_SIGN';
        resolvedPlace = cleanPlace || prevTrail.place || 'Surat, Gujarat';
        resolvedRcDetails = cleanRcInput || prevTrail.rcDetails || {};
        resolvedBillDetails = cleanBillInput || prevTrail.billBookDetails || {};
        return tx.vehicleAgreement.update({
          where: { id: latestMatching.id },
          data: {
            partyType,
            signerName: partyName,
            signerMobile: partyMobile,
            dealAmount: financials.totalAmount,
            checklistDocs: docsSnapshot,
            ...(wasPendingSign ? { signingUrl: null, esignTransactionId: null } : {}),
            status: 'DRAFT',
            failureReason: null,
            auditTrail: sanitizeAuditObject({
              ...prevTrail,
              ...(prevTrail.termsConsent ? { previousTermsConsent: prevTrail.termsConsent, termsConsent: null } : {}),
              place: redactRawGovIds(resolvedPlace),
              rcDetails: resolvedRcDetails,
              billBookDetails: resolvedBillDetails,
              outdated: false,
              regeneratedAt: new Date().toISOString(),
              ...(wasPendingSign ? { resetFromPendingSignAt: new Date().toISOString() } : {}),
            }),
          },
        });
      }

      return tx.vehicleAgreement.create({
        data: {
          vehicleId: vehicle.id,
          tokenId: resolvedTokenId,
          agreementType,
          partyType,
          signerName: partyName,
          signerMobile: partyMobile,
          dealAmount: financials.totalAmount,
          checklistDocs: docsSnapshot,
          esignProvider: getConfiguredEsignProvider() || 'LEEGALITY',
          status: 'DRAFT',
          auditTrail: sanitizeAuditObject({
            place: redactRawGovIds(resolvedPlace),
            ...(cleanRcInput ? { rcDetails: resolvedRcDetails } : {}),
            ...(cleanBillInput ? { billBookDetails: resolvedBillDetails } : {}),
          }),
        },
      });
    });

    // Fetch real recorded payments for SALE (`સોદો કરનારનો હિસાબ`) or PURCHASE (`ચુકવણીની વિગત`)
    let paymentHistory = [];
    if (agreementType === 'SALE') {
      const saleTxs = await prisma.transaction.findMany({
        where: {
          referenceId: vehicle.id,
          category: 'VEHICLE_SALE',
          type: 'CREDIT',
          account: { type: { in: ['CASH', 'BANK'] } },
        },
        orderBy: { date: 'asc' },
        select: { date: true, transactionMode: true, amount: true },
      });
      const appliedTokens = (vehicle.tokens || []).filter((t) => t.status === 'APPLIED');
      paymentHistory = [
        ...appliedTokens.map((t) => ({
          date: t.date,
          mode: 'TOKEN',
          amount: Number(t.amount || 0),
        })),
        ...saleTxs.map((t) => ({
          date: t.date,
          mode: t.transactionMode || 'CASH',
          amount: Number(t.amount || 0),
        })),
      ].sort((a, b) => new Date(a.date) - new Date(b.date));
    } else if (agreementType === 'PURCHASE') {
      const purchaseTxs = await prisma.transaction.findMany({
        where: {
          referenceId: vehicle.id,
          category: 'VEHICLE_PURCHASE',
          type: 'DEBIT',
          account: { type: { in: ['CASH', 'BANK'] } },
        },
        orderBy: { date: 'asc' },
        select: { date: true, transactionMode: true, amount: true },
      });
      paymentHistory = purchaseTxs.map((t) => ({
        date: t.date,
        mode: t.transactionMode || 'CASH',
        amount: Number(t.amount || 0),
      }));
    }

    const pdfBuffer = await generateAgreementPdfBuffer({
      agreementId: agreementRecord.id,
      agreementType,
      partyType,
      dealDate,
      place: resolvedPlace,
      partyName,
      partyMobile,
      partyAddress: resolvedBillDetails.partyAddress || '',
      buyerCity: resolvedBillDetails.buyerCity || '',
      sellerName: resolvedBillDetails.sellerName || '',
      sellerMobile: resolvedBillDetails.sellerMobile || '',
      handoverTime: resolvedBillDetails.handoverTime || '',
      deliveryDate: resolvedBillDetails.deliveryDate || null,
      deliveryTime: resolvedBillDetails.deliveryTime || '',
      commissionAmount: resolvedBillDetails.commissionAmount || 0,
      deductionAmount: resolvedBillDetails.deductionAmount || 0,
      docsNote: resolvedBillDetails.docsNote || '',
      balanceDueDays: resolvedBillDetails.balanceDueDays || '',
      useEnglishFallback: Boolean(resolvedBillDetails.useEnglishFallback),
      vehicle: {
        id: vehicle.id,
        make: vehicle.make,
        model: vehicle.model,
        year: vehicle.year,
        registration: vehicle.registration,
      },
      rcDetails: resolvedRcDetails,
      financials,
      paymentHistory,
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

    let updated;
    try {
      updated = await prisma.vehicleAgreement.update({
        where: { id: agreementRecord.id },
        data: {
          unsignedPdfKey: pdfKey,
        },
      });
    } catch (dbErr) {
      // Prevent orphan R2 PDF key if DB update fails after upload
      await deleteFileFromR2(pdfKey).catch(() => {});
      throw dbErr;
    }

    // For DEALER agreements (which skip e-Sign), auto-archive the PDF directly into
    // the exact year-wise Google Drive folder so zero Dealer agreements are left behind.
    if (partyType === 'DEALER' && driveConfigured() && vehicle?.registration) {
      const prevTrail =
        updated.auditTrail && typeof updated.auditTrail === 'object' && !Array.isArray(updated.auditTrail)
          ? updated.auditTrail
          : {};
      const driveRes = await archiveAgreementToDrive({
        agreement: { ...updated, vehicle },
        pdfBuffer,
        fileExt: 'pdf',
        variant: 'DEALER',
      });
      if (driveRes?.ok || (driveRes?.error && !driveRes.skipped)) {
        updated = await prisma.vehicleAgreement
          .update({
            where: { id: updated.id },
            data: {
              auditTrail: sanitizeAuditObject({
                ...prevTrail,
                ...(driveRes.ok
                  ? { drivePath: driveRes.drivePath, driveYear: driveRes.year, driveError: null }
                  : { driveError: driveRes.error }),
              }),
            },
          })
          .catch(() => updated);
      }
    }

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

/**
 * Generates a LIVE merged PDF preview for a wet-sign upload WITHOUT closing the deal,
 * writing to Google Drive, sending WhatsApp, or changing agreement status.
 * Owners inspect the customer signature inside `વાહન લેનાર` (or `વાહન વેચનાર`)
 * before clicking "Yes, Confirm & Save to Drive".
 */
export async function previewWetSignedAgreement({
  agreementId,
  uploadedFileKey,
  mode = 'SIGNATURE_BOX',
}) {
  try {
    await requireAdmin();
    if (!agreementId || !isSafeDocumentKey(uploadedFileKey)) {
      return { success: false, error: 'Invalid agreement or uploaded file.' };
    }
    const agreement = await prisma.vehicleAgreement.findUnique({
      where: { id: agreementId },
      select: {
        id: true,
        status: true,
        agreementType: true,
        unsignedPdfKey: true,
        vehicleId: true,
      },
    });
    if (!agreement) {
      return { success: false, error: 'Agreement not found.' };
    }
    if (agreement.status === 'COMPLETED') {
      return { success: false, error: 'Cannot overwrite an already Aadhaar e-Signed legal agreement.' };
    }
    if (
      !uploadedFileKey.startsWith(`vehicles/${agreement.vehicleId}/`) &&
      !uploadedFileKey.startsWith('vehicles/pending/')
    ) {
      return { success: false, error: 'Uploaded file does not belong to this vehicle.' };
    }

    const { buffer: uploadedBuf } = await getFileBufferFromR2(uploadedFileKey);
    if (!uploadedBuf || !uploadedBuf.length) {
      return { success: false, error: 'Could not read uploaded signature file.' };
    }

    let basePdfBuffer = null;
    if (
      !isPdfBuffer(uploadedBuf) &&
      agreement.unsignedPdfKey &&
      isSafeDocumentKey(agreement.unsignedPdfKey)
    ) {
      basePdfBuffer = await getFileBufferFromR2(agreement.unsignedPdfKey)
        .then((r) => r.buffer)
        .catch(() => null);
    }

    const safeMode = mode === 'FULL_PAGE' ? 'FULL_PAGE' : 'SIGNATURE_BOX';
    const { pdfBuffer, appliedMode, isImageSource } = await normalizeUploadedAgreementToPdf({
      fileBuffer: uploadedBuf,
      basePdfBuffer,
      agreementType: agreement.agreementType,
      signedAt: new Date(),
      mode: safeMode,
    });

    if (!isPdfBuffer(pdfBuffer)) {
      return { success: false, error: 'Could not build signed PDF preview.' };
    }
    if (pdfBuffer.length > 10 * 1024 * 1024) {
      return { success: false, error: 'Signed PDF preview is too large (>10 MB). Use a smaller image.' };
    }

    return {
      success: true,
      previewPdfBase64: pdfBuffer.toString('base64'),
      appliedMode,
      isImageSource,
      hasBasePdf: isPdfBuffer(basePdfBuffer),
      sizeBytes: pdfBuffer.length,
    };
  } catch (error) {
    console.error('Failed to preview wet-signed agreement:', error);
    return {
      success: false,
      error: error?.message || 'Could not generate wet-sign PDF preview.',
    };
  }
}

/**
 * Safely deletes an unconfirmed temporary wet-sign upload from R2 when the owner cancels.
 */
export async function discardPendingWetSignUpload({ agreementId, uploadedFileKey }) {
  try {
    await requireAdmin();
    if (!agreementId || !isSafeDocumentKey(uploadedFileKey)) {
      return { success: false };
    }
    const agreement = await prisma.vehicleAgreement.findUnique({
      where: { id: agreementId },
      select: { vehicleId: true, signedPdfKey: true, unsignedPdfKey: true },
    });
    if (!agreement) return { success: false };
    if (
      uploadedFileKey === agreement.signedPdfKey ||
      uploadedFileKey === agreement.unsignedPdfKey
    ) {
      return { success: false };
    }
    if (
      !uploadedFileKey.startsWith(`vehicles/${agreement.vehicleId}/`) &&
      !uploadedFileKey.startsWith('vehicles/pending/')
    ) {
      return { success: false };
    }
    await deleteFileFromR2(uploadedFileKey).catch(() => {});
    return { success: true };
  } catch {
    return { success: false };
  }
}

export async function saveOfflineSignedAgreement({
  agreementId,
  signedFileKey,
  mode = 'SIGNATURE_BOX',
  ownerConfirmed = false,
}) {
  try {
    const actor = await requireAdmin();
    if (!agreementId || !isSafeDocumentKey(signedFileKey)) {
      return { success: false, error: 'Invalid agreement or uploaded file key.' };
    }
    if (ownerConfirmed !== true) {
      return {
        success: false,
        error: 'Please review the signed PDF preview and click Confirm before closing the deal.',
      };
    }

    const existingBefore = await prisma.vehicleAgreement.findUnique({
      where: { id: agreementId },
      include: { vehicle: true, token: true },
    });
    if (!existingBefore) {
      return { success: false, error: 'Agreement not found.' };
    }
    if (existingBefore.status === 'COMPLETED') {
      return { success: false, error: 'Cannot overwrite an already Aadhaar e-Signed legal agreement.' };
    }
    if (
      !signedFileKey.startsWith(`vehicles/${existingBefore.vehicleId}/`) &&
      !signedFileKey.startsWith('vehicles/pending/')
    ) {
      return { success: false, error: 'Uploaded file does not belong to this vehicle.' };
    }

    // Build a real, Google-Drive-safe `%PDF-` with the customer signature placed right inside
    // `વાહન લેનાર` (SALE) / `વાહન વેચનાર` (PURCHASE) — NEVER save raw `.webp`/`.png` to Drive!
    const { buffer: uploadedBuf } = await getFileBufferFromR2(signedFileKey);
    if (!uploadedBuf || !uploadedBuf.length) {
      return { success: false, error: 'Could not read uploaded wet-sign file from storage.' };
    }
    let basePdfBuffer = null;
    if (
      !isPdfBuffer(uploadedBuf) &&
      existingBefore.unsignedPdfKey &&
      isSafeDocumentKey(existingBefore.unsignedPdfKey)
    ) {
      basePdfBuffer = await getFileBufferFromR2(existingBefore.unsignedPdfKey)
        .then((r) => r.buffer)
        .catch(() => null);
    }

    const signedAt = new Date();
    const safeMode = mode === 'FULL_PAGE' ? 'FULL_PAGE' : 'SIGNATURE_BOX';
    const { pdfBuffer: finalPdfBuf, appliedMode } = await normalizeUploadedAgreementToPdf({
      fileBuffer: uploadedBuf,
      basePdfBuffer,
      agreementType: existingBefore.agreementType,
      signedAt,
      mode: safeMode,
    });
    if (!isPdfBuffer(finalPdfBuf)) {
      return { success: false, error: 'Failed to assemble valid signed PDF document.' };
    }

    const finalPdfKey = buildAgreementPdfKey({
      vehicleId: existingBefore.vehicleId,
      agreementId: `${existingBefore.id}-wet-${Date.now()}`,
      signed: true,
    });
    await uploadFileToR2({
      buffer: finalPdfBuf,
      key: finalPdfKey,
      contentType: 'application/pdf',
      metadata: {
        agreementId: existingBefore.id,
        agreementType: existingBefore.agreementType,
        wetSignMode: appliedMode,
      },
    });

    const prevTrailBefore =
      existingBefore.auditTrail &&
      typeof existingBefore.auditTrail === 'object' &&
      !Array.isArray(existingBefore.auditTrail)
        ? existingBefore.auditTrail
        : {};

    // Atomic guard: NEVER overwrite a concurrently COMPLETED Aadhaar e-Signed agreement
    const claimOffline = await prisma.vehicleAgreement.updateMany({
      where: {
        id: agreementId,
        status: { not: 'COMPLETED' },
      },
      data: {
        signedPdfKey: finalPdfKey,
        esignProvider: 'OFFLINE',
        status: 'OFFLINE_SIGNED',
        signedAt,
        signingUrl: null,
        failureReason: null,
        auditTrail: sanitizeAuditObject({
          ...prevTrailBefore,
          wetSignMode: appliedMode,
          ownerConfirmedAt: signedAt.toISOString(),
          ownerConfirmedBy: actor?.name || actor?.username || 'Admin',
        }),
      },
    });
    if (claimOffline.count === 0) {
      await deleteFileFromR2(finalPdfKey).catch(() => {});
      return { success: false, error: 'Cannot overwrite an already completed e-Signed legal agreement.' };
    }

    // Remove raw temporary upload (.webp/.png/temp pdf) so R2 stays clean & under free tier
    if (
      signedFileKey !== finalPdfKey &&
      signedFileKey !== existingBefore.unsignedPdfKey
    ) {
      await deleteFileFromR2(signedFileKey).catch(() => {});
    }

    let updated = await prisma.vehicleAgreement.findUnique({
      where: { id: agreementId },
      include: { vehicle: true, token: true },
    });

    // Archive real `.pdf` strictly into the deal's year-wise Google Drive folder.
    // KEEP unsignedPdfKey intact so "Revert to Unsigned Draft" always has a valid PDF!
    if (driveConfigured() && updated.vehicle?.registration) {
      try {
        const driveRes = await archiveAgreementToDrive({
          agreement: updated,
          pdfBuffer: finalPdfBuf,
          fileExt: 'pdf',
          variant: 'WET-SIGNED',
        });
        const prevTrail =
          updated.auditTrail && typeof updated.auditTrail === 'object' && !Array.isArray(updated.auditTrail)
            ? updated.auditTrail
            : {};
        updated = await prisma.vehicleAgreement
          .update({
            where: { id: updated.id },
            data: {
              auditTrail: sanitizeAuditObject({
                ...prevTrail,
                ...(driveRes.ok
                  ? {
                      drivePath: driveRes.drivePath,
                      driveYear: driveRes.year,
                      driveError: null,
                    }
                  : { driveError: driveRes.error || 'Drive upload failed.' }),
              }),
            },
            include: { vehicle: true, token: true },
          })
          .catch(() => updated);
      } catch (driveErr) {
        const prevTrail =
          updated.auditTrail && typeof updated.auditTrail === 'object' && !Array.isArray(updated.auditTrail)
            ? updated.auditTrail
            : {};
        updated = await prisma.vehicleAgreement
          .update({
            where: { id: updated.id },
            data: {
              auditTrail: sanitizeAuditObject({
                ...prevTrail,
                driveError: String(driveErr?.message || 'Drive sync failed.').slice(0, 200),
              }),
            },
            include: { vehicle: true, token: true },
          })
          .catch(() => updated);
      }
    }

    if (
      updated.signerMobile &&
      updated.vehicle &&
      existingBefore &&
      !['COMPLETED', 'OFFLINE_SIGNED'].includes(existingBefore.status)
    ) {
      const vehicleLabel = `${updated.vehicle.make} ${updated.vehicle.model}${
        updated.vehicle.registration ? ` (${updated.vehicle.registration})` : ''
      }`;
      const offlineTemplateParams =
        updated.agreementType === 'BOOKING_TOKEN'
          ? [
              updated.signerName || 'Customer',
              vehicleLabel,
              Number(updated.token?.amount || updated.dealAmount || 0).toLocaleString('en-IN'),
              Number(updated.token?.agreedSalePrice || updated.dealAmount || 0).toLocaleString('en-IN'),
            ]
          : updated.agreementType === 'PURCHASE'
            ? [
                updated.signerName || 'Customer',
                vehicleLabel,
                Number(updated.dealAmount || 0).toLocaleString('en-IN'),
                Math.max(0, Number(updated.vehicle.purchasePendingBalance || 0)).toLocaleString('en-IN'),
              ]
            : [
                updated.signerName || 'Customer',
                vehicleLabel,
                Number(updated.dealAmount || 0).toLocaleString('en-IN'),
                Math.max(0, Number(updated.vehicle.salePendingBalance || 0)).toLocaleString('en-IN'),
              ];
      await sendAutoDealNotification({
        eventType: updated.agreementType,
        mobile: updated.signerMobile,
        referenceId: updated.id,
        templateParams: offlineTemplateParams,
        buildMessage: (lang) =>
          updated.agreementType === 'BOOKING_TOKEN'
            ? buildBookingTokenMessage({
                customerName: updated.signerName,
                vehicleLabel,
                tokenAmount: updated.token?.amount || updated.dealAmount,
                agreedSalePrice: updated.token?.agreedSalePrice,
                lang,
              })
            : updated.agreementType === 'PURCHASE'
            ? buildPurchaseMessage({
                sellerName: updated.signerName,
                vehicleLabel,
                purchasePrice: updated.dealAmount,
                paidAmount: Math.max(0, Number(updated.dealAmount || 0) - Number(updated.vehicle.purchasePendingBalance || 0)),
                pendingBalance: updated.vehicle.purchasePendingBalance,
                lang,
              })
            : buildSaleMessage({
                customerName: updated.signerName,
                vehicleLabel,
                salePrice: updated.dealAmount,
                pendingBalance: updated.vehicle.salePendingBalance,
                lang,
              }),
      }).catch(() => {});
    }

    revalidatePath('/inventory');
    revalidatePath('/agreements');
    logAuditEvent({
      event: 'AGREEMENT_OFFLINE_SIGNED',
      actor,
      target: agreementId,
      meta: { agreementType: updated.agreementType, wetSignMode: appliedMode },
    });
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
    const actor = await requireAdmin();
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

    const revertClaim = await prisma.vehicleAgreement.updateMany({
      where: { id: agreementId, status: 'OFFLINE_SIGNED' },
      data: {
        signedPdfKey: null,
        esignProvider: getConfiguredEsignProvider() || 'LEEGALITY',
        status: 'DRAFT',
        signedAt: null,
        failureReason: null,
        auditTrail: {
          ...prevTrail,
          drivePath: null,
          driveYear: null,
          driveError: null,
          offlineCancelledAt: new Date().toISOString(),
        },
      },
    });
    if (revertClaim.count === 0) {
      return { success: false, error: 'Agreement status changed before revert completed. Please refresh.' };
    }
    const reverted = await prisma.vehicleAgreement.findUnique({ where: { id: agreementId } });

    if (oldSignedKey && isSafeDocumentKey(oldSignedKey)) {
      await deleteFileFromR2(oldSignedKey).catch(() => {});
    }

    revalidatePath('/inventory');
    logAuditEvent({ event: 'AGREEMENT_OFFLINE_CANCELLED', actor, target: agreementId });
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
export async function initiateInAppEsign({
  agreementId,
  dealerSignMode = null,
  signMethod = 'aadhaar',
  signerEmail = '',
  forceNew = false,
}) {
  try {
    await requireAdmin();
    const isVirtual = String(signMethod || 'aadhaar').toLowerCase() === 'virtual';
    const cleanEmail = String(signerEmail || '').trim().toLowerCase();
    if (isVirtual && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return {
        success: false,
        error: 'Enter a valid customer email address to use Virtual e-Sign (Email OTP).',
      };
    }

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
    if (['COMPLETED', 'OFFLINE_SIGNED'].includes(agreement.status)) {
      return { success: true, agreement: serializeAgreement(agreement), signingUrl: agreement.signingUrl };
    }
    if (
      agreement.agreementType !== 'BOOKING_TOKEN' &&
      !String(agreement.auditTrail?.billBookDetails?.partyAddress || '').trim()
    ) {
      return {
        success: false,
        error: 'Customer Full Address is required before starting e-Sign. Enter address & tap Save & Regenerate PDF first.',
      };
    }
    // Reuse existing live signing session unless caller explicitly requested a fresh session (prevents burning duplicate credits)
    if (
      !forceNew &&
      agreement.status === 'PENDING_SIGN' &&
      agreement.signingUrl &&
      agreement.esignTransactionId &&
      Boolean(isVirtual) === (agreement.auditTrail?.signMethod === 'virtual')
    ) {
      return {
        success: true,
        reusedExisting: true,
        agreement: serializeAgreement(agreement),
        signingUrl: agreement.signingUrl,
      };
    }
    if (!agreement.unsignedPdfKey) {
      return { success: false, error: 'Draft PDF has not been generated yet. Tap Generate Draft PDF first.' };
    }
    const provider = getConfiguredEsignProvider();
    if ((provider === 'LEEGALITY' || provider === 'SIGNZY') && !cleanTenDigitMobile(agreement.signerMobile)) {
      return {
        success: false,
        error: 'A valid 10-digit customer mobile number is required to start live e-Sign.',
      };
    }

    const { buffer } = await getFileBufferFromR2(agreement.unsignedPdfKey);
    const baseUrl = await resolveBaseUrl();
    const session = await createEmbeddedEsignSession({
      agreement,
      pdfBuffer: buffer,
      baseUrl,
      dealerSignMode,
      signMethod: isVirtual ? 'virtual' : 'aadhaar',
      signerEmail: cleanEmail,
    });

    const prevTrail =
      agreement.auditTrail && typeof agreement.auditTrail === 'object' && !Array.isArray(agreement.auditTrail)
        ? agreement.auditTrail
        : {};

    // Atomic guard: never downgrade a concurrently COMPLETED / OFFLINE_SIGNED agreement
    const startClaim = await prisma.vehicleAgreement.updateMany({
      where: {
        id: agreement.id,
        status: { notIn: ['COMPLETED', 'OFFLINE_SIGNED'] },
      },
      data: {
        esignProvider: session.provider,
        esignTransactionId: session.transactionId,
        signingUrl: session.signingUrl,
        status: 'PENDING_SIGN',
        failureReason: null,
        auditTrail: sanitizeAuditObject({
          ...prevTrail,
          dealerSignMode: session.dealerSignMode || getDealerSignMode(dealerSignMode),
          signMethod: isVirtual ? 'virtual' : 'aadhaar',
          lastSessionCreatedAt: new Date().toISOString(),
        }),
      },
    });
    const updated = await prisma.vehicleAgreement.findUnique({ where: { id: agreement.id } });
    if (startClaim.count === 0) {
      return {
        success: true,
        agreement: serializeAgreement(updated),
        signingUrl: updated?.signingUrl || null,
      };
    }

    revalidatePath('/inventory');
    revalidatePath('/agreements');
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
 * 1-Tap Re-Send Signing Link for FAILED, EXPIRED, REJECTED, or stale PENDING_SIGN agreements.
 * Creates a fresh embedded signing session, clears prior error state, records auditTrail metadata,
 * and dispatches the fresh link via WhatsApp/SMS (with manual link fallback).
 */
export async function resendEsignSessionLink({
  agreementId,
  channel = 'WHATSAPP',
  lang = 'EN',
  dealerSignMode = null,
  signMethod = 'aadhaar',
  signerEmail = '',
}) {
  try {
    await requireAdmin();
    const isVirtual = String(signMethod || 'aadhaar').toLowerCase() === 'virtual';
    const cleanEmail = String(signerEmail || '').trim().toLowerCase();
    if (isVirtual && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return {
        success: false,
        error: 'Enter a valid customer email address for Virtual e-Sign (Email OTP).',
      };
    }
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
    if (['COMPLETED', 'OFFLINE_SIGNED'].includes(agreement.status)) {
      return { success: false, error: 'This agreement is already signed and finalized.' };
    }
    if (
      agreement.agreementType !== 'BOOKING_TOKEN' &&
      !String(agreement.auditTrail?.billBookDetails?.partyAddress || '').trim()
    ) {
      return {
        success: false,
        error: 'Customer Full Address is required before creating a signing link. Enter address & save PDF first.',
      };
    }
    if (!agreement.unsignedPdfKey) {
      return { success: false, error: 'Draft PDF has not been generated yet. Refresh Draft first.' };
    }
    const provider = getConfiguredEsignProvider();
    if ((provider === 'LEEGALITY' || provider === 'SIGNZY') && !cleanTenDigitMobile(agreement.signerMobile)) {
      return {
        success: false,
        error: 'A valid 10-digit customer mobile number is required to re-send e-Sign.',
      };
    }

    const { buffer } = await getFileBufferFromR2(agreement.unsignedPdfKey);
    const baseUrl = await resolveBaseUrl();
    const session = await createEmbeddedEsignSession({
      agreement,
      pdfBuffer: buffer,
      baseUrl,
      dealerSignMode,
      signMethod: isVirtual ? 'virtual' : 'aadhaar',
      signerEmail: cleanEmail,
    });

    const prevTrail =
      agreement.auditTrail && typeof agreement.auditTrail === 'object' && !Array.isArray(agreement.auditTrail)
        ? agreement.auditTrail
        : {};
    const resendCount = Number(prevTrail.resendCount || 0) + 1;

    const updated = await prisma.vehicleAgreement.update({
      where: { id: agreement.id },
      data: {
        esignProvider: session.provider,
        esignTransactionId: session.transactionId,
        signingUrl: session.signingUrl,
        status: 'PENDING_SIGN',
        failureReason: null,
        auditTrail: sanitizeAuditObject({
          ...prevTrail,
          dealerSignMode: session.dealerSignMode || getDealerSignMode(dealerSignMode),
          previousStatusBeforeResend: agreement.status,
          resentAt: new Date().toISOString(),
          resendCount,
        }),
      },
    });

    const vehicleLabel = `${agreement.vehicle?.make || ''} ${agreement.vehicle?.model || ''}${
      agreement.vehicle?.registration ? ` (${agreement.vehicle.registration})` : ''
    }`.trim();

    const message = buildEsignLinkMessage({
      signerName: updated.signerName,
      vehicleLabel,
      agreementType: updated.agreementType,
      signingUrl: session.signingUrl,
      lang,
    });

    const dispatchRes = updated.signerMobile
      ? await sendDealNotification({
          channel,
          eventType: 'ESIGN_LINK',
          mobile: updated.signerMobile,
          message,
          lang,
          templateParams: [updated.signerName || 'Customer', vehicleLabel, session.signingUrl],
          referenceId: updated.id,
          forceResend: true,
        })
      : { success: true, isMock: true, fallbackUrl: null };

    revalidatePath('/inventory');
    revalidatePath('/agreements');
    return {
      ...dispatchRes,
      agreement: serializeAgreement(updated),
      signingUrl: session.signingUrl,
    };
  } catch (error) {
    console.error('Failed to re-send signing link:', error);
    return { success: false, error: error.message || 'Could not re-send signing link.' };
  }
}

/**
 * In-memory throttle (5s per agreement) so 3-second UI polling doesn't hammer Leegality/Signzy APIs.
 */
const providerPollThrottle = new Map();

/**
 * Returns the latest status of an agreement (used for live polling during signing).
 * Automatically syncs PENDING_SIGN agreements directly from Leegality v3.3 / Signzy
 * so even if a webhook is delayed or missed, signed PDFs are downloaded to R2,
 * mirrored to Google Drive under `<CAR NAME> <REG>`, and marked COMPLETED immediately.
 */
async function syncPendingAgreementFromProvider(
  agreement,
  { skipRevalidate = false, forceSync = false } = {}
) {
  if (
    !agreement ||
    agreement.status !== 'PENDING_SIGN' ||
    !agreement.esignTransactionId ||
    (agreement.esignProvider !== 'LEEGALITY' && agreement.esignProvider !== 'SIGNZY')
  ) {
    return { agreement, syncMeta: null };
  }
  const minIntervalMs = forceSync ? 2_000 : 5_000;
  const lastPollAt = providerPollThrottle.get(agreement.id) || 0;
  if (Date.now() - lastPollAt < minIntervalMs) {
    return { agreement, syncMeta: { throttled: true, checkedAt: new Date(lastPollAt).toISOString() } };
  }
  providerPollThrottle.set(agreement.id, Date.now());

  try {
    const artifact = await fetchSignedArtifactFromProvider({
      provider: agreement.esignProvider,
      transactionId: agreement.esignTransactionId,
    });
    const signedBuf = artifact?.pdfBuffer;
    const pStatus = String(artifact?.providerStatus || '').toUpperCase();
    const inv = artifact?.invitationsSummary || null;
    const isCompleted = isAgreementTrulyCompleted({
      provider: agreement.esignProvider,
      providerStatus: pStatus,
      invitationsSummary: inv,
      pdfBuffer: signedBuf,
    });
    const baseSyncMeta = {
      providerStatus: pStatus || 'SENT',
      signedCount: inv?.signedCount ?? 0,
      totalSigners: inv?.totalSigners ?? 0,
      allSigned: Boolean(inv?.allSigned),
      expiryDate: inv?.expiryDate || null,
      usedSignatureType: inv?.usedSignatureType || null,
      checkedAt: new Date().toISOString(),
    };

    if (isCompleted) {
      const signedPdfKey = buildAgreementPdfKey({
        vehicleId: agreement.vehicleId,
        agreementId: agreement.id,
        signed: true,
      });
      await uploadFileToR2({
        buffer: signedBuf,
        key: signedPdfKey,
        contentType: 'application/pdf',
        metadata: {
          agreementtype: agreement.agreementType,
          vehicleid: agreement.vehicleId,
          signed: 'true',
        },
      });

      const prevTrail =
        agreement.auditTrail && typeof agreement.auditTrail === 'object' && !Array.isArray(agreement.auditTrail)
          ? agreement.auditTrail
          : {};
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
        })
          .then(() => {
            auditTrailPdfKey = auditKey;
          })
          .catch(() => {});
      }

      let drivePath = prevTrail.drivePath || null;
      let driveAuditPath = prevTrail.driveAuditPath || null;
      let driveYear = prevTrail.driveYear || null;
      let driveError = null;
      let cleanedUnsignedKey = false;
      if (driveConfigured() && agreement.vehicle?.registration) {
        const driveRes = await archiveAgreementToDrive({
          agreement: { ...agreement, signedAt: new Date() },
          pdfBuffer: signedBuf,
          auditPdfBuffer: artifact?.auditPdfBuffer || null,
          fileExt: 'pdf',
          variant: 'SIGNED',
        });
        if (driveRes?.ok && driveRes.drivePath) {
          drivePath = driveRes.drivePath;
          driveYear = driveRes.year;
          if (driveRes.driveAuditPath) driveAuditPath = driveRes.driveAuditPath;
          // Option A Auto-Clean: once verified SIGNED PDF is confirmed in Google Drive, remove redundant unsigned draft from R2
          if (agreement.unsignedPdfKey && isSafeDocumentKey(agreement.unsignedPdfKey)) {
            await deleteFileFromR2(agreement.unsignedPdfKey)
              .then(() => { cleanedUnsignedKey = true; })
              .catch(() => {});
          }
        } else if (driveRes?.error && !driveRes.skipped) {
          driveError = driveRes.error;
        }
      }

      // Atomic completion claim: prevents webhook + POLL_V33 + multiple tabs racing into duplicate WhatsApp sends
      const claim = await prisma.vehicleAgreement.updateMany({
        where: {
          id: agreement.id,
          status: { notIn: ['COMPLETED', 'OFFLINE_SIGNED'] },
        },
        data: {
          signedPdfKey,
          ...(cleanedUnsignedKey ? { unsignedPdfKey: null } : {}),
          status: 'COMPLETED',
          signedAt: new Date(),
          failureReason: null,
          auditTrail: sanitizeAuditObject({
            ...prevTrail,
            ...(artifact?.auditMeta || {}),
            syncedVia: 'POLL_V33',
            lastProviderStatus: pStatus || 'COMPLETED',
            ...(auditTrailPdfKey ? { auditTrailPdfKey } : {}),
            ...(drivePath ? { drivePath } : {}),
            ...(driveYear ? { driveYear } : {}),
            ...(driveAuditPath ? { driveAuditPath } : {}),
            driveError,
            ...(cleanedUnsignedKey ? { unsignedCleanedFromR2: true } : {}),
          }),
        },
      });

      const updated = await prisma.vehicleAgreement.findUnique({
        where: { id: agreement.id },
        include: { vehicle: true, token: true },
      });

      if (claim.count > 0) {
        if (!skipRevalidate) {
          revalidatePath('/inventory');
          revalidatePath('/agreements');
          revalidatePath('/bill-desk');
          revalidatePath('/profit');
        }

        // Auto-send signed PDF (PURCHASE/SALE, or BOOKING_TOKEN if template configured) with text fallback on WhatsApp
        if (updated?.signerMobile && updated?.vehicle) {
          const mobile10 = cleanTenDigitMobile(updated.signerMobile);
          const vehicleLabel = `${updated.vehicle.make || ''} ${updated.vehicle.model || ''}${
            updated.vehicle.registration ? ` (${updated.vehicle.registration})` : ''
          }`.trim();
          const notifyLang = process.env.AUTO_NOTIFY_LANG || 'EN';
          const buildFallbackText = (lang) => {
            if (updated.agreementType === 'BOOKING_TOKEN') {
              return buildBookingTokenMessage({
                customerName: updated.signerName,
                vehicleLabel,
                tokenAmount: updated.token?.amount || updated.dealAmount,
                agreedSalePrice: updated.token?.agreedSalePrice,
                lang,
              });
            }
            if (updated.agreementType === 'PURCHASE') {
              const pendingBalance = Math.max(0, Number(updated.vehicle.purchasePendingBalance || 0));
              return buildPurchaseMessage({
                sellerName: updated.signerName,
                vehicleLabel,
                purchasePrice: updated.dealAmount,
                paidAmount: Math.max(0, Number(updated.dealAmount || 0) - pendingBalance),
                pendingBalance,
                lang,
              });
            }
            return buildSaleMessage({
              customerName: updated.signerName,
              vehicleLabel,
              salePrice: updated.dealAmount,
              pendingBalance: updated.vehicle.salePendingBalance,
              lang,
            });
          };

          const templateCandidates =
            updated.agreementType === 'PURCHASE' || updated.agreementType === 'SALE'
              ? resolveSignedDocumentTemplateCandidates(updated.agreementType)
              : [resolveWhatsAppTemplateName(updated.agreementType)].filter(Boolean);
          const alreadySent = mobile10
            ? await prisma.messageLog
                .findFirst({
                  where: {
                    referenceId: updated.id,
                    channel: 'WHATSAPP',
                    eventType: updated.agreementType,
                    status: 'SENT',
                  },
                  select: { id: true },
                })
                .catch(() => null)
            : null;

          let pdfSent = false;
          if (
            !alreadySent &&
            mobile10 &&
            templateCandidates.length > 0 &&
            getWhatsAppCloudToken() &&
            process.env.WHATSAPP_PHONE_NUMBER_ID
          ) {
            const safeReg = String(updated.vehicle.registration || 'UNREG').replace(/[^A-Za-z0-9_-]/g, '').toUpperCase();
            const fileName = `Hariram-${updated.agreementType}-${safeReg}-signed.pdf`;
            const docBodyParams = buildSignedDocumentTemplateParams({
              signerName: updated.signerName,
              vehicleLabel,
            });
            const dealBodyParams =
              updated.agreementType === 'BOOKING_TOKEN'
                ? [
                    updated.signerName || 'Customer',
                    vehicleLabel,
                    Number(updated.token?.amount || updated.dealAmount || 0).toLocaleString('en-IN'),
                    Number(updated.token?.agreedSalePrice || updated.dealAmount || 0).toLocaleString('en-IN'),
                  ]
                : [
                    updated.signerName || 'Customer',
                    vehicleLabel,
                    Number(updated.dealAmount || 0).toLocaleString('en-IN'),
                    Math.max(
                      0,
                      Number(
                        updated.agreementType === 'PURCHASE'
                          ? updated.vehicle.purchasePendingBalance || 0
                          : updated.vehicle.salePendingBalance || 0
                      )
                    ).toLocaleString('en-IN'),
                  ];
            let docRes = null;
            let usedTemplateName = templateCandidates[0];
            for (const candidateName of templateCandidates) {
              usedTemplateName = candidateName;
              const isTwoParam =
                candidateName === 'purchase_signed_document_v2' ||
                candidateName === 'sell_signed_document_v2' ||
                candidateName === 'signed_document' ||
                candidateName === 'sell_signed_document';
              docRes = await sendMetaWhatsAppDocumentTemplate({
                mobile: mobile10,
                pdfBuffer: signedBuf,
                fileName,
                templateName: candidateName,
                bodyParams: isTwoParam ? docBodyParams : dealBodyParams,
                lang: notifyLang,
              }).catch((err) => ({ success: false, error: err?.message || 'Document send failed' }));
              if (docRes?.success) break;
            }
            pdfSent = Boolean(docRes?.success);
            await prisma.messageLog
              .create({
                data: {
                  channel: 'WHATSAPP',
                  eventType: updated.agreementType,
                  recipientMobile: mobile10,
                  referenceId: updated.id,
                  provider: 'META_CLOUD_DOC',
                  status: docRes?.success ? 'SENT' : 'FAILED',
                  errorMessage: docRes?.success ? null : redactRawGovIds(docRes?.error || 'PDF template send failed'),
                  payload: {
                    fileName,
                    templateName: usedTemplateName,
                    attemptedTemplates: templateCandidates,
                    syncedVia: 'POLL_V33',
                    lang: notifyLang,
                  },
                },
              })
              .catch(() => {});
          }

          if (!pdfSent && !alreadySent) {
            await sendAutoDealNotification({
              eventType: updated.agreementType,
              mobile: updated.signerMobile,
              referenceId: updated.id,
              buildMessage: buildFallbackText,
            }).catch(() => {});
          }
        }
      }

      return { agreement: updated || agreement, syncMeta: { ...baseSyncMeta, justCompleted: claim.count > 0 } };
    }

    if (
      ['EXPIRED', 'REJECTED', 'FAILED', 'CANCELLED'].includes(pStatus) ||
      inv?.anyExpired ||
      inv?.anyRejected
    ) {
      const nextStatus = pStatus === 'EXPIRED' || inv?.anyExpired ? 'EXPIRED' : 'FAILED';
      const reason = inv?.anyRejected
        ? 'Customer rejected/declined signing session.'
        : inv?.anyExpired || pStatus === 'EXPIRED'
          ? 'Signing link expired. Tap Re-Send Signing Link.'
          : `Provider status: ${pStatus}`;
      const updated = await prisma.vehicleAgreement.update({
        where: { id: agreement.id },
        data: {
          status: nextStatus,
          failureReason: reason,
        },
        include: { vehicle: true },
      });
      if (!skipRevalidate) {
        revalidatePath('/inventory');
        revalidatePath('/agreements');
      }
      return { agreement: updated, syncMeta: baseSyncMeta };
    }

    // Backfill active signingUrl from Leegality invitationUrl if missing, and save latest check metadata
    const prevTrail =
      agreement.auditTrail && typeof agreement.auditTrail === 'object' && !Array.isArray(agreement.auditTrail)
        ? agreement.auditTrail
        : {};
    const needUrlBackfill = !agreement.signingUrl && inv?.activeSignUrl;
    const needExpiryUpdate = inv?.expiryDate && prevTrail.invitationExpiryDate !== inv.expiryDate;
    if (needUrlBackfill || needExpiryUpdate) {
      const patched = await prisma.vehicleAgreement.update({
        where: { id: agreement.id },
        data: {
          ...(needUrlBackfill ? { signingUrl: inv.activeSignUrl } : {}),
          auditTrail: sanitizeAuditObject({
            ...prevTrail,
            ...(inv?.expiryDate ? { invitationExpiryDate: inv.expiryDate } : {}),
            lastProviderStatus: pStatus || 'SENT',
            lastCheckedAt: baseSyncMeta.checkedAt,
          }),
        },
        include: { vehicle: true },
      });
      return { agreement: patched, syncMeta: baseSyncMeta };
    }

    return { agreement, syncMeta: baseSyncMeta };
  } catch (syncErr) {
    console.error('Agreement live provider sync skipped:', syncErr?.message || syncErr);
    return { agreement, syncMeta: { error: syncErr?.message || 'Sync error', checkedAt: new Date().toISOString() } };
  }
}

export async function getAgreementStatus(agreementId, options = {}) {
  try {
    await requireAdmin();
    let agreement = await prisma.vehicleAgreement.findUnique({
      where: { id: agreementId },
      include: { vehicle: true },
    });
    if (!agreement) {
      return { success: false, error: 'Agreement not found.' };
    }
    const { agreement: synced, syncMeta } = await syncPendingAgreementFromProvider(agreement, {
      skipRevalidate: false,
      forceSync: Boolean(options?.forceSync),
    });
    let lastWhatsAppLog = null;
    if (['COMPLETED', 'OFFLINE_SIGNED'].includes(synced?.status)) {
      const log = await prisma.messageLog
        .findFirst({
          where: {
            referenceId: synced.id,
            channel: 'WHATSAPP',
            eventType: synced.agreementType,
          },
          orderBy: { createdAt: 'desc' },
          select: {
            status: true,
            provider: true,
            errorMessage: true,
            payload: true,
            createdAt: true,
          },
        })
        .catch(() => null);
      if (log) {
        lastWhatsAppLog = {
          status: log.status,
          provider: log.provider || null,
          errorMessage: log.errorMessage || null,
          templateName: log.payload?.templateName || null,
          createdAt: log.createdAt ? log.createdAt.toISOString() : null,
        };
      }
    }
    return {
      success: true,
      agreement: serializeAgreement(synced),
      syncMeta,
      lastWhatsAppLog,
    };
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
      lang,
      templateParams: [agreement.signerName || 'Customer', vehicleLabel, signingUrl],
      referenceId: agreement.id,
      forceResend: true,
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
        paidAmount: Math.max(0, Number(agreement.dealAmount || 0) - Number(agreement.vehicle.purchasePendingBalance || 0)),
        pendingBalance: agreement.vehicle.purchasePendingBalance,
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

    const confirmParams =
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

    return await sendDealNotification({
      channel,
      eventType: agreement.agreementType,
      mobile: agreement.signerMobile,
      message,
      lang,
      templateParams: confirmParams,
      referenceId: agreement.id,
      forceResend: true,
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
      forceResend: true,
    });
  } catch (error) {
    console.error('Failed to dispatch receipt notification:', error);
    return { success: false, error: error.message || 'Failed to send notification.' };
  }
}

/**
 * Fetches all agreements + latest message logs + KPI summary for the /agreements Hub page.
 */
export async function getAllAgreementsHub() {
  try {
    await requireAdmin();

    const [agreements, messageLogs] = await Promise.all([
      prisma.vehicleAgreement.findMany({
        include: {
          vehicle: {
            select: {
              id: true,
              make: true,
              model: true,
              year: true,
              registration: true,
              status: true,
              purchaseDate: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 250,
      }),
      prisma.messageLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 500,
        select: {
          id: true,
          referenceId: true,
          channel: true,
          eventType: true,
          provider: true,
          status: true,
          createdAt: true,
        },
      }),
    ]);

    // Auto-sync up to 5 PENDING_SIGN agreements directly from Leegality v3.3 on page refresh
    const pendingToSync = agreements
      .filter(
        (a) =>
          a.status === 'PENDING_SIGN' &&
          a.esignTransactionId &&
          (a.esignProvider === 'LEEGALITY' || a.esignProvider === 'SIGNZY')
      )
      .slice(0, 5);
    if (pendingToSync.length > 0) {
      const synced = await Promise.allSettled(
        pendingToSync.map((a) => syncPendingAgreementFromProvider(a, { skipRevalidate: true }))
      );
      const syncedById = new Map();
      synced.forEach((r) => {
        const val = r.status === 'fulfilled' ? r.value?.agreement || r.value : null;
        if (val?.id) syncedById.set(val.id, val);
      });
      for (let i = 0; i < agreements.length; i++) {
        const fresh = syncedById.get(agreements[i].id);
        if (fresh) {
          agreements[i] = { ...agreements[i], ...fresh, vehicle: agreements[i].vehicle };
        }
      }
    }

    const logsByAgreement = new Map();
    for (const log of messageLogs) {
      if (!log.referenceId) continue;
      if (!logsByAgreement.has(log.referenceId)) {
        logsByAgreement.set(log.referenceId, []);
      }
      const list = logsByAgreement.get(log.referenceId);
      if (list.length < 3) {
        list.push({
          id: log.id,
          channel: log.channel,
          eventType: log.eventType,
          provider: log.provider || null,
          status: log.status,
          createdAt: log.createdAt ? log.createdAt.toISOString() : null,
        });
      }
    }

    const unitCostInr = Math.max(1, Number(process.env.NEXT_PUBLIC_ESIGN_UNIT_COST || 25) || 25);
    let signedCount = 0;
    let pendingCount = 0;
    let failedCount = 0;
    let customerEsignCount = 0;
    let dealerBypassCount = 0;

    const items = agreements.map((a) => {
      if (['COMPLETED', 'OFFLINE_SIGNED'].includes(a.status)) signedCount += 1;
      if (a.status === 'PENDING_SIGN') pendingCount += 1;
      if (['FAILED', 'EXPIRED'].includes(a.status)) failedCount += 1;
      if (a.partyType === 'DEALER') {
        dealerBypassCount += 1;
      } else if (
        a.esignProvider !== 'OFFLINE' &&
        ['COMPLETED', 'PENDING_SIGN', 'CUSTOMER_SIGNED'].includes(a.status)
      ) {
        customerEsignCount += 1;
      }

      return {
        ...serializeAgreement(a),
        vehicle: a.vehicle || null,
        vehicleLabel: a.vehicle
          ? `${a.vehicle.make} ${a.vehicle.model}${a.vehicle.registration ? ` (${a.vehicle.registration})` : ''}`
          : 'Vehicle',
        messageLogs: logsByAgreement.get(a.id) || [],
      };
    });

    return {
      success: true,
      agreements: items,
      summary: {
        total: items.length,
        signedCount,
        pendingCount,
        failedCount,
        unitCostInr,
        estimatedSpendInr: customerEsignCount * unitCostInr,
        dealerBypassCount,
        estimatedSavedInr: dealerBypassCount * unitCostInr,
      },
    };
  } catch (error) {
    console.error('Failed to load agreements hub:', error);
    return { success: false, error: error.message || 'Failed to load agreements hub.' };
  }
}

/**
 * Resends a COMPLETED or OFFLINE_SIGNED agreement PDF directly via Meta WhatsApp
 * DOCUMENT header template (or returns a clean manual WhatsApp fallback URL when unconfigured).
 */
export async function resendSignedAgreementPdf(agreementId, lang = 'EN') {
  try {
    const actor = await requireAdmin();
    if (!agreementId) {
      return { success: false, error: 'Agreement ID is required.' };
    }

    const agreement = await prisma.vehicleAgreement.findUnique({
      where: { id: agreementId },
      include: { vehicle: true, token: true },
    });
    if (!agreement) {
      return { success: false, error: 'Agreement not found.' };
    }
    if (!['COMPLETED', 'OFFLINE_SIGNED'].includes(agreement.status)) {
      return { success: false, error: 'Only signed agreements can be resent as a signed PDF.' };
    }

    const mobile10 = cleanTenDigitMobile(agreement.signerMobile);
    if (!mobile10) {
      return { success: false, error: 'Valid 10-digit customer mobile number is missing.' };
    }

    const vehicleLabel = agreement.vehicle
      ? `${agreement.vehicle.make} ${agreement.vehicle.model}${agreement.vehicle.registration ? ` (${agreement.vehicle.registration})` : ''}`
      : 'Vehicle';
    const fallbackText =
      agreement.agreementType === 'BOOKING_TOKEN'
        ? buildBookingTokenMessage({
            customerName: agreement.signerName,
            vehicleLabel,
            tokenAmount: agreement.token?.amount || agreement.dealAmount,
            agreedSalePrice: agreement.token?.agreedSalePrice,
            lang,
          })
        : agreement.agreementType === 'PURCHASE'
          ? buildPurchaseMessage({
              sellerName: agreement.signerName,
              vehicleLabel,
              purchasePrice: agreement.dealAmount,
              paidAmount: Math.max(0, Number(agreement.dealAmount || 0) - Math.max(0, Number(agreement.vehicle?.purchasePendingBalance || 0))),
              pendingBalance: Math.max(0, Number(agreement.vehicle?.purchasePendingBalance || 0)),
              lang,
            })
          : buildSaleMessage({
              customerName: agreement.signerName,
              vehicleLabel,
              salePrice: agreement.dealAmount,
              pendingBalance: agreement.vehicle?.salePendingBalance || 0,
              lang,
            });
    const fallbackUrl = `https://wa.me/91${mobile10}?text=${encodeURIComponent(fallbackText)}`;

    // NEVER substitute the blank unsigned draft PDF disguised as "-signed.pdf"!
    const isSignedImageFile = Boolean(agreement.signedPdfKey && /\.(webp|png|jpe?g)$/i.test(agreement.signedPdfKey));
    if (isSignedImageFile) {
      return {
        success: false,
        error: 'Uploaded wet-signed copy is a photo, not a PDF. Use Phone Share Menu to send the photo directly.',
        fallbackUrl,
      };
    }
    const pdfKey = agreement.signedPdfKey || agreement.unsignedPdfKey;
    if (!pdfKey || !isSafeDocumentKey(pdfKey)) {
      return { success: false, error: 'Signed PDF file is missing in storage.', fallbackUrl };
    }

    const templateCandidates =
      agreement.agreementType === 'PURCHASE' || agreement.agreementType === 'SALE'
        ? resolveSignedDocumentTemplateCandidates(agreement.agreementType)
        : [resolveWhatsAppTemplateName(agreement.agreementType)].filter(Boolean);
    if (!getWhatsAppCloudToken() || !process.env.WHATSAPP_PHONE_NUMBER_ID || templateCandidates.length === 0) {
      return {
        success: true,
        isMock: true,
        fallbackUrl,
        error: 'Meta PDF template not configured yet — opened manual WhatsApp fallback.',
      };
    }

    const { buffer } = await getFileBufferFromR2(pdfKey);
    const safeReg = String(agreement.vehicle?.registration || 'UNREG').replace(/[^A-Za-z0-9_-]/g, '').toUpperCase();
    const fileName = `Hariram-${agreement.agreementType}-${safeReg}-signed.pdf`;
    const bodyParams =
      agreement.agreementType === 'BOOKING_TOKEN'
        ? [
            agreement.signerName || 'Customer',
            vehicleLabel,
            Number(agreement.token?.amount || agreement.dealAmount || 0).toLocaleString('en-IN'),
            Number(agreement.token?.agreedSalePrice || agreement.dealAmount || 0).toLocaleString('en-IN'),
          ]
        : [
            agreement.signerName || 'Customer',
            vehicleLabel,
            Number(agreement.dealAmount || 0).toLocaleString('en-IN'),
            Math.max(
              0,
              Number(
                agreement.agreementType === 'PURCHASE'
                  ? agreement.vehicle?.purchasePendingBalance || 0
                  : agreement.vehicle?.salePendingBalance || 0
              )
            ).toLocaleString('en-IN'),
          ];

    const docBodyParams = buildSignedDocumentTemplateParams({
      signerName: agreement.signerName,
      vehicleLabel,
    });
    let sendRes = { success: false, error: 'Resend signed PDF failed' };
    let usedTemplateName = templateCandidates[0];
    for (const candidateName of templateCandidates) {
      usedTemplateName = candidateName;
      const isTwoParamSignedTpl =
        candidateName === 'purchase_signed_document_v2' ||
        candidateName === 'sell_signed_document_v2' ||
        candidateName === 'signed_document' ||
        candidateName === 'sell_signed_document';
      sendRes = await sendMetaWhatsAppDocumentTemplate({
        mobile: mobile10,
        pdfBuffer: buffer,
        fileName,
        templateName: candidateName,
        bodyParams: isTwoParamSignedTpl ? docBodyParams : bodyParams,
        lang,
      }).catch((err) => ({ success: false, error: err?.message || 'Document send failed' }));
      if (sendRes?.success) break;
    }

    await prisma.messageLog
      .create({
        data: {
          channel: 'WHATSAPP',
          eventType: agreement.agreementType,
          recipientMobile: mobile10,
          referenceId: agreement.id,
          provider: 'META_CLOUD_DOC',
          status: sendRes.success ? 'SENT' : 'FAILED',
          errorMessage: sendRes.success ? null : redactRawGovIds(sendRes.error || 'Resend signed PDF failed'),
          payload: {
            fileName,
            templateName: usedTemplateName,
            attemptedTemplates: templateCandidates,
            manualResend: true,
            message: fallbackText,
            lang,
          },
        },
      })
      .catch(() => {});

    logAuditEvent({
      event: 'RESEND_SIGNED_PDF',
      actor,
      target: `VehicleAgreement:${agreement.id}`,
      meta: { sent: Boolean(sendRes.success), agreementType: agreement.agreementType },
    });

    if (!sendRes.success) {
      return { success: false, error: sendRes.error || 'Could not send signed PDF.', fallbackUrl };
    }
    return { success: true, messageId: sendRes.providerMsgId || sendRes.messageId || null, fileName };
  } catch (error) {
    logAuditEvent({ event: 'RESEND_SIGNED_PDF_ERROR', target: `VehicleAgreement:${agreementId}` });
    return { success: false, error: error.message || 'Failed to resend signed PDF.' };
  }
}

/**
 * Generates an expiring HMAC-SHA256-signed customer Terms & Conditions consent link (`/agree?token=...`).
 * Backed by PostgreSQL (`VehicleAgreement.auditTrail.termsConsent` + `AuditLog`), never in-memory Maps.
 */
export async function createTermsConsentLink({ agreementId, ttlHours = 72 }) {
  try {
    const actor = await requireAdmin();
    if (!agreementId) {
      return { success: false, error: 'Agreement ID is required.' };
    }
    const agreement = await prisma.vehicleAgreement.findUnique({
      where: { id: agreementId },
      include: { vehicle: { select: { make: true, model: true, registration: true } } },
    });
    if (!agreement) {
      return { success: false, error: 'Agreement not found.' };
    }

    // Enforce mandatory customer address server-side for non-token customer deals
    if (
      agreement.partyType !== 'DEALER' &&
      agreement.agreementType !== 'BOOKING_TOKEN' &&
      !String(agreement.auditTrail?.billBookDetails?.partyAddress || '').trim()
    ) {
      return {
        success: false,
        error: 'Customer Full Address is required before sending the 1-Link. Enter address & click Save & Regenerate PDF first.',
      };
    }

    // Auto-prepare the Leegality e-Sign session (reusing existing active session!)
    // so the single customer link seamlessly flows: Terms → Accept → Next → e-Sign.
    let activeAgreement = agreement;
    let serializedUpdated = null;
    let esignError = null;
    if (
      agreement.partyType !== 'DEALER' &&
      !['COMPLETED', 'OFFLINE_SIGNED'].includes(agreement.status) &&
      !agreement.signingUrl &&
      agreement.unsignedPdfKey &&
      cleanTenDigitMobile(agreement.signerMobile)
    ) {
      const esignRes = await initiateInAppEsign({ agreementId: agreement.id });
      if (esignRes?.success && esignRes.agreement) {
        serializedUpdated = esignRes.agreement;
        activeAgreement = {
          ...agreement,
          signingUrl: esignRes.signingUrl || esignRes.agreement.signingUrl,
          status: esignRes.agreement.status,
          auditTrail: esignRes.agreement.auditTrail,
        };
      } else {
        esignError = esignRes?.error || 'Could not start e-Sign session right now.';
      }
    }

    const { token, expiresAt } = signTermsConsentToken(agreement.id, ttlHours);
    let baseUrl = (process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
    if (!baseUrl) {
      try {
        const hdrs = await headers();
        const host = hdrs.get('x-forwarded-host') || hdrs.get('host') || 'localhost:3000';
        const proto = hdrs.get('x-forwarded-proto') || (host.includes('localhost') ? 'http' : 'https');
        baseUrl = `${proto}://${host}`;
      } catch {
        baseUrl = 'http://localhost:3000';
      }
    }
    const url = `${baseUrl}/agree?token=${encodeURIComponent(token)}`;
    const mobile10 = cleanTenDigitMobile(agreement.signerMobile);
    const vehicleLabel = [agreement.vehicle?.make, agreement.vehicle?.model, agreement.vehicle?.registration]
      .filter(Boolean)
      .join(' ');
    const message = activeAgreement.signingUrl
      ? `Namaste ${agreement.signerName || 'Customer'}, please accept the Terms & Conditions and complete e-Sign for your Hariram Motors deal (${vehicleLabel}) using this single link: ${url}`
      : `Namaste ${agreement.signerName || 'Customer'}, please review and confirm the Terms & Conditions for your Hariram Motors deal (${vehicleLabel}) here: ${url}`;
    const whatsappUrl = mobile10
      ? `https://wa.me/91${mobile10}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`;

    const prevTrail =
      activeAgreement.auditTrail && typeof activeAgreement.auditTrail === 'object' && !Array.isArray(activeAgreement.auditTrail)
        ? activeAgreement.auditTrail
        : {};

    logAuditEvent({
      event: 'TERMS_CONSENT_LINK_CREATED',
      actor,
      target: `VehicleAgreement:${agreement.id}`,
      outcome: 'SUCCESS',
      meta: {
        agreementType: agreement.agreementType,
        expiresAt,
        hasSigningUrl: Boolean(activeAgreement.signingUrl),
      },
    });

    return {
      success: true,
      url,
      expiresAt,
      whatsappUrl,
      hasSigningUrl: Boolean(activeAgreement.signingUrl),
      esignError,
      agreement: serializedUpdated,
      agreed: Boolean(prevTrail.termsConsent?.agreed),
      agreedAt: prevTrail.termsConsent?.agreedAt || null,
    };
  } catch (error) {
    console.error('createTermsConsentLink error:', error?.message);
    return { success: false, error: 'Could not generate terms consent link.' };
  }
}

const ADDRESS_DOC_PRIORITY = [
  'Aadhaar Back',
  'Aadhaar Front',
  'Aadhar Card',
  'RC Back',
  'RC Front',
  'RC Book',
];

/**
 * Returns safe image document references (Aadhaar / RC) already uploaded on a
 * vehicle or token so the UI can extract the customer address client-side with
 * 1 tap (zero re-snapping, zero server-side OCR, zero ID number storage).
 */
export async function getVehicleAddressDocs({ vehicleId, tokenId = null } = {}) {
  try {
    await requireAdmin();
    if (!vehicleId || typeof vehicleId !== 'string') {
      return { success: true, docs: [] };
    }

    const [vehicle, token] = await Promise.all([
      prisma.vehicle.findUnique({
        where: { id: vehicleId },
        select: { uploadedDocs: true },
      }),
      tokenId
        ? prisma.vehicleToken.findUnique({
            where: { id: tokenId },
            select: { uploadedDocs: true },
          })
        : Promise.resolve(null),
    ]);

    const rawDocs = [
      ...(Array.isArray(token?.uploadedDocs) ? token.uploadedDocs : []),
      ...(Array.isArray(vehicle?.uploadedDocs) ? vehicle.uploadedDocs : []),
    ];

    const safeImageDocs = rawDocs
      .filter((d) => {
        if (!d || typeof d !== 'object' || !d.fileKey) return false;
        if (!isSafeDocumentKey(d.fileKey)) return false;
        const mime = String(d.mimeType || '').toLowerCase();
        const key = String(d.fileKey || '').toLowerCase();
        if (mime === 'application/pdf' || key.endsWith('.pdf')) return false;
        return ADDRESS_DOC_PRIORITY.some(
          (p) => p.toLowerCase() === String(d.docType || '').trim().toLowerCase()
        );
      })
      .map((d) => ({
        docType: String(d.docType || 'Document').trim(),
        fileKey: String(d.fileKey),
      }))
      .sort((a, b) => {
        const ai = ADDRESS_DOC_PRIORITY.findIndex((p) => p.toLowerCase() === a.docType.toLowerCase());
        const bi = ADDRESS_DOC_PRIORITY.findIndex((p) => p.toLowerCase() === b.docType.toLowerCase());
        return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
      });

    // Deduplicate by fileKey
    const seen = new Set();
    const docs = [];
    for (const d of safeImageDocs) {
      if (seen.has(d.fileKey)) continue;
      seen.add(d.fileKey);
      docs.push(d);
    }
    return { success: true, docs };
  } catch (error) {
    console.error('getVehicleAddressDocs error:', error?.message);
    return { success: false, docs: [] };
  }
}

/**
 * 1-tap retry to archive any agreement (e-Signed, Wet-Signed, or Dealer PDF) into
 * its exact year-wise Google Drive folder (`HARIRAM DATA/<YYYY>/<section>/<CAR>/`).
 */
export async function retryAgreementDriveSync(agreementId) {
  try {
    await requireAdmin();
    if (!driveConfigured()) {
      return { success: false, error: 'Google Drive is not configured on Render.' };
    }
    const agreement = await prisma.vehicleAgreement.findUnique({
      where: { id: agreementId },
      include: { vehicle: true },
    });
    if (!agreement) {
      return { success: false, error: 'Agreement not found.' };
    }
    const sourceKey = agreement.signedPdfKey || agreement.unsignedPdfKey;
    if (!sourceKey || !isSafeDocumentKey(sourceKey)) {
      return { success: false, error: 'No stored agreement file found in R2 to upload.' };
    }

    let { buffer } = await getFileBufferFromR2(sourceKey);
    const prevTrail =
      agreement.auditTrail && typeof agreement.auditTrail === 'object' && !Array.isArray(agreement.auditTrail)
        ? agreement.auditTrail
        : {};
    let auditPdfBuffer = null;
    if (prevTrail.auditTrailPdfKey && isSafeDocumentKey(prevTrail.auditTrailPdfKey)) {
      auditPdfBuffer = await getFileBufferFromR2(prevTrail.auditTrailPdfKey)
        .then((r) => r.buffer)
        .catch(() => null);
    }

    // Auto-repair legacy non-PDF wet-signed images (.webp/.png/.jpg) into a real composited `.pdf`
    // so Google Drive Apps Script never rejects with `200 bad_file` AND preview shows the real PDF!
    let nextSignedPdfKey = null;
    let fileExt = 'pdf';
    if (!isPdfBuffer(buffer)) {
      let basePdfBuffer = null;
      if (agreement.unsignedPdfKey && isSafeDocumentKey(agreement.unsignedPdfKey)) {
        basePdfBuffer = await getFileBufferFromR2(agreement.unsignedPdfKey)
          .then((r) => r.buffer)
          .catch(() => null);
      }
      const repaired = await normalizeUploadedAgreementToPdf({
        fileBuffer: buffer,
        basePdfBuffer,
        agreementType: agreement.agreementType,
        signedAt: agreement.signedAt || new Date(),
        mode: prevTrail.wetSignMode === 'FULL_PAGE' ? 'FULL_PAGE' : 'SIGNATURE_BOX',
      });
      buffer = repaired.pdfBuffer;
      if (agreement.status === 'OFFLINE_SIGNED') {
        const repairedKey = buildAgreementPdfKey({
          vehicleId: agreement.vehicleId,
          agreementId: `${agreement.id}-wet-${Date.now()}`,
          signed: true,
        });
        await uploadFileToR2({
          buffer,
          key: repairedKey,
          contentType: 'application/pdf',
          metadata: { agreementId: agreement.id, wetSignMode: repaired.appliedMode, repaired: 'true' },
        });
        nextSignedPdfKey = repairedKey;
      }
    }

    const variant =
      agreement.status === 'COMPLETED'
        ? 'SIGNED'
        : agreement.status === 'OFFLINE_SIGNED'
          ? 'WET-SIGNED'
          : agreement.partyType === 'DEALER'
            ? 'DEALER'
            : 'DRAFT';

    const driveRes = await archiveAgreementToDrive({
      agreement,
      pdfBuffer: buffer,
      auditPdfBuffer,
      fileExt,
      variant,
    });

    if (!driveRes.ok) {
      await prisma.vehicleAgreement.update({
        where: { id: agreement.id },
        data: {
          ...(nextSignedPdfKey ? { signedPdfKey: nextSignedPdfKey } : {}),
          auditTrail: sanitizeAuditObject({ ...prevTrail, driveError: driveRes.error || 'Drive sync failed.' }),
        },
      });
      if (nextSignedPdfKey && sourceKey !== nextSignedPdfKey && sourceKey !== agreement.unsignedPdfKey) {
        await deleteFileFromR2(sourceKey).catch(() => {});
      }
      return { success: false, error: driveRes.error || 'Google Drive upload failed.' };
    }

    const updated = await prisma.vehicleAgreement.update({
      where: { id: agreement.id },
      data: {
        ...(nextSignedPdfKey ? { signedPdfKey: nextSignedPdfKey } : {}),
        auditTrail: sanitizeAuditObject({
          ...prevTrail,
          drivePath: driveRes.drivePath,
          driveYear: driveRes.year,
          ...(driveRes.driveAuditPath ? { driveAuditPath: driveRes.driveAuditPath } : {}),
          driveError: null,
        }),
      },
    });
    if (nextSignedPdfKey && sourceKey !== nextSignedPdfKey && sourceKey !== agreement.unsignedPdfKey) {
      await deleteFileFromR2(sourceKey).catch(() => {});
    }
    revalidatePath('/inventory');
    revalidatePath('/agreements');
    return {
      success: true,
      drivePath: driveRes.drivePath,
      agreement: serializeAgreement(updated),
    };
  } catch (error) {
    return { success: false, error: error?.message || 'Google Drive retry failed.' };
  }
}
