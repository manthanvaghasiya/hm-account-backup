import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import fs from 'fs/promises';
import path from 'path';
import { getDocSortRank, normalizeDocLabel } from './carDocPdf.js';

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const MARGIN = 36;

// Memory safety caps for Render free/starter tiers
const MAX_DOSSIER_ATTACHMENTS = 20;
const MAX_SINGLE_FILE_BYTES = 12 * 1024 * 1024;
const MAX_TOTAL_BYTES = 45 * 1024 * 1024;

let cachedDossierLogo = null;
async function loadBrandLogoBytes() {
  if (cachedDossierLogo !== null) return cachedDossierLogo;
  for (const filename of ['without_background_logo.png', 'icon-192.png']) {
    try {
      const logoPath = path.join(process.cwd(), 'public', filename);
      const bytes = await fs.readFile(logoPath);
      cachedDossierLogo = { bytes, isBanner: filename === 'without_background_logo.png' };
      return cachedDossierLogo;
    } catch {
      // Try next fallback asset
    }
  }
  cachedDossierLogo = false;
  return cachedDossierLogo;
}

const CORE_DOCS = [
  'RC Book',
  'Aadhar Card',
  'PAN Card',
  'NOC',
  'Second Key',
  'TTO',
  'Insurance',
];

function sanitizeWinAnsi(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/₹/g, 'Rs. ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatDate(d) {
  if (!d) return 'N/A';
  const parsed = new Date(d);
  if (Number.isNaN(parsed.getTime())) return 'N/A';
  return parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

async function normalizeImageToPdfEmbeddable(buffer, mimeType = '') {
  const lower = String(mimeType || '').toLowerCase();
  const isJpeg =
    lower.includes('jpeg') ||
    lower.includes('jpg') ||
    (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff);
  if (isJpeg) {
    return { format: 'jpg', buffer };
  }

  const isPng =
    lower.includes('png') ||
    (buffer.length >= 4 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47);
  if (isPng) {
    return { format: 'png', buffer };
  }

  // Convert WebP / HEIF / other image formats cleanly using sharp
  const sharpMod = await import('sharp');
  const sharpFn = sharpMod.default || sharpMod;
  const converted = await sharpFn(buffer).rotate().jpeg({ quality: 88 }).toBuffer();
  return { format: 'jpg', buffer: converted };
}

/**
 * Generates a merged Complete RTO Car Dossier A4 PDF:
 *  Page 1: Hariram Motors Cover Sheet + Document Checklist + Included Pages Index + Any Skipped Warnings
 *  Page 2+: Latest signed agreement PDF (or unsigned draft) + all uploaded KYC/RC/Insurance/NOC files
 */
export async function generateVehicleDossierPdf({
  vehicle,
  agreements = [],
  fetchFileBuffer,
}) {
  if (!vehicle) {
    throw new Error('Vehicle is required to build dossier PDF.');
  }

  const mergedPdf = await PDFDocument.create();
  const fontRegular = await mergedPdf.embedFont(StandardFonts.Helvetica);
  const fontBold = await mergedPdf.embedFont(StandardFonts.HelveticaBold);

  const navy = rgb(0.05, 0.29, 0.41);
  const teal = rgb(0.08, 0.43, 0.59);
  const gold = rgb(0.95, 0.72, 0.02);
  const slateDark = rgb(0.06, 0.09, 0.16);
  const slateMuted = rgb(0.39, 0.45, 0.55);
  const borderCol = rgb(0.8, 0.84, 0.88);
  const bgLight = rgb(0.97, 0.98, 0.99);
  const greenCol = rgb(0.08, 0.5, 0.24);
  const warnCol = rgb(0.75, 0.25, 0.15);

  const includedSections = [];
  const warnings = [];
  const regUpper = sanitizeWinAnsi((vehicle.registration || 'UNREGISTERED').toUpperCase());

  // 1. Pick latest signed agreement (COMPLETED / OFFLINE_SIGNED), else latest unsigned draft
  const safeAgreements = Array.isArray(agreements) ? agreements : [];
  const preferredAgreement =
    safeAgreements.find((a) => ['COMPLETED', 'OFFLINE_SIGNED'].includes(a.status) && a.signedPdfKey) ||
    safeAgreements.find((a) => a.signedPdfKey || a.unsignedPdfKey) ||
    null;

  if (preferredAgreement) {
    const pdfKey = preferredAgreement.signedPdfKey || preferredAgreement.unsignedPdfKey;
    if (pdfKey && typeof fetchFileBuffer === 'function') {
      try {
        const { buffer } = await fetchFileBuffer(pdfKey);
        const srcDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
        const pageIndices = srcDoc.getPageIndices();
        const copiedPages = await mergedPdf.copyPages(srcDoc, pageIndices);
        copiedPages.forEach((p) => mergedPdf.addPage(p));
        includedSections.push({
          title: `Agreement (${preferredAgreement.agreementType} - ${preferredAgreement.status})`,
          pages: copiedPages.length,
        });
      } catch (err) {
        warnings.push(
          `Skipped Agreement PDF (${sanitizeWinAnsi(preferredAgreement.agreementType)}): ${sanitizeWinAnsi(err?.message || 'File unavailable')}`
        );
      }
    }
  }

  // 2. Sort uploaded KYC / RC / Insurance / NOC files in canonical RTO sequence
  // (RC Front + Back -> RC Book -> Insurance -> Bank NOC -> Aadhaar Front + Back -> PAN -> TTO -> Buyer -> Other)
  const rawUploadedDocs = Array.isArray(vehicle.uploadedDocs) ? vehicle.uploadedDocs : [];
  const uploadedDocs = [...rawUploadedDocs].sort(
    (a, b) => getDocSortRank(a?.docType || a?.fileName) - getDocSortRank(b?.docType || b?.fileName)
  );
  let cumulativeBytes = 0;
  const maxIdx = Math.min(uploadedDocs.length, MAX_DOSSIER_ATTACHMENTS);
  if (uploadedDocs.length > MAX_DOSSIER_ATTACHMENTS) {
    warnings.push(
      `Attachment limit reached (${MAX_DOSSIER_ATTACHMENTS}); ${uploadedDocs.length - MAX_DOSSIER_ATTACHMENTS} extra file(s) skipped.`
    );
  }
  const PAIR_DEFS = [
    ['RC Front', 'RC Back', 'RC BOOK (FRONT & BACK)'],
    ['Aadhaar Card Front', 'Aadhaar Card Back', 'AADHAAR CARD (FRONT & BACK)'],
    ['Buyer Aadhaar Card Front', 'Buyer Aadhaar Card Back', 'BUYER AADHAAR CARD (FRONT & BACK)'],
  ];
  const consumedIndices = new Set();

  const tryReadDocBuffer = async (doc, idx) => {
    const docLabel = sanitizeWinAnsi(doc.docType || doc.fileName || `Document ${idx + 1}`);
    if (!doc?.fileKey || typeof fetchFileBuffer !== 'function') {
      warnings.push(`Skipped upload #${idx + 1}: missing storage key.`);
      return null;
    }
    const mime = String(doc.mimeType || '').toLowerCase();
    const isPdf = mime.includes('pdf') || String(doc.fileKey).toLowerCase().endsWith('.pdf');
    const { buffer, contentType } = await fetchFileBuffer(doc.fileKey);
    if (!buffer || buffer.length === 0) {
      warnings.push(`Skipped "${docLabel}": empty file.`);
      return null;
    }
    if (buffer.length > MAX_SINGLE_FILE_BYTES) {
      warnings.push(`Skipped "${docLabel}": exceeds 12 MB safety cap.`);
      return null;
    }
    if (cumulativeBytes + buffer.length > MAX_TOTAL_BYTES) {
      warnings.push(`Stopped after reaching 45 MB dossier packet limit.`);
      return { stopped: true };
    }
    cumulativeBytes += buffer.length;
    const effectiveMime = (contentType || mime || '').toLowerCase();
    return { docLabel, isPdf: isPdf || effectiveMime.includes('pdf'), buffer, effectiveMime };
  };

  for (let idx = 0; idx < maxIdx; idx++) {
    if (consumedIndices.has(idx)) continue;
    const doc = uploadedDocs[idx];
    const canonical = normalizeDocLabel(doc?.docType || doc?.fileName);
    const pairDef = PAIR_DEFS.find(([front]) => front === canonical);

    try {
      // Pair Front + Back images onto one crisp A4 page when both are present
      if (pairDef) {
        const [, backCanon, pairTitle] = pairDef;
        const backIdx = uploadedDocs.findIndex(
          (candidate, ci) =>
            ci > idx &&
            ci < maxIdx &&
            !consumedIndices.has(ci) &&
            normalizeDocLabel(candidate?.docType || candidate?.fileName) === backCanon &&
            !String(candidate?.mimeType || '').toLowerCase().includes('pdf') &&
            !String(candidate?.fileKey || '').toLowerCase().endsWith('.pdf')
        );
        const frontIsPdf =
          String(doc?.mimeType || '').toLowerCase().includes('pdf') ||
          String(doc?.fileKey || '').toLowerCase().endsWith('.pdf');
        if (backIdx !== -1 && !frontIsPdf) {
          const frontLoaded = await tryReadDocBuffer(doc, idx);
          if (frontLoaded?.stopped) break;
          const backLoaded = await tryReadDocBuffer(uploadedDocs[backIdx], backIdx);
          if (backLoaded?.stopped) break;
          if (frontLoaded && backLoaded && !frontLoaded.isPdf && !backLoaded.isPdf) {
            consumedIndices.add(idx);
            consumedIndices.add(backIdx);
            const fNorm = await normalizeImageToPdfEmbeddable(frontLoaded.buffer, frontLoaded.effectiveMime);
            const bNorm = await normalizeImageToPdfEmbeddable(backLoaded.buffer, backLoaded.effectiveMime);
            const fImg = fNorm.format === 'png' ? await mergedPdf.embedPng(fNorm.buffer) : await mergedPdf.embedJpg(fNorm.buffer);
            const bImg = bNorm.format === 'png' ? await mergedPdf.embedPng(bNorm.buffer) : await mergedPdf.embedJpg(bNorm.buffer);

            const pairPage = mergedPdf.addPage([A4_WIDTH, A4_HEIGHT]);
            pairPage.drawRectangle({ x: 0, y: A4_HEIGHT - 44, width: A4_WIDTH, height: 44, color: navy });
            pairPage.drawText(sanitizeWinAnsi(`HARIRAM MOTORS · ${pairTitle} · ${regUpper}`), {
              x: MARGIN,
              y: A4_HEIGHT - 27,
              size: 11,
              font: fontBold,
              color: rgb(1, 1, 1),
            });

            const boxW = A4_WIDTH - MARGIN * 2;
            const boxH = (A4_HEIGHT - 44 - MARGIN * 2 - 22) / 2;
            const drawSlot = (img, slotY, caption) => {
              pairPage.drawRectangle({
                x: MARGIN,
                y: slotY,
                width: boxW,
                height: boxH,
                borderColor: borderCol,
                borderWidth: 1,
                color: rgb(1, 1, 1),
              });
              pairPage.drawText(sanitizeWinAnsi(caption), {
                x: MARGIN + 8,
                y: slotY + boxH - 14,
                size: 8.5,
                font: fontBold,
                color: slateMuted,
              });
              const dims = img.scale(1);
              const pad = 12;
              const availW = boxW - pad * 2;
              const availH = boxH - 22 - pad;
              const scale = Math.min(availW / dims.width, availH / dims.height);
              const drawW = dims.width * scale;
              const drawH = dims.height * scale;
              pairPage.drawImage(img, {
                x: MARGIN + (boxW - drawW) / 2,
                y: slotY + pad + (availH - drawH) / 2,
                width: drawW,
                height: drawH,
              });
            };

            drawSlot(fImg, MARGIN + boxH + 22, frontLoaded.docLabel.toUpperCase());
            drawSlot(bImg, MARGIN, backLoaded.docLabel.toUpperCase());
            includedSections.push({ title: `Image Pair: ${pairTitle}`, pages: 1 });
            continue;
          }
        }
      }

      const loaded = await tryReadDocBuffer(doc, idx);
      if (!loaded) continue;
      if (loaded.stopped) break;
      const { docLabel, isPdf, buffer, effectiveMime } = loaded;

      if (isPdf) {
        const srcDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
        const copiedPages = await mergedPdf.copyPages(srcDoc, srcDoc.getPageIndices());
        copiedPages.forEach((p) => mergedPdf.addPage(p));
        includedSections.push({
          title: `PDF: ${docLabel}`,
          pages: copiedPages.length,
        });
      } else {
        const { format, buffer: normalizedBuf } = await normalizeImageToPdfEmbeddable(
          buffer,
          effectiveMime
        );
        const embeddedImg =
          format === 'png'
            ? await mergedPdf.embedPng(normalizedBuf)
            : await mergedPdf.embedJpg(normalizedBuf);

        const imgPage = mergedPdf.addPage([A4_WIDTH, A4_HEIGHT]);
        imgPage.drawRectangle({
          x: 0,
          y: A4_HEIGHT - 44,
          width: A4_WIDTH,
          height: 44,
          color: navy,
        });
        imgPage.drawText(
          sanitizeWinAnsi(`HARIRAM MOTORS · ${docLabel.toUpperCase()} · ${regUpper}`),
          {
            x: MARGIN,
            y: A4_HEIGHT - 27,
            size: 11,
            font: fontBold,
            color: rgb(1, 1, 1),
          }
        );

        const maxW = A4_WIDTH - MARGIN * 2;
        const maxH = A4_HEIGHT - 44 - MARGIN * 2;
        const dims = embeddedImg.scale(1);
        const scale = Math.min(maxW / dims.width, maxH / dims.height);
        const drawW = dims.width * scale;
        const drawH = dims.height * scale;

        imgPage.drawImage(embeddedImg, {
          x: (A4_WIDTH - drawW) / 2,
          y: MARGIN + (maxH - drawH) / 2,
          width: drawW,
          height: drawH,
        });

        includedSections.push({
          title: `Image: ${docLabel}`,
          pages: 1,
        });
      }
    } catch (err) {
      warnings.push(
        `Skipped "${sanitizeWinAnsi(doc?.docType || doc?.fileName || `Document ${idx + 1}`)}": ${sanitizeWinAnsi(err?.message || 'Unable to read or decode file')}`
      );
    }
  }

  // 3. Insert Cover Sheet at index 0 with exact final counts & warnings
  const coverPage = mergedPdf.insertPage(0, [A4_WIDTH, A4_HEIGHT]);
  const totalPages = mergedPdf.getPageCount();

  coverPage.drawRectangle({
    x: 0,
    y: A4_HEIGHT - 92,
    width: A4_WIDTH,
    height: 92,
    color: navy,
  });
  coverPage.drawRectangle({
    x: 0,
    y: A4_HEIGHT - 96,
    width: A4_WIDTH,
    height: 4,
    color: gold,
  });
  let logoDrawn = false;
  try {
    const logoAsset = await loadBrandLogoBytes();
    if (logoAsset && logoAsset.bytes) {
      const logoImg = await mergedPdf.embedPng(logoAsset.bytes);
      const logoH = logoAsset.isBanner ? 34 : 30;
      const logoW = logoH * (logoImg.width / logoImg.height);
      coverPage.drawImage(logoImg, {
        x: MARGIN,
        y: A4_HEIGHT - 44,
        width: logoW,
        height: logoH,
      });
      logoDrawn = true;
    }
  } catch {
    // Fallback cleanly to vector text wordmark
  }
  if (!logoDrawn) {
    coverPage.drawText('HARIRAM MOTORS', {
      x: MARGIN,
      y: A4_HEIGHT - 36,
      size: 20,
      font: fontBold,
      color: rgb(1, 1, 1),
    });
  }
  coverPage.drawText('Complete RTO & Vehicle Handover Dossier Packet', {
    x: MARGIN,
    y: A4_HEIGHT - 55,
    size: 10,
    font: fontBold,
    color: gold,
  });
  coverPage.drawText('Simada Canal, BRTS Rd, Surat, Gujarat 395006', {
    x: MARGIN,
    y: A4_HEIGHT - 72,
    size: 8.5,
    font: fontRegular,
    color: rgb(0.85, 0.92, 0.96),
  });

  const rightSummary = `Total Pages: ${totalPages}`;
  const rightW = fontBold.widthOfTextAtSize(rightSummary, 10);
  coverPage.drawText(rightSummary, {
    x: A4_WIDTH - MARGIN - rightW,
    y: A4_HEIGHT - 40,
    size: 10,
    font: fontBold,
    color: rgb(1, 1, 1),
  });

  let cursorY = A4_HEIGHT - 122;

  // Vehicle Summary Box
  const infoH = 96;
  coverPage.drawRectangle({
    x: MARGIN,
    y: cursorY - infoH,
    width: A4_WIDTH - MARGIN * 2,
    height: infoH,
    color: bgLight,
    borderColor: borderCol,
    borderWidth: 1,
  });
  coverPage.drawText('VEHICLE & DEAL OVERVIEW', {
    x: MARGIN + 12,
    y: cursorY - 16,
    size: 8.5,
    font: fontBold,
    color: teal,
  });
  coverPage.drawText(
    sanitizeWinAnsi(
      `${vehicle.make || ''} ${vehicle.model || ''}${vehicle.year ? ` (${vehicle.year})` : ''}`.trim()
    ),
    {
      x: MARGIN + 12,
      y: cursorY - 34,
      size: 12,
      font: fontBold,
      color: slateDark,
    }
  );
  coverPage.drawText(`Registration: ${regUpper} | Status: ${sanitizeWinAnsi(vehicle.status || 'IN_STOCK')}`, {
    x: MARGIN + 12,
    y: cursorY - 52,
    size: 9,
    font: fontBold,
    color: navy,
  });
  coverPage.drawText(
    `Purchase Mode: ${sanitizeWinAnsi(vehicle.purchasePartyType || 'CUSTOMER')} (${formatDate(vehicle.purchaseDate)}) | Sale Mode: ${sanitizeWinAnsi(vehicle.salePartyType || 'N/A')}${vehicle.saleDate ? ` (${formatDate(vehicle.saleDate)})` : ''}`,
    {
      x: MARGIN + 12,
      y: cursorY - 70,
      size: 8.5,
      font: fontRegular,
      color: slateMuted,
    }
  );
  coverPage.drawText(`Ref ID: ${sanitizeWinAnsi(vehicle.id).slice(0, 24)}`, {
    x: MARGIN + 12,
    y: cursorY - 84,
    size: 8,
    font: fontRegular,
    color: slateMuted,
  });

  // Document Checklist Grid
  cursorY -= infoH + 18;
  const receivedSet = new Set(
    (Array.isArray(vehicle.receivedDocs) ? vehicle.receivedDocs : []).map((d) =>
      String(d).toLowerCase()
    )
  );
  const checkH = 92;
  coverPage.drawRectangle({
    x: MARGIN,
    y: cursorY - checkH,
    width: A4_WIDTH - MARGIN * 2,
    height: checkH,
    color: rgb(1, 1, 1),
    borderColor: borderCol,
    borderWidth: 1,
  });
  coverPage.drawText(
    `DOCUMENT CHECKLIST (${receivedSet.size}/${CORE_DOCS.length} Verified | ${uploadedDocs.length} Cloud Uploads)`,
    {
      x: MARGIN + 12,
      y: cursorY - 16,
      size: 8.5,
      font: fontBold,
      color: teal,
    }
  );
  const colW = (A4_WIDTH - MARGIN * 2 - 24) / 2;
  CORE_DOCS.forEach((docName, idx) => {
    const col = idx < 4 ? 0 : 1;
    const row = idx < 4 ? idx : idx - 4;
    const ok = receivedSet.has(docName.toLowerCase());
    coverPage.drawText(ok ? `[YES] ${docName}` : `[  ] ${docName}`, {
      x: MARGIN + 12 + col * colW,
      y: cursorY - 34 - row * 14,
      size: 8.5,
      font: ok ? fontBold : fontRegular,
      color: ok ? greenCol : slateMuted,
    });
  });

  // Packet Index
  cursorY -= checkH + 20;
  coverPage.drawText('INCLUDED PACKET SECTIONS', {
    x: MARGIN,
    y: cursorY,
    size: 9,
    font: fontBold,
    color: navy,
  });
  cursorY -= 16;

  if (includedSections.length === 0) {
    coverPage.drawText('No agreements or cloud files attached yet.', {
      x: MARGIN,
      y: cursorY,
      size: 9,
      font: fontRegular,
      color: slateMuted,
    });
    cursorY -= 16;
  } else {
    let pageCounter = 2;
    for (const sec of includedSections) {
      if (cursorY < 130) break;
      const rangeStr =
        sec.pages === 1 ? `Page ${pageCounter}` : `Pages ${pageCounter}-${pageCounter + sec.pages - 1}`;
      coverPage.drawText(`- ${sec.title} (${rangeStr})`, {
        x: MARGIN + 6,
        y: cursorY,
        size: 8.8,
        font: fontRegular,
        color: slateDark,
      });
      pageCounter += sec.pages;
      cursorY -= 14;
    }
  }

  // Warnings Section (if any file failed to load)
  if (warnings.length > 0 && cursorY > 90) {
    cursorY -= 10;
    coverPage.drawText('SKIPPED FILE WARNINGS', {
      x: MARGIN,
      y: cursorY,
      size: 9,
      font: fontBold,
      color: warnCol,
    });
    cursorY -= 14;
    for (const warn of warnings) {
      if (cursorY < 56) break;
      coverPage.drawText(`! ${warn.slice(0, 95)}`, {
        x: MARGIN + 6,
        y: cursorY,
        size: 8.2,
        font: fontRegular,
        color: warnCol,
      });
      cursorY -= 13;
    }
  }

  // Footer
  const genTime = new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  coverPage.drawRectangle({
    x: 0,
    y: 0,
    width: A4_WIDTH,
    height: 30,
    color: navy,
  });
  coverPage.drawText(
    sanitizeWinAnsi(`Hariram Motors RTO Dossier | ${regUpper} | Generated: ${genTime} IST`),
    {
      x: MARGIN,
      y: 11,
      size: 8,
      font: fontRegular,
      color: rgb(0.85, 0.92, 0.96),
    }
  );

  const bytes = await mergedPdf.save();
  return {
    buffer: Buffer.from(bytes),
    totalPages,
    includedCount: includedSections.length,
    warnings,
  };
}
