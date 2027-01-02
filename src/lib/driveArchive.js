// Unified, strictly year-wise Google Drive archiving engine for Hariram Motors.
// Folder structure matches the client's exact Google Drive layout:
//   HARIRAM DATA / <YYYY> / PURCHASE E-SIGN DOC / <CAR NAME REG> /
//   HARIRAM DATA / <YYYY> / HARIRAM KARAR       / <CAR NAME REG> /  (SALE & BOOKING_TOKEN)
//   HARIRAM DATA / <YYYY> / HARIRAM PEPAR       / <CAR NAME REG> /  (RC, Aadhaar, PAN, Insurance, NOC, TTO — images + PDFs!)
//
// Guarantees:
// - Strict year-wise routing (`preferExactYear: true`) so 2027 sales never mix into 2026 folders.
// - Never creates empty folders (skips upload if zero valid bytes).
// - Uploads BOTH images (compressed A4 PDF) AND standalone PDF documents.
// - Never silently swallows Drive errors: logs structured errors & returns `{ ok: false, error }`.

import crypto from 'crypto';
import { driveConfigured, driveUploadVerified } from './googleDrive.js';
import {
  resolveCarFolderParts,
  resolveDealDriveYear,
  driveSectionForAgreement,
} from './driveCarFolder.js';
import { getFileBufferFromR2, isSafeDocumentKey } from './r2Storage.js';
import { combineCarDocPdf } from './carDocPdf.js';
import { logStructuredError } from './auditLog.js';

export const MAX_DRIVE_DOCS_PER_PDF = 18;
export const MAX_DRIVE_SOURCE_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_DRIVE_FINAL_PDF_BYTES = 12 * 1024 * 1024;

function sanitizeRegToken(reg) {
  return String(reg || 'UNREG').replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'UNREG';
}

function sanitizeDocSlug(docType, fallback = 'DOC') {
  const s = String(docType || fallback)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return s || fallback;
}

/**
 * Deterministic 12-char SHA-256 fingerprint of a vehicle's uploaded doc keys
 * so adding/replacing ANY doc automatically flags the vehicle for Drive re-sync.
 */
export function computeDocsFingerprint(docs = []) {
  const keys = (Array.isArray(docs) ? docs : [])
    .map((d) => String(d?.fileKey || '').trim())
    .filter(Boolean)
    .sort();
  if (!keys.length) return '';
  return crypto.createHash('sha256').update(keys.join('|')).digest('hex').slice(0, 12);
}

/**
 * Archives an agreement file (e-Signed PDF + Audit Trail, Wet-Signed copy, or Dealer PDF)
 * into `HARIRAM DATA/<dealYear>/<section>/<CAR NAME REG>/`.
 */
export async function archiveAgreementToDrive({
  agreement,
  pdfBuffer,
  auditPdfBuffer = null,
  fileExt = 'pdf',
  variant = 'SIGNED', // 'SIGNED' | 'WET-SIGNED' | 'DRAFT'
  yearOverride = null,
}) {
  if (!driveConfigured()) {
    return { ok: false, skipped: true, error: 'Google Drive is not configured.' };
  }
  const vehicle = agreement?.vehicle;
  const registration = vehicle?.registration;
  if (!registration) {
    return { ok: false, skipped: true, error: 'Vehicle registration is missing.' };
  }
  if (!pdfBuffer || !pdfBuffer.length) {
    return { ok: false, error: 'Agreement file buffer is empty.' };
  }

  const targetYear =
    yearOverride != null
      ? resolveDealDriveYear(`${yearOverride}-06-01`)
      : resolveDealDriveYear(
          agreement?.auditTrail?.billBookDetails?.dealDate ||
            agreement?.signedAt ||
            agreement?.createdAt ||
            new Date()
        );
  const section = driveSectionForAgreement(agreement?.agreementType);
  const safeReg = sanitizeRegToken(registration);
  const safeType = String(agreement?.agreementType || 'AGREEMENT').toUpperCase().replace(/[^A-Z0-9_]/g, '');
  const safeExt = ['pdf', 'jpg', 'jpeg', 'png', 'webp'].includes(String(fileExt || '').toLowerCase())
    ? String(fileExt).toLowerCase()
    : 'pdf';
  const mainFileName = `${safeReg}-${safeType}-${variant}.${safeExt}`;

  try {
    const folderParts = await resolveCarFolderParts({
      section,
      registration,
      carLabel: `${vehicle.make || ''} ${vehicle.model || ''}`.trim(),
      targetYear,
      preferExactYear: true,
    });

    const uploaded = await driveUploadVerified({
      folderParts,
      fileName: mainFileName,
      buffer: pdfBuffer,
      replaceExisting: true,
    });

    let driveAuditPath = null;
    if (
      auditPdfBuffer &&
      auditPdfBuffer.length >= 100 &&
      auditPdfBuffer.subarray(0, 5).toString('ascii') === '%PDF-'
    ) {
      try {
        const auditUp = await driveUploadVerified({
          folderParts,
          fileName: `${safeReg}-${safeType}-AUDIT.pdf`,
          buffer: auditPdfBuffer,
          replaceExisting: true,
        });
        driveAuditPath = auditUp?.path || null;
      } catch (auditErr) {
        logStructuredError({ action: 'driveArchive.auditPdf', error: auditErr });
      }
    }

    return {
      ok: true,
      year: targetYear,
      section,
      drivePath: uploaded?.path || null,
      driveAuditPath,
      fileName: mainFileName,
    };
  } catch (error) {
    logStructuredError({ action: 'driveArchive.agreement', error });
    return {
      ok: false,
      year: targetYear,
      section,
      error: String(error?.message || 'Google Drive upload failed.').slice(0, 220),
    };
  }
}

/**
 * Archives ALL uploaded documents for a vehicle (both photos AND standalone PDFs!)
 * into `HARIRAM DATA/<vehicleYear>/HARIRAM PEPAR/<CAR NAME REG>/`.
 * - Photos are compressed via sharp (JPEG q78, max 1600px) into a single ordered `<last4>.pdf`.
 * - Standalone PDFs (Insurance, RC, NOC, Aadhaar PDFs) are uploaded individually so ZERO PDFs are dropped!
 */
export async function archiveVehicleDocsToDrive({ vehicle, tokenDocs = [], yearOverride = null }) {
  if (!driveConfigured()) {
    return { ok: false, skipped: true, error: 'Google Drive is not configured.' };
  }
  if (!vehicle?.registration) {
    return { ok: false, skipped: true, error: 'Vehicle registration is required.' };
  }

  const combinedDocs = [
    ...(Array.isArray(vehicle.uploadedDocs) ? vehicle.uploadedDocs : []),
    ...(Array.isArray(tokenDocs) ? tokenDocs : []),
  ];
  // Deduplicate by fileKey
  const seenKeys = new Set();
  const docs = [];
  for (const d of combinedDocs) {
    if (!d?.fileKey || !isSafeDocumentKey(d.fileKey)) continue;
    if (seenKeys.has(d.fileKey)) continue;
    seenKeys.add(d.fileKey);
    docs.push(d);
  }
  if (docs.length === 0) {
    return { ok: false, skipped: true, error: 'No uploaded documents found in R2 for this vehicle.' };
  }

  const targetYear =
    yearOverride != null
      ? resolveDealDriveYear(`${yearOverride}-06-01`)
      : resolveDealDriveYear(vehicle.purchaseDate || vehicle.createdAt || new Date());
  const safeReg = sanitizeRegToken(vehicle.registration);
  const last4 = safeReg.slice(-4) || 'DOCS';

  let sharpFn = null;
  const imgEntries = [];
  const pdfEntries = [];
  const succeededDocs = [];
  const failedDocs = [];
  const skippedDocs = [];

  for (const d of docs) {
    const keyLower = String(d.fileKey || '').toLowerCase();
    const mimeLower = String(d.mimeType || '').toLowerCase();
    const isPdf = mimeLower.includes('pdf') || keyLower.endsWith('.pdf');

    const { buffer } = await getFileBufferFromR2(d.fileKey).catch(() => ({ buffer: null }));
    if (!buffer || buffer.length === 0) {
      failedDocs.push(d.docType || d.fileKey);
      continue;
    }

    if (isPdf) {
      if (buffer.length <= MAX_DRIVE_FINAL_PDF_BYTES && buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
        pdfEntries.push({ docType: d.docType || 'DOCUMENT', buffer, fileKey: d.fileKey });
      } else {
        skippedDocs.push(`${d.docType || 'PDF'} (invalid or >12 MB)`);
      }
      continue;
    }

    if (imgEntries.length >= MAX_DRIVE_DOCS_PER_PDF || buffer.length > MAX_DRIVE_SOURCE_IMAGE_BYTES) {
      skippedDocs.push(`${d.docType || 'Image'} (>8 MB or packet cap)`);
      continue;
    }
    if (!sharpFn) {
      try {
        const sharpMod = await import('sharp');
        sharpFn = sharpMod.default || sharpMod;
      } catch {
        failedDocs.push(`${d.docType || 'Image'} (image encoder unavailable)`);
        continue;
      }
    }
    try {
      const jpegBuf = await sharpFn(buffer)
        .rotate()
        .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 78, mozjpeg: true })
        .toBuffer();
      imgEntries.push([d.docType || 'Other Document', `data:image/jpeg;base64,${jpegBuf.toString('base64')}`]);
      succeededDocs.push(d);
    } catch {
      failedDocs.push(`${d.docType || 'Image'} (unreadable)`);
    }
  }

  if (imgEntries.length === 0 && pdfEntries.length === 0) {
    return {
      ok: false,
      failedDocs,
      skippedDocs,
      error: 'No readable image or PDF documents found in R2 (no empty folder created).',
    };
  }

  try {
    const folderParts = await resolveCarFolderParts({
      section: 'HARIRAM PEPAR',
      registration: vehicle.registration,
      carLabel: `${vehicle.make || ''} ${vehicle.model || ''}`.trim(),
      targetYear,
      preferExactYear: true,
    });

    const uploadedPaths = [];
    let totalBytes = 0;

    if (imgEntries.length > 0) {
      const pdfBuffer = await combineCarDocPdf(imgEntries, vehicle.registration);
      if (pdfBuffer && pdfBuffer.length > 0 && pdfBuffer.length <= MAX_DRIVE_FINAL_PDF_BYTES) {
        const up = await driveUploadVerified({
          folderParts,
          fileName: `${last4}.pdf`,
          buffer: pdfBuffer,
          replaceExisting: true,
        });
        if (up?.path) uploadedPaths.push(up.path);
        totalBytes += pdfBuffer.length;
      } else {
        failedDocs.push(`${last4}.pdf (exceeded 12 MB Drive limit)`);
      }
    }

    const usedPdfNames = new Map();
    for (const p of pdfEntries) {
      const slug = sanitizeDocSlug(p.docType, 'DOC');
      const count = (usedPdfNames.get(slug) || 0) + 1;
      usedPdfNames.set(slug, count);
      const fileName = count === 1 ? `${safeReg}-${slug}.pdf` : `${safeReg}-${slug}-${count}.pdf`;
      try {
        const up = await driveUploadVerified({
          folderParts,
          fileName,
          buffer: p.buffer,
          replaceExisting: true,
        });
        if (up?.path) uploadedPaths.push(up.path);
        totalBytes += p.buffer.length;
        succeededDocs.push({ fileKey: p.fileKey });
      } catch {
        failedDocs.push(fileName);
      }
    }

    if (uploadedPaths.length === 0) {
      return { ok: false, failedDocs, skippedDocs, error: 'Document packet exceeded Drive size limit or failed to upload.' };
    }

    // Only record full synced fingerprint when ZERO docs failed so partial syncs get retried cleanly!
    const isComplete = failedDocs.length === 0 && skippedDocs.length === 0;
    const fingerprint = isComplete ? computeDocsFingerprint(docs) : '';

    return {
      ok: true,
      partial: !isComplete,
      failedDocs,
      skippedDocs,
      year: targetYear,
      path: uploadedPaths[0],
      allPaths: uploadedPaths,
      count: succeededDocs.length,
      imageCount: imgEntries.length,
      pdfCount: pdfEntries.length,
      totalBytes,
      fingerprint,
    };
  } catch (error) {
    logStructuredError({ action: 'driveArchive.vehicleDocs', error });
    return {
      ok: false,
      year: targetYear,
      error: String(error?.message || 'Google Drive upload failed.').slice(0, 220),
    };
  }
}
