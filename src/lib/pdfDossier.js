import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import fs from 'fs/promises';
import path from 'path';
import { getDocSortRank, normalizeDocLabel } from './carDocPdf.js';

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const MARGIN = 32;
const CONTENT_W = A4_WIDTH - MARGIN * 2;

// Memory safety caps for Render free/starter tiers
const MAX_DOSSIER_ATTACHMENTS = 20;
const MAX_SINGLE_FILE_BYTES = 12 * 1024 * 1024;
const MAX_TOTAL_BYTES = 45 * 1024 * 1024;

// Hariram Motors Luxury Brand Palette (matches without_background_logo.png & ERP tokens)
const OBSIDIAN = rgb(0.043, 0.059, 0.09);     // #0B0F17
const SLATE_HDR = rgb(0.082, 0.106, 0.165);   // #151B2A
const VIOLET = rgb(0.427, 0.31, 0.769);       // #6D4FC4
const VIOLET_LIGHT = rgb(0.655, 0.58, 0.922); // #A794EB
const VIOLET_SOFT = rgb(0.953, 0.941, 0.988); // #F3F0FC
const VIOLET_BDR = rgb(0.847, 0.804, 0.961);  // #D8CDF5
const HSRP_BLUE = rgb(0.114, 0.306, 0.847);   // #1D4ED8
const INK = rgb(0.059, 0.09, 0.165);          // #0F172A
const TEXT_SEC = rgb(0.278, 0.333, 0.412);    // #475569
const MUTED = rgb(0.392, 0.455, 0.545);       // #64748B
const BORDER = rgb(0.855, 0.878, 0.91);       // #DAE0E8
const BORDER_SUBTLE = rgb(0.902, 0.918, 0.941);
const BG_CARD = rgb(0.976, 0.98, 0.99);       // #F9FAFC
const WHITE = rgb(1, 1, 1);
const EMERALD = rgb(0.02, 0.588, 0.412);      // #059669
const EMERALD_SOFT = rgb(0.925, 0.992, 0.961);
const EMERALD_BDR = rgb(0.655, 0.953, 0.816);
const AMBER = rgb(0.851, 0.467, 0.024);       // #D97706
const AMBER_SOFT = rgb(1, 0.984, 0.922);
const AMBER_BDR = rgb(0.992, 0.902, 0.541);
const ROSE = rgb(0.882, 0.114, 0.282);        // #E11D48
const ROSE_SOFT = rgb(1, 0.945, 0.949);
const ROSE_BDR = rgb(0.996, 0.804, 0.827);

let cachedDossierLogo = null;
async function loadBrandLogoBytes() {
  if (cachedDossierLogo !== null) return cachedDossierLogo;
  for (const filename of ['without_background_logo.png', 'hariram-mark.png', 'icon-192.png']) {
    try {
      const logoPath = path.join(process.cwd(), 'public', filename);
      const bytes = await fs.readFile(logoPath);
      cachedDossierLogo = { bytes, name: filename };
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
    .replace(/•|·/g, '|')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateText(text, font, size, maxWidth) {
  const clean = sanitizeWinAnsi(text);
  if (!clean) return '';
  if (font.widthOfTextAtSize(clean, size) <= maxWidth) return clean;
  let cut = clean;
  while (cut.length > 3 && font.widthOfTextAtSize(`${cut}...`, size) > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}...`;
}

function formatDate(d) {
  if (!d) return 'Not Recorded';
  const parsed = new Date(d);
  if (Number.isNaN(parsed.getTime())) return 'Not Recorded';
  return parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatPhone(p) {
  const digits = String(p || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  return sanitizeWinAnsi(p);
}

function filterCleanChecklistDocs(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((d) => typeof d === 'string' && d.trim() !== '' && !d.trim().startsWith('__'))
    .map((d) => d.trim());
}

function extractLegacyPartyMeta(list) {
  const safe = Array.isArray(list) ? list : [];
  const read = (prefix) => {
    const hit = safe.find((d) => typeof d === 'string' && d.startsWith(prefix));
    return hit ? sanitizeWinAnsi(hit.slice(prefix.length)) : '';
  };
  return {
    sellerName: read('__SELLER_NAME__:'),
    sellerMobile: read('__SELLER_MOBILE__:'),
    aadhaarLast4: read('__AADHAAR_LAST4__:').replace(/\D/g, '').slice(-4),
    panLast4: read('__PAN_LAST4__:').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-4),
  };
}

function drawRoundedRect(page, { x, y, width, height, radius = 6, color = WHITE, borderColor = null, borderWidth = 0 }) {
  const r = Math.min(radius, width / 2, height / 2);
  // Crisp SVG rounded-rect path using pdf-lib drawSvgPath (origin shifted)
  const top = y + height;
  const pathD = [
    `M ${r} 0`,
    `L ${width - r} 0`,
    `Q ${width} 0 ${width} ${r}`,
    `L ${width} ${height - r}`,
    `Q ${width} ${height} ${width - r} ${height}`,
    `L ${r} ${height}`,
    `Q 0 ${height} 0 ${height - r}`,
    `L 0 ${r}`,
    `Q 0 0 ${r} 0`,
    'Z',
  ].join(' ');

  page.drawSvgPath(pathD, {
    x,
    y: top,
    color: color || undefined,
    borderColor: borderColor || undefined,
    borderWidth: borderColor ? borderWidth : 0,
  });
}

function drawPill(page, text, font, size, { x, y, bg, border = null, textColor, padX = 8, height = 16 }) {
  const label = sanitizeWinAnsi(text);
  const w = font.widthOfTextAtSize(label, size) + padX * 2;
  drawRoundedRect(page, {
    x,
    y,
    width: w,
    height,
    radius: height / 2,
    color: bg,
    borderColor: border,
    borderWidth: border ? 0.75 : 0,
  });
  page.drawText(label, {
    x: x + padX,
    y: y + (height - size) / 2 + 1,
    size,
    font,
    color: textColor,
  });
  return w;
}

function drawVectorCheckCircle(page, cx, cy, r, checked) {
  if (checked) {
    page.drawCircle({ x: cx, y: cy, size: r, color: EMERALD });
    // Crisp white checkmark vector
    page.drawLine({
      start: { x: cx - r * 0.42, y: cy - r * 0.02 },
      end: { x: cx - r * 0.1, y: cy - r * 0.36 },
      thickness: 1.5,
      color: WHITE,
    });
    page.drawLine({
      start: { x: cx - r * 0.1, y: cy - r * 0.36 },
      end: { x: cx + r * 0.45, y: cy + r * 0.34 },
      thickness: 1.5,
      color: WHITE,
    });
  } else {
    page.drawCircle({
      x: cx,
      y: cy,
      size: r,
      color: WHITE,
      borderColor: AMBER,
      borderWidth: 1.1,
    });
    page.drawCircle({ x: cx, y: cy, size: 1.6, color: AMBER });
  }
}

function drawHsrpPlate(page, regText, fontBold, { x, y, height = 22 }) {
  const clean = sanitizeWinAnsi(regText || 'UNREGISTERED').toUpperCase();
  const indW = 16;
  const textSize = 10.5;
  const textW = fontBold.widthOfTextAtSize(clean, textSize);
  const totalW = Math.max(108, indW + textW + 20);
  drawRoundedRect(page, {
    x,
    y,
    width: totalW,
    height,
    radius: 4,
    color: WHITE,
    borderColor: rgb(0.58, 0.64, 0.72),
    borderWidth: 1,
  });
  // Blue IND strip neatly inset inside border
  page.drawRectangle({
    x: x + 1,
    y: y + 1,
    width: indW,
    height: height - 2,
    color: HSRP_BLUE,
  });
  page.drawText('IN', {
    x: x + 4.8,
    y: y + (height - 6.5) / 2 + 0.6,
    size: 6.5,
    font: fontBold,
    color: WHITE,
  });
  page.drawText(clean, {
    x: x + indW + (totalW - indW - textW) / 2,
    y: y + (height - textSize) / 2 + 1.2,
    size: textSize,
    font: fontBold,
    color: INK,
  });
  return totalW;
}

function drawDashedLine(page, x1, x2, y, color = BORDER, dash = 4, gap = 3) {
  let cursor = x1;
  while (cursor < x2) {
    const end = Math.min(cursor + dash, x2);
    page.drawLine({ start: { x: cursor, y }, end: { x: end, y }, thickness: 0.7, color });
    cursor += dash + gap;
  }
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
  const converted = await sharpFn(buffer).rotate().jpeg({ quality: 88, mozjpeg: true }).toBuffer();
  return { format: 'jpg', buffer: converted };
}

function getAgreementRank(agr) {
  const t = String(agr?.agreementType || '').toUpperCase();
  if (t === 'SALE') return 1;
  if (t === 'PURCHASE') return 2;
  if (t === 'BOOKING_TOKEN') return 3;
  return 9;
}

function getAgreementLabel(type) {
  if (type === 'SALE') return 'Sale Agreement';
  if (type === 'PURCHASE') return 'Purchase Agreement';
  if (type === 'BOOKING_TOKEN') return 'Booking Token Receipt';
  return `${sanitizeWinAnsi(type || 'Agreement')}`;
}

function getStatusDisplay(status) {
  switch (status) {
    case 'COMPLETED':
      return { label: 'SIGNED (e-SIGN)', color: EMERALD, bg: EMERALD_SOFT, bdr: EMERALD_BDR };
    case 'OFFLINE_SIGNED':
      return { label: 'WET-SIGNED', color: EMERALD, bg: EMERALD_SOFT, bdr: EMERALD_BDR };
    case 'PENDING_SIGN':
      return { label: 'WAITING OTP', color: AMBER, bg: AMBER_SOFT, bdr: AMBER_BDR };
    case 'CUSTOMER_SIGNED':
      return { label: 'CUSTOMER SIGNED', color: VIOLET, bg: VIOLET_SOFT, bdr: VIOLET_BDR };
    case 'FAILED':
      return { label: 'RETRY REQUIRED', color: ROSE, bg: ROSE_SOFT, bdr: ROSE_BDR };
    case 'EXPIRED':
      return { label: 'EXPIRED', color: MUTED, bg: BG_CARD, bdr: BORDER };
    default:
      return { label: 'DRAFT', color: TEXT_SEC, bg: BG_CARD, bdr: BORDER };
  }
}

/**
 * Generates an agency-grade, print-ready Complete RTO & Vehicle Handover Dossier A4 PDF:
 *  Page 1: Luxury Hariram Motors Obsidian/Violet Cover Sheet + HSRP Plate + Seller/Buyer/Token
 *          Cards + Vector Document Verification Checklist + Table of Contents with exact page ranges
 *  Page 2+: ALL relevant agreements (Sale, Purchase, Booking Token) + sorted, paired & framed
 *           KYC/RC/Insurance/NOC files (including token uploads, deduplicated by fileKey)
 *  Footer: Running page numbers ("Page X of Y") across every dossier-generated page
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
  const fontMono = await mergedPdf.embedFont(StandardFonts.CourierBold);

  const logoAsset = await loadBrandLogoBytes();
  let embeddedLogo = null;
  if (logoAsset?.bytes) {
    try {
      embeddedLogo = await mergedPdf.embedPng(logoAsset.bytes);
    } catch {
      embeddedLogo = null;
    }
  }

  const includedSections = [];
  const warnings = [];
  const regUpper = sanitizeWinAnsi((vehicle.registration || 'UNREGISTERED').toUpperCase());
  const vehicleTitle = sanitizeWinAnsi(
    `${vehicle.make || ''} ${vehicle.model || ''}`.trim() || 'Vehicle'
  );
  const showroomPhones = [process.env.SHOWROOM_PHONE_1, process.env.SHOWROOM_PHONE_2]
    .map((p) => formatPhone(p))
    .filter(Boolean)
    .join('  |  ');

  // Track generated attachment pages so we can stamp accurate "Page X of Y" footers after Page 1 insert
  const styledAttachmentPages = [];

  // 1. Pick the best agreement per type (SALE, PURCHASE, BOOKING_TOKEN):
  //    Finalized signed PDF wins over unsigned draft of the same type.
  const safeAgreements = Array.isArray(agreements) ? agreements : [];
  const bestByType = new Map();
  for (const agr of safeAgreements) {
    const key = String(agr?.agreementType || 'OTHER').toUpperCase();
    const hasKey = Boolean(agr?.signedPdfKey || agr?.unsignedPdfKey);
    if (!hasKey) continue;
    const isFinal = ['COMPLETED', 'OFFLINE_SIGNED'].includes(agr.status) && Boolean(agr.signedPdfKey);
    const prev = bestByType.get(key);
    if (!prev) {
      bestByType.set(key, { agr, isFinal });
    } else if (isFinal && !prev.isFinal) {
      bestByType.set(key, { agr, isFinal });
    }
  }

  const agreementsToAttach = Array.from(bestByType.values())
    .map((x) => x.agr)
    .sort((a, b) => getAgreementRank(a) - getAgreementRank(b));

  for (const agr of agreementsToAttach) {
    const pdfKey = agr.signedPdfKey || agr.unsignedPdfKey;
    if (pdfKey && typeof fetchFileBuffer === 'function') {
      try {
        const { buffer } = await fetchFileBuffer(pdfKey);
        const srcDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
        const copiedPages = await mergedPdf.copyPages(srcDoc, srcDoc.getPageIndices());
        copiedPages.forEach((p) => mergedPdf.addPage(p));
        const statusMeta = getStatusDisplay(agr.status);
        includedSections.push({
          tag: 'AGREEMENT',
          title: `${getAgreementLabel(agr.agreementType)} (${statusMeta.label})`,
          pages: copiedPages.length,
        });
      } catch (err) {
        warnings.push(
          `Skipped ${getAgreementLabel(agr.agreementType)}: ${sanitizeWinAnsi(err?.message || 'File unavailable')}`
        );
      }
    }
  }

  // 2. Collect uploaded KYC/RC/Insurance/NOC files from BOTH vehicle AND tokens, deduplicated by fileKey
  const safeTokens = Array.isArray(vehicle.tokens) ? vehicle.tokens : [];
  const rawDocs = [
    ...(Array.isArray(vehicle.uploadedDocs) ? vehicle.uploadedDocs : []),
    ...safeTokens.flatMap((t) => (Array.isArray(t?.uploadedDocs) ? t.uploadedDocs : [])),
  ];
  const seenKeys = new Set();
  const dedupedDocs = [];
  for (const d of rawDocs) {
    if (!d || typeof d !== 'object') continue;
    const fk = String(d.fileKey || '').trim();
    if (fk && seenKeys.has(fk)) continue;
    if (fk) seenKeys.add(fk);
    dedupedDocs.push(d);
  }

  // Sort in exact Hariram Motors RTO sequence
  const uploadedDocs = [...dedupedDocs].sort(
    (a, b) => getDocSortRank(a?.docType || a?.fileName) - getDocSortRank(b?.docType || b?.fileName)
  );
  const uploadedLowerLabels = new Set(
    uploadedDocs.map((d) => normalizeDocLabel(d?.docType || d?.fileName).toLowerCase())
  );

  let cumulativeBytes = 0;
  const maxIdx = Math.min(uploadedDocs.length, MAX_DOSSIER_ATTACHMENTS);
  if (uploadedDocs.length > MAX_DOSSIER_ATTACHMENTS) {
    warnings.push(
      `Attachment limit reached (${MAX_DOSSIER_ATTACHMENTS}); ${uploadedDocs.length - MAX_DOSSIER_ATTACHMENTS} extra file(s) omitted.`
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

  const drawAttachmentChrome = (page, titleText, badgeText) => {
    // Slim luxury Obsidian top header bar + Royal Violet bottom accent
    page.drawRectangle({ x: 0, y: A4_HEIGHT - 54, width: A4_WIDTH, height: 54, color: OBSIDIAN });
    page.drawRectangle({ x: 0, y: A4_HEIGHT - 57, width: A4_WIDTH, height: 3, color: VIOLET });

    let titleX = MARGIN;
    if (embeddedLogo) {
      const lH = 22;
      const lW = lH * (embeddedLogo.width / embeddedLogo.height);
      page.drawImage(embeddedLogo, {
        x: MARGIN,
        y: A4_HEIGHT - 38,
        width: Math.min(82, lW),
        height: lH,
      });
      titleX = MARGIN + Math.min(82, lW) + 12;
      page.drawLine({
        start: { x: titleX - 6, y: A4_HEIGHT - 40 },
        end: { x: titleX - 6, y: A4_HEIGHT - 14 },
        thickness: 0.7,
        color: VIOLET_LIGHT,
      });
    }

    const plateW = drawPill(page, regUpper, fontMono, 8.2, {
      x: A4_WIDTH - MARGIN - (fontMono.widthOfTextAtSize(regUpper, 8.2) + 18),
      y: A4_HEIGHT - 36,
      bg: SLATE_HDR,
      border: VIOLET_LIGHT,
      textColor: WHITE,
      padX: 9,
      height: 18,
    });

    const maxTitleW = A4_WIDTH - MARGIN - plateW - 14 - titleX;
    page.drawText(truncateText(titleText, fontBold, 11, maxTitleW), {
      x: titleX,
      y: A4_HEIGHT - 27,
      size: 11,
      font: fontBold,
      color: WHITE,
    });
    page.drawText(truncateText(`${badgeText} | ${vehicleTitle}`, fontRegular, 7.6, maxTitleW), {
      x: titleX,
      y: A4_HEIGHT - 40,
      size: 7.6,
      font: fontRegular,
      color: VIOLET_LIGHT,
    });

    // Slim footer base (page X of Y stamped in final pass)
    page.drawRectangle({ x: 0, y: 0, width: A4_WIDTH, height: 28, color: OBSIDIAN });
    page.drawRectangle({ x: 0, y: 28, width: A4_WIDTH, height: 1.2, color: VIOLET });
    page.drawText(
      truncateText(`HARIRAM MOTORS  |  Confidential RTO Dossier  |  ${regUpper}`, fontRegular, 7.2, CONTENT_W - 90),
      { x: MARGIN, y: 11, size: 7.2, font: fontRegular, color: rgb(0.75, 0.79, 0.87) }
    );
  };

  for (let idx = 0; idx < maxIdx; idx++) {
    if (consumedIndices.has(idx)) continue;
    const doc = uploadedDocs[idx];
    const canonical = normalizeDocLabel(doc?.docType || doc?.fileName);
    const pairDef = PAIR_DEFS.find(([front]) => front === canonical);

    try {
      // Pair Front + Back images neatly on ONE luxury A4 page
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
            pairPage.drawRectangle({ x: 0, y: 0, width: A4_WIDTH, height: A4_HEIGHT, color: BG_CARD });
            drawAttachmentChrome(pairPage, pairTitle, 'VERIFIED SCAN PAIR');
            styledAttachmentPages.push(pairPage);

            const topY = A4_HEIGHT - 74;
            const botY = 44;
            const gap = 20;
            const boxH = (topY - botY - gap) / 2;

            const drawSlot = (img, slotY, caption, badge) => {
              drawRoundedRect(pairPage, {
                x: MARGIN,
                y: slotY,
                width: CONTENT_W,
                height: boxH,
                radius: 8,
                color: WHITE,
                borderColor: BORDER,
                borderWidth: 0.9,
              });
              // Slot label strip
              drawPill(pairPage, badge, fontBold, 7, {
                x: MARGIN + 12,
                y: slotY + boxH - 22,
                bg: VIOLET_SOFT,
                border: VIOLET_BDR,
                textColor: VIOLET,
                padX: 7,
                height: 14,
              });
              pairPage.drawText(sanitizeWinAnsi(caption), {
                x: MARGIN + 66,
                y: slotY + boxH - 18,
                size: 8.5,
                font: fontBold,
                color: TEXT_SEC,
              });
              const dims = img.scale(1);
              const padX = 16;
              const padTop = 30;
              const padBot = 14;
              const availW = CONTENT_W - padX * 2;
              const availH = boxH - padTop - padBot;
              const scale = Math.min(availW / dims.width, availH / dims.height);
              const drawW = dims.width * scale;
              const drawH = dims.height * scale;
              pairPage.drawImage(img, {
                x: MARGIN + (CONTENT_W - drawW) / 2,
                y: slotY + padBot + (availH - drawH) / 2,
                width: drawW,
                height: drawH,
              });
            };

            drawSlot(fImg, botY + boxH + gap, frontLoaded.docLabel.toUpperCase(), 'FRONT');
            drawDashedLine(pairPage, MARGIN + 8, A4_WIDTH - MARGIN - 8, botY + boxH + gap / 2, BORDER);
            drawSlot(bImg, botY, backLoaded.docLabel.toUpperCase(), 'BACK');

            includedSections.push({ tag: 'SCAN PAIR', title: pairTitle, pages: 1 });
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
          tag: 'PDF FILE',
          title: docLabel,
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
        imgPage.drawRectangle({ x: 0, y: 0, width: A4_WIDTH, height: A4_HEIGHT, color: BG_CARD });
        drawAttachmentChrome(imgPage, docLabel.toUpperCase(), 'DOCUMENT SCAN');
        styledAttachmentPages.push(imgPage);

        const frameY = 46;
        const frameH = A4_HEIGHT - 74 - frameY;
        drawRoundedRect(imgPage, {
          x: MARGIN,
          y: frameY,
          width: CONTENT_W,
          height: frameH,
          radius: 8,
          color: WHITE,
          borderColor: BORDER,
          borderWidth: 0.9,
        });

        const pad = 18;
        const maxW = CONTENT_W - pad * 2;
        const maxH = frameH - pad * 2;
        const dims = embeddedImg.scale(1);
        const scale = Math.min(maxW / dims.width, maxH / dims.height);
        const drawW = dims.width * scale;
        const drawH = dims.height * scale;

        imgPage.drawImage(embeddedImg, {
          x: MARGIN + (CONTENT_W - drawW) / 2,
          y: frameY + (frameH - drawH) / 2,
          width: drawW,
          height: drawH,
        });

        includedSections.push({
          tag: 'IMAGE SCAN',
          title: docLabel,
          pages: 1,
        });
      }
    } catch (err) {
      warnings.push(
        `Skipped "${sanitizeWinAnsi(doc?.docType || doc?.fileName || `Document ${idx + 1}`)}": ${sanitizeWinAnsi(err?.message || 'Unable to read or decode file')}`
      );
    }
  }

  // 3. Build Luxury Cover Sheet at Page 1 (index 0)
  const coverPage = mergedPdf.insertPage(0, [A4_WIDTH, A4_HEIGHT]);
  const totalPages = mergedPdf.getPageCount();
  coverPage.drawRectangle({ x: 0, y: 0, width: A4_WIDTH, height: A4_HEIGHT, color: BG_CARD });

  // Flagship Obsidian Header Hero Banner + Royal Violet Accent Bar
  const hdrH = 114;
  coverPage.drawRectangle({ x: 0, y: A4_HEIGHT - hdrH, width: A4_WIDTH, height: hdrH, color: OBSIDIAN });
  coverPage.drawRectangle({ x: 0, y: A4_HEIGHT - hdrH - 4, width: A4_WIDTH, height: 4, color: VIOLET });
  // Subtle decorative royal-violet sheen block on top right
  coverPage.drawCircle({
    x: A4_WIDTH - 40,
    y: A4_HEIGHT - 16,
    size: 110,
    color: VIOLET,
    opacity: 0.14,
  });

  if (embeddedLogo) {
    const lH = 38;
    const lW = lH * (embeddedLogo.width / embeddedLogo.height);
    coverPage.drawImage(embeddedLogo, {
      x: MARGIN,
      y: A4_HEIGHT - 54,
      width: Math.min(180, lW),
      height: lH,
    });
  } else {
    coverPage.drawText('HARIRAM MOTORS', {
      x: MARGIN,
      y: A4_HEIGHT - 44,
      size: 20,
      font: fontBold,
      color: WHITE,
    });
  }

  coverPage.drawText('COMPLETE RTO & VEHICLE HANDOVER DOSSIER', {
    x: MARGIN,
    y: A4_HEIGHT - 74,
    size: 9.5,
    font: fontBold,
    color: VIOLET_LIGHT,
  });
  const addrLine = showroomPhones
    ? `Simada Canal, BRTS Rd, Surat, Gujarat 395006  |  ${showroomPhones}`
    : 'Simada Canal, BRTS Rd, Surat, Gujarat 395006';
  coverPage.drawText(addrLine, {
    x: MARGIN,
    y: A4_HEIGHT - 92,
    size: 7.8,
    font: fontRegular,
    color: rgb(0.76, 0.8, 0.88),
  });

  // Right-aligned Dossier Page Pill & Date
  const pagesLabel = `${totalPages} ${totalPages === 1 ? 'PAGE' : 'PAGES'}`;
  const pagesPillW = fontBold.widthOfTextAtSize(pagesLabel, 8.2) + 20;
  drawPill(coverPage, pagesLabel, fontBold, 8.2, {
    x: A4_WIDTH - MARGIN - pagesPillW,
    y: A4_HEIGHT - 48,
    bg: VIOLET,
    textColor: WHITE,
    padX: 10,
    height: 20,
  });
  const refShort = `REF #${sanitizeWinAnsi(vehicle.id || '').slice(0, 8).toUpperCase() || 'HM'}`;
  const refW = fontMono.widthOfTextAtSize(refShort, 7.6);
  coverPage.drawText(refShort, {
    x: A4_WIDTH - MARGIN - refW,
    y: A4_HEIGHT - 66,
    size: 7.6,
    font: fontMono,
    color: rgb(0.78, 0.82, 0.9),
  });
  const dateTop = `Issued ${formatDate(new Date())}`;
  const dtW = fontRegular.widthOfTextAtSize(dateTop, 7.4);
  coverPage.drawText(dateTop, {
    x: A4_WIDTH - MARGIN - dtW,
    y: A4_HEIGHT - 80,
    size: 7.4,
    font: fontRegular,
    color: rgb(0.64, 0.69, 0.78),
  });

  let cursorY = A4_HEIGHT - hdrH - 22;

  // --- HERO VEHICLE IDENTITY CARD ---
  const heroH = 104;
  drawRoundedRect(coverPage, {
    x: MARGIN,
    y: cursorY - heroH,
    width: CONTENT_W,
    height: heroH,
    radius: 10,
    color: WHITE,
    borderColor: BORDER,
    borderWidth: 0.9,
  });
  // Left royal violet accent rail
  coverPage.drawRectangle({
    x: MARGIN,
    y: cursorY - heroH + 10,
    width: 4,
    height: heroH - 20,
    color: VIOLET,
  });

  coverPage.drawText('VEHICLE IDENTITY', {
    x: MARGIN + 16,
    y: cursorY - 19,
    size: 7.5,
    font: fontBold,
    color: VIOLET,
  });

  const displayTitle = `${vehicleTitle}${vehicle.year ? ` (${vehicle.year})` : ''}`;
  coverPage.drawText(truncateText(displayTitle, fontBold, 17, CONTENT_W - 140), {
    x: MARGIN + 16,
    y: cursorY - 39,
    size: 17,
    font: fontBold,
    color: INK,
  });

  // Status badge on top right of Hero Card
  const isSold = vehicle.status === 'SOLD';
  const statusPillText = isSold ? 'SOLD / TRANSFERRING' : vehicle.isLegacy ? 'LEGACY STOCK' : 'IN SHOWROOM STOCK';
  const sW = fontBold.widthOfTextAtSize(statusPillText, 7.2) + 18;
  drawPill(coverPage, statusPillText, fontBold, 7.2, {
    x: A4_WIDTH - MARGIN - 14 - sW,
    y: cursorY - 30,
    bg: isSold ? VIOLET_SOFT : vehicle.isLegacy ? AMBER_SOFT : EMERALD_SOFT,
    border: isSold ? VIOLET_BDR : vehicle.isLegacy ? AMBER_BDR : EMERALD_BDR,
    textColor: isSold ? VIOLET : vehicle.isLegacy ? AMBER : EMERALD,
    padX: 9,
    height: 17,
  });

  // Authentic vector HSRP plate
  drawHsrpPlate(coverPage, regUpper, fontMono, {
    x: MARGIN + 16,
    y: cursorY - 68,
    height: 21,
  });

  // 4-column slim specs row at bottom of hero card
  coverPage.drawLine({
    start: { x: MARGIN + 16, y: cursorY - 76 },
    end: { x: A4_WIDTH - MARGIN - 14, y: cursorY - 76 },
    thickness: 0.6,
    color: BORDER_SUBTLE,
  });
  const specCols = [
    { k: 'PURCHASE DATE', v: formatDate(vehicle.purchaseDate) },
    { k: 'SALE DATE', v: vehicle.saleDate ? formatDate(vehicle.saleDate) : 'In Stock' },
    { k: 'ACQUIRED FROM', v: sanitizeWinAnsi(vehicle.purchasePartyType || 'CUSTOMER') },
    { k: 'DOCUMENTS', v: `${uploadedDocs.length} Cloud File${uploadedDocs.length === 1 ? '' : 's'}` },
  ];
  const specColW = (CONTENT_W - 30) / 4;
  specCols.forEach((sc, i) => {
    const sx = MARGIN + 16 + i * specColW;
    const keyLabel = `${sc.k}:`;
    coverPage.drawText(keyLabel, { x: sx, y: cursorY - 90, size: 6.2, font: fontBold, color: MUTED });
    const kW = fontBold.widthOfTextAtSize(keyLabel, 6.2) + 4;
    coverPage.drawText(truncateText(sc.v, fontBold, 7.4, specColW - kW - 6), {
      x: sx + kW,
      y: cursorY - 90,
      size: 7.4,
      font: fontBold,
      color: INK,
    });
  });

  cursorY -= heroH + 14;

  // --- PARTY & AGREEMENT STATUS CARDS (Side-by-Side, zero internal profit/bank leaks) ---
  const legacyMeta = extractLegacyPartyMeta(vehicle.receivedDocs);
  const purchaseAgr = bestByType.get('PURCHASE')?.agr || null;
  const saleAgr = bestByType.get('SALE')?.agr || null;
  const activeToken = safeTokens.find((t) => t.status === 'ACTIVE' || t.status === 'APPLIED') || null;

  const partyCardH = 82;
  const halfW = (CONTENT_W - 12) / 2;

  const drawPartyCard = ({ x, badge, badgeBg, badgeColor, badgeBdr, name, mobile, partyType, metaLine, agr }) => {
    drawRoundedRect(coverPage, {
      x,
      y: cursorY - partyCardH,
      width: halfW,
      height: partyCardH,
      radius: 8,
      color: WHITE,
      borderColor: BORDER,
      borderWidth: 0.8,
    });
    drawPill(coverPage, badge, fontBold, 6.8, {
      x: x + 12,
      y: cursorY - 22,
      bg: badgeBg,
      border: badgeBdr,
      textColor: badgeColor,
      padX: 7,
      height: 13.5,
    });
    const agrStatus = agr ? getStatusDisplay(agr.status) : { label: 'NO PDF YET', color: MUTED, bg: BG_CARD, bdr: BORDER };
    const agW = fontBold.widthOfTextAtSize(agrStatus.label, 6.2) + 12;
    drawPill(coverPage, agrStatus.label, fontBold, 6.2, {
      x: x + halfW - 12 - agW,
      y: cursorY - 22,
      bg: agrStatus.bg,
      border: agrStatus.bdr,
      textColor: agrStatus.color,
      padX: 6,
      height: 13.5,
    });

    coverPage.drawText(truncateText(name || 'Not Recorded', fontBold, 11.5, halfW - 24), {
      x: x + 12,
      y: cursorY - 41,
      size: 11.5,
      font: fontBold,
      color: INK,
    });
    const phoneText = mobile ? formatPhone(mobile) : 'Mobile not recorded';
    coverPage.drawText(truncateText(`${phoneText}  |  ${partyType}`, fontRegular, 8, halfW - 24), {
      x: x + 12,
      y: cursorY - 56,
      size: 8,
      font: fontRegular,
      color: TEXT_SEC,
    });
    coverPage.drawText(truncateText(metaLine, fontRegular, 7.2, halfW - 24), {
      x: x + 12,
      y: cursorY - 70,
      size: 7.2,
      font: fontRegular,
      color: MUTED,
    });
  };

  drawPartyCard({
    x: MARGIN,
    badge: 'SELLER / SOURCE',
    badgeBg: VIOLET_SOFT,
    badgeColor: VIOLET,
    badgeBdr: VIOLET_BDR,
    name: vehicle.sellerName || legacyMeta.sellerName || 'Direct Source',
    mobile: vehicle.sellerMobile || legacyMeta.sellerMobile || '',
    partyType: sanitizeWinAnsi(vehicle.purchasePartyType || 'CUSTOMER'),
    metaLine: legacyMeta.aadhaarLast4
      ? `Purchased ${formatDate(vehicle.purchaseDate)}  |  Aadhaar XXXX-${legacyMeta.aadhaarLast4}`
      : `Purchased ${formatDate(vehicle.purchaseDate)}${vehicle.isLegacy ? ' (Legacy Record)' : ''}`,
    agr: purchaseAgr,
  });

  drawPartyCard({
    x: MARGIN + halfW + 12,
    badge: isSold ? 'BUYER / HANDOVER' : activeToken ? 'BOOKED BUYER' : 'BUYER (PENDING)',
    badgeBg: isSold ? EMERALD_SOFT : activeToken ? AMBER_SOFT : BG_CARD,
    badgeColor: isSold ? EMERALD : activeToken ? AMBER : MUTED,
    badgeBdr: isSold ? EMERALD_BDR : activeToken ? AMBER_BDR : BORDER,
    name: isSold
      ? vehicle.customerName || 'Sold Buyer'
      : activeToken
      ? activeToken.customerName || 'Booked Customer'
      : 'Available for Sale',
    mobile: isSold
      ? vehicle.customerMobile || ''
      : activeToken
      ? activeToken.customerMobile || ''
      : '',
    partyType: isSold
      ? sanitizeWinAnsi(vehicle.salePartyType || 'CUSTOMER')
      : activeToken
      ? sanitizeWinAnsi(activeToken.partyType || 'CUSTOMER')
      : 'SHOWROOM',
    metaLine: isSold
      ? `Sold ${formatDate(vehicle.saleDate)}  |  Original RC transfer required`
      : activeToken
      ? `Booking token active (${formatDate(activeToken.date)})`
      : 'No buyer assigned yet — ready for handover',
    agr: isSold ? saleAgr : bestByType.get('BOOKING_TOKEN')?.agr || null,
  });

  cursorY -= partyCardH + 14;

  // --- DOCUMENT VERIFICATION CHECKLIST (Legacy __ markers strictly excluded!) ---
  const cleanReceived = filterCleanChecklistDocs(vehicle.receivedDocs);
  const receivedLower = new Set(cleanReceived.map((d) => d.toLowerCase()));
  const checkResults = CORE_DOCS.map((docName) => {
    const low = docName.toLowerCase();
    const isChecked = receivedLower.has(low);
    const hasUpload =
      uploadedLowerLabels.has(low) ||
      (low === 'rc book' && (uploadedLowerLabels.has('rc front') || uploadedLowerLabels.has('rc back'))) ||
      (low === 'aadhar card' &&
        (uploadedLowerLabels.has('aadhaar card') ||
          uploadedLowerLabels.has('aadhaar card front') ||
          uploadedLowerLabels.has('aadhaar card back'))) ||
      (low === 'noc' && uploadedLowerLabels.has('bank noc'));
    return { docName, ok: isChecked || hasUpload, hasUpload };
  });
  const verifiedCount = checkResults.filter((r) => r.ok).length;
  const pctVerified = Math.round((verifiedCount / CORE_DOCS.length) * 100);

  const checkCardH = 118;
  drawRoundedRect(coverPage, {
    x: MARGIN,
    y: cursorY - checkCardH,
    width: CONTENT_W,
    height: checkCardH,
    radius: 8,
    color: WHITE,
    borderColor: BORDER,
    borderWidth: 0.8,
  });
  coverPage.drawText('DOCUMENT VERIFICATION CHECKLIST', {
    x: MARGIN + 14,
    y: cursorY - 19,
    size: 8.5,
    font: fontBold,
    color: INK,
  });
  const scoreBadge = `${verifiedCount}/${CORE_DOCS.length} VERIFIED (${pctVerified}%)`;
  const sbW = fontBold.widthOfTextAtSize(scoreBadge, 6.8) + 14;
  drawPill(coverPage, scoreBadge, fontBold, 6.8, {
    x: A4_WIDTH - MARGIN - 14 - sbW,
    y: cursorY - 23,
    bg: verifiedCount === CORE_DOCS.length ? EMERALD_SOFT : AMBER_SOFT,
    border: verifiedCount === CORE_DOCS.length ? EMERALD_BDR : AMBER_BDR,
    textColor: verifiedCount === CORE_DOCS.length ? EMERALD : AMBER,
    padX: 7,
    height: 14.5,
  });

  // Progress bar
  const barX = MARGIN + 14;
  const barY = cursorY - 33;
  const barW = CONTENT_W - 28;
  drawRoundedRect(coverPage, { x: barX, y: barY, width: barW, height: 4.5, radius: 2.25, color: BORDER_SUBTLE });
  if (pctVerified > 0) {
    drawRoundedRect(coverPage, {
      x: barX,
      y: barY,
      width: Math.max(8, (barW * pctVerified) / 100),
      height: 4.5,
      radius: 2.25,
      color: verifiedCount === CORE_DOCS.length ? EMERALD : VIOLET,
    });
  }

  // 2-column checklist grid with crisp vector check circles
  const itemColW = (CONTENT_W - 42) / 2;
  checkResults.forEach((item, idx) => {
    const col = idx < 4 ? 0 : 1;
    const row = idx < 4 ? idx : idx - 4;
    const ix = MARGIN + 14 + col * (itemColW + 14);
    const iy = cursorY - 52 - row * 19;

    drawRoundedRect(coverPage, {
      x: ix,
      y: iy - 4,
      width: itemColW,
      height: 15.5,
      radius: 4,
      color: item.ok ? EMERALD_SOFT : BG_CARD,
    });
    drawVectorCheckCircle(coverPage, ix + 9, iy + 3.8, 4.8, item.ok);
    coverPage.drawText(item.docName, {
      x: ix + 20,
      y: iy + 1,
      size: 8.2,
      font: item.ok ? fontBold : fontRegular,
      color: item.ok ? INK : MUTED,
    });
    const statusWord = item.hasUpload ? 'SCANNED' : item.ok ? 'RECEIVED' : 'PENDING';
    const swW = fontBold.widthOfTextAtSize(statusWord, 5.8);
    coverPage.drawText(statusWord, {
      x: ix + itemColW - 7 - swW,
      y: iy + 1.6,
      size: 5.8,
      font: fontBold,
      color: item.ok ? EMERALD : AMBER,
    });
  });

  cursorY -= checkCardH + 14;

  // --- TABLE OF CONTENTS / PACKET INDEX ---
  const rowH = 19;
  const maxRowsFit = Math.max(2, Math.floor((cursorY - 122 - (warnings.length > 0 ? 52 : 0)) / rowH));
  const shownSections = includedSections.slice(0, maxRowsFit);
  const tocH = 34 + Math.max(1, shownSections.length) * rowH + (includedSections.length > maxRowsFit ? 14 : 0);

  drawRoundedRect(coverPage, {
    x: MARGIN,
    y: cursorY - tocH,
    width: CONTENT_W,
    height: tocH,
    radius: 8,
    color: WHITE,
    borderColor: BORDER,
    borderWidth: 0.8,
  });
  coverPage.drawText('INCLUDED PACKET CONTENTS', {
    x: MARGIN + 14,
    y: cursorY - 18,
    size: 8.5,
    font: fontBold,
    color: INK,
  });
  coverPage.drawText('PAGE RANGE', {
    x: A4_WIDTH - MARGIN - 14 - fontBold.widthOfTextAtSize('PAGE RANGE', 6.8),
    y: cursorY - 17,
    size: 6.8,
    font: fontBold,
    color: MUTED,
  });
  coverPage.drawLine({
    start: { x: MARGIN + 14, y: cursorY - 25 },
    end: { x: A4_WIDTH - MARGIN - 14, y: cursorY - 25 },
    thickness: 0.6,
    color: BORDER,
  });

  if (shownSections.length === 0) {
    coverPage.drawText('No agreements or cloud document scans attached yet — upload docs in Vehicle Details to populate.', {
      x: MARGIN + 14,
      y: cursorY - 42,
      size: 8.2,
      font: fontRegular,
      color: MUTED,
    });
  } else {
    let pageCounter = 2;
    shownSections.forEach((sec, i) => {
      const ry = cursorY - 42 - i * rowH;
      if (i % 2 === 1) {
        coverPage.drawRectangle({
          x: MARGIN + 8,
          y: ry - 4.5,
          width: CONTENT_W - 16,
          height: rowH,
          color: BG_CARD,
        });
      }
      const tagColor = sec.tag === 'AGREEMENT' ? VIOLET : sec.tag === 'SCAN PAIR' ? EMERALD : TEXT_SEC;
      const tagBg = sec.tag === 'AGREEMENT' ? VIOLET_SOFT : sec.tag === 'SCAN PAIR' ? EMERALD_SOFT : rgb(0.94, 0.95, 0.97);
      const tW = drawPill(coverPage, sec.tag, fontBold, 5.6, {
        x: MARGIN + 14,
        y: ry - 1.5,
        bg: tagBg,
        textColor: tagColor,
        padX: 6,
        height: 12.5,
      });
      coverPage.drawText(truncateText(sec.title, fontBold, 8.2, CONTENT_W - tW - 110), {
        x: MARGIN + 14 + tW + 8,
        y: ry + 2,
        size: 8.2,
        font: fontBold,
        color: INK,
      });
      const rangeStr =
        sec.pages === 1 ? `Page ${pageCounter}` : `Pages ${pageCounter}-${pageCounter + sec.pages - 1}`;
      coverPage.drawText(rangeStr, {
        x: A4_WIDTH - MARGIN - 14 - fontBold.widthOfTextAtSize(rangeStr, 7.8),
        y: ry + 2,
        size: 7.8,
        font: fontBold,
        color: VIOLET,
      });
      pageCounter += sec.pages;
    });
    if (includedSections.length > maxRowsFit) {
      coverPage.drawText(`+ ${includedSections.length - maxRowsFit} additional section(s) included in following pages`, {
        x: MARGIN + 14,
        y: cursorY - tocH + 6,
        size: 7.2,
        font: fontRegular,
        color: MUTED,
      });
    }
  }

  cursorY -= tocH + 12;

  // --- OPTIONAL WARNINGS CALLOUT ---
  if (warnings.length > 0 && cursorY > 96) {
    const shownWarns = warnings.slice(0, 3);
    const wH = 24 + shownWarns.length * 12;
    drawRoundedRect(coverPage, {
      x: MARGIN,
      y: cursorY - wH,
      width: CONTENT_W,
      height: wH,
      radius: 6,
      color: ROSE_SOFT,
      borderColor: ROSE_BDR,
      borderWidth: 0.75,
    });
    coverPage.drawText(`SKIPPED FILE NOTES (${warnings.length})`, {
      x: MARGIN + 12,
      y: cursorY - 14,
      size: 7.2,
      font: fontBold,
      color: ROSE,
    });
    shownWarns.forEach((warn, i) => {
      coverPage.drawText(truncateText(warn, fontRegular, 7.1, CONTENT_W - 24), {
        x: MARGIN + 12,
        y: cursorY - 26 - i * 12,
        size: 7.1,
        font: fontRegular,
        color: ROSE,
      });
    });
  }

  // --- SIGN-OFF VERIFICATION STRIP ABOVE FOOTER ---
  const signBoxY = 42;
  drawRoundedRect(coverPage, {
    x: MARGIN,
    y: signBoxY,
    width: CONTENT_W,
    height: 44,
    radius: 7,
    color: WHITE,
    borderColor: BORDER,
    borderWidth: 0.75,
  });
  coverPage.drawText('DEAL DESK VERIFICATION & RTO HANDOVER NOTE', {
    x: MARGIN + 12,
    y: signBoxY + 30,
    size: 6.7,
    font: fontBold,
    color: VIOLET,
  });
  coverPage.drawText(
    'Compiles verified Hariram Motors agreements & scans for RTO filing.',
    {
      x: MARGIN + 12,
      y: signBoxY + 18,
      size: 6.8,
      font: fontRegular,
      color: MUTED,
    }
  );
  coverPage.drawText(
    'Always verify physical originals prior to submission at RTO.',
    {
      x: MARGIN + 12,
      y: signBoxY + 8,
      size: 6.5,
      font: fontRegular,
      color: MUTED,
    }
  );
  coverPage.drawLine({
    start: { x: A4_WIDTH - MARGIN - 134, y: signBoxY + 15 },
    end: { x: A4_WIDTH - MARGIN - 14, y: signBoxY + 15 },
    thickness: 0.6,
    color: BORDER,
  });
  const sigLabel = 'Authorized Signatory';
  const sigLblW = fontBold.widthOfTextAtSize(sigLabel, 6.3);
  coverPage.drawText(sigLabel, {
    x: A4_WIDTH - MARGIN - 74 - sigLblW / 2,
    y: signBoxY + 6.5,
    size: 6.3,
    font: fontBold,
    color: TEXT_SEC,
  });

  // --- COVER FOOTER ---
  const genTime = new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  coverPage.drawRectangle({ x: 0, y: 0, width: A4_WIDTH, height: 28, color: OBSIDIAN });
  coverPage.drawRectangle({ x: 0, y: 28, width: A4_WIDTH, height: 1.2, color: VIOLET });
  coverPage.drawText(
    sanitizeWinAnsi(`HARIRAM MOTORS  |  ${regUpper}  |  Generated ${genTime} IST`),
    { x: MARGIN, y: 11, size: 7.2, font: fontRegular, color: rgb(0.75, 0.79, 0.87) }
  );
  const p1Str = `Page 1 of ${totalPages}`;
  coverPage.drawText(p1Str, {
    x: A4_WIDTH - MARGIN - fontBold.widthOfTextAtSize(p1Str, 7.2),
    y: 11,
    size: 7.2,
    font: fontBold,
    color: VIOLET_LIGHT,
  });

  // Stamp exact "Page X of Y" on every dossier-generated attachment page
  const allPages = mergedPdf.getPages();
  for (const p of styledAttachmentPages) {
    const idx = allPages.indexOf(p);
    if (idx >= 0) {
      const lbl = `Page ${idx + 1} of ${totalPages}`;
      p.drawText(lbl, {
        x: A4_WIDTH - MARGIN - fontBold.widthOfTextAtSize(lbl, 7.2),
        y: 11,
        size: 7.2,
        font: fontBold,
        color: VIOLET_LIGHT,
      });
    }
  }

  const bytes = await mergedPdf.save();
  return {
    buffer: Buffer.from(bytes),
    totalPages,
    includedCount: includedSections.length,
    warnings,
  };
}
