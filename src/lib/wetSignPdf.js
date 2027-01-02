/**
 * Composites uploaded wet-signature images (or full signed paper photos) into
 * real, Google-Drive-safe A4 `%PDF-` agreement documents.
 *
 * Guarantees:
 * - ALWAYS outputs a valid `%PDF-` buffer (eliminates Drive Apps Script `200 bad_file` on .webp/.png).
 * - Preserves the exact Gujarati agreement, dealer seal, price table & footer names.
 * - For `SALE`, stamps the customer signature cleanly inside `વાહન લેનાર` (bottom-left box).
 * - For `PURCHASE`, stamps the seller signature cleanly inside `વાહન વેચનાર` (top-left box).
 * - For `BOOKING_TOKEN`, stamps the customer signature cleanly inside the customer signature box.
 */
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { getSignatureCoordinates } from './pdfAgreement.js';

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;

export function isPdfBuffer(buf) {
  if (!buf || buf.length < 16) return false;
  return Buffer.from(buf).subarray(0, 5).toString('ascii') === '%PDF-';
}

function formatIstShortDate(dateInput = new Date()) {
  try {
    const d = new Date(dateInput);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'Asia/Kolkata',
    }).format(d);
  } catch {
    return '';
  }
}

async function loadSharp() {
  const mod = await import('sharp');
  return mod.default || mod;
}

/**
 * Cleans an uploaded photo/scan of a handwritten signature:
 * - Auto-rotates using EXIF orientation (fixes sideways phone shots)
 * - Removes light/white paper background into crisp transparency (preserving blue/black ink!)
 * - Trims empty whitespace margins around the signature
 * - Falls back safely to the original clean PNG if the photo is dark or empty
 */
export async function cleanSignatureImage(rawBuffer) {
  const sharp = await loadSharp();
  const basePng = await sharp(rawBuffer)
    .rotate()
    .resize({ width: 1200, height: 600, fit: 'inside', withoutEnlargement: true })
    .ensureAlpha()
    .png()
    .toBuffer();

  try {
    const { data, info } = await sharp(basePng)
      .raw()
      .toBuffer({ resolveWithObject: true });

    const { width, height, channels } = info;
    if (!width || !height || channels !== 4) {
      return basePng;
    }

    const totalPx = width * height;
    let transparentCount = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < 200) transparentCount += 1;
    }

    // Already transparent PNG signature (e.g. digital stylus / background removed) -> just trim!
    if (transparentCount / totalPx > 0.1) {
      const trimmed = await sharp(basePng).trim({ threshold: 10 }).png().toBuffer().catch(() => basePng);
      return trimmed.length > 64 ? trimmed : basePng;
    }

    // Estimate paper background luminance from the 4 corners (5x5 patches)
    const lumSamples = [];
    const bgR = [];
    const bgG = [];
    const bgB = [];
    const patch = Math.min(5, width, height);
    const corners = [
      [0, 0],
      [Math.max(0, width - patch), 0],
      [0, Math.max(0, height - patch)],
      [Math.max(0, width - patch), Math.max(0, height - patch)],
    ];
    for (const [cx, cy] of corners) {
      for (let dy = 0; dy < patch; dy++) {
        for (let dx = 0; dx < patch; dx++) {
          const idx = ((cy + dy) * width + (cx + dx)) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];
          lumSamples.push(0.299 * r + 0.587 * g + 0.114 * b);
          bgR.push(r);
          bgG.push(g);
          bgB.push(b);
        }
      }
    }
    const median = (arr) => {
      const s = [...arr].sort((a, b) => a - b);
      return s[Math.floor(s.length / 2)] ?? 255;
    };
    const medLum = median(lumSamples);

    // Only knock out light paper backgrounds (do not destroy dark photos)
    if (medLum < 135) {
      return basePng;
    }

    const mr = median(bgR);
    const mg = median(bgG);
    const mb = median(bgB);

    const out = Buffer.from(data);
    let keptOpaque = 0;
    for (let i = 0; i < out.length; i += 4) {
      const r = out[i];
      const g = out[i + 1];
      const b = out[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const dist = Math.abs(r - mr) + Math.abs(g - mg) + Math.abs(b - mb);
      const relDark = medLum - lum;

      if (relDark < 22 && dist < 48) {
        // Pure paper background -> transparent
        out[i + 3] = 0;
      } else if (relDark < 52 && dist < 95) {
        // Anti-aliased soft edge around pen stroke
        const t = Math.max(0, Math.min(1, Math.max((relDark - 22) / 30, (dist - 48) / 47)));
        out[i + 3] = Math.round(t * 255);
        if (out[i + 3] > 60) keptOpaque += 1;
      } else {
        // Ink pixel -> slightly deepen for crisp printed look while keeping original ink hue (blue/black)
        out[i] = Math.max(0, Math.round(r * 0.78));
        out[i + 1] = Math.max(0, Math.round(g * 0.78));
        out[i + 2] = Math.max(0, Math.round(b * 0.85));
        out[i + 3] = 255;
        keptOpaque += 1;
      }
    }

    // Safety fallback: if photo turned out blank/almost empty, keep original photo intact
    if (keptOpaque / totalPx < 0.0015) {
      return basePng;
    }

    const cleanedPng = await sharp(out, {
      raw: { width, height, channels: 4 },
    })
      .trim({ threshold: 10 })
      .png()
      .toBuffer()
      .catch(() => null);

    return cleanedPng && cleanedPng.length > 64 ? cleanedPng : basePng;
  } catch {
    return basePng;
  }
}

/**
 * Stamps a cleaned customer signature image neatly inside the agreement's exact
 * customer/party signature box (`વાહન લેનાર` on SALE, `વાહન વેચનાર` on PURCHASE).
 */
export async function embedWetSignatureInPdf({
  basePdfBuffer,
  signatureBuffer,
  agreementType = 'SALE',
  signedAt = new Date(),
}) {
  if (!isPdfBuffer(basePdfBuffer)) {
    throw new Error('Base agreement PDF is missing or invalid.');
  }

  const pdfDoc = await PDFDocument.load(basePdfBuffer, { ignoreEncryption: true });
  const pages = pdfDoc.getPages();
  if (!pages.length) {
    throw new Error('Agreement PDF has zero pages.');
  }

  const coords = getSignatureCoordinates(agreementType);
  const partyBox = coords?.party || { page: 1, x: 109.5, y: 346.5, width: 118.5, height: 54 };
  const pageIdx = Math.max(0, Math.min(pages.length - 1, (partyBox.page || 1) - 1));
  const page = pages[pageIdx];

  const isCompact = partyBox.height < 60 || partyBox.width < 160;
  const isBookingToken = agreementType === 'BOOKING_TOKEN';

  // White out ONLY the inner Leegality placeholder stamp region —
  // strictly preserve the outer maroon/lavender box border, header label (on BOOKING_TOKEN),
  // and centered customer name footer at the bottom!
  const topClearPad = isBookingToken ? 16 : 2.5;
  const footerReserve = isBookingToken ? 18 : isCompact ? 11 : 14;
  const clearX = partyBox.x + 2.2;
  const clearY = partyBox.y + footerReserve;
  const clearW = Math.max(20, partyBox.width - 4.4);
  const clearH = Math.max(20, partyBox.height - footerReserve - topClearPad);

  page.drawRectangle({
    x: clearX,
    y: clearY,
    width: clearW,
    height: clearH,
    color: rgb(1, 1, 1),
  });

  // Clean & embed the customer signature image centered inside the cleared area
  const cleanedPng = await cleanSignatureImage(signatureBuffer);
  const embeddedImg = await pdfDoc.embedPng(cleanedPng);
  const imgDims = embeddedImg.scale(1);

  const dateStr = formatIstShortDate(signedAt);
  const tagReserve = dateStr ? (isCompact ? 7.5 : 9) : 0;
  const padX = isCompact ? 6 : 10;
  const padY = 2;
  const availW = Math.max(16, clearW - padX * 2);
  const availH = Math.max(14, clearH - tagReserve - padY * 2);

  const scale = Math.min(availW / imgDims.width, availH / imgDims.height);
  const drawW = imgDims.width * scale;
  const drawH = imgDims.height * scale;
  const drawX = clearX + (clearW - drawW) / 2;
  const drawY = clearY + tagReserve + padY + (availH - drawH) / 2;

  page.drawImage(embeddedImg, {
    x: drawX,
    y: drawY,
    width: drawW,
    height: drawH,
  });

  // Subtle verified wet-sign date stamp just above the footer name (zero overlap)
  if (dateStr) {
    const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const stampTxt = `Wet-Signed ${dateStr}`;
    const fontSize = isCompact ? 4.4 : 5.2;
    const textW = fontRegular.widthOfTextAtSize(stampTxt, fontSize);
    page.drawText(stampTxt, {
      x: clearX + (clearW - textW) / 2,
      y: clearY + 1.4,
      size: fontSize,
      font: fontRegular,
      color: rgb(0.06, 0.42, 0.29),
      opacity: 0.85,
    });
  }

  return Buffer.from(await pdfDoc.save());
}

/**
 * Wraps a full-page photo of an already signed paper agreement into a crisp A4 PDF.
 * Ensures Google Drive & WhatsApp always receive a valid `.pdf` (never `.webp`/`.png`).
 */
export async function wrapImageAsA4Pdf({ imageBuffer }) {
  const sharp = await loadSharp();
  const jpegBuf = await sharp(imageBuffer)
    .rotate()
    .resize({ width: 2000, height: 2800, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 86, mozjpeg: true })
    .toBuffer();

  const pdfDoc = await PDFDocument.create();
  const embedded = await pdfDoc.embedJpg(jpegBuf);
  const dims = embedded.scale(1);

  const isLandscape = dims.width > dims.height;
  const pageW = isLandscape ? A4_HEIGHT : A4_WIDTH;
  const pageH = isLandscape ? A4_WIDTH : A4_HEIGHT;
  const page = pdfDoc.addPage([pageW, pageH]);

  const margin = 16;
  const maxW = pageW - margin * 2;
  const maxH = pageH - margin * 2;
  const scale = Math.min(maxW / dims.width, maxH / dims.height);
  const drawW = dims.width * scale;
  const drawH = dims.height * scale;

  page.drawImage(embedded, {
    x: (pageW - drawW) / 2,
    y: (pageH - drawH) / 2,
    width: drawW,
    height: drawH,
  });

  return Buffer.from(await pdfDoc.save());
}

/**
 * Normalizes ANY wet-sign upload (PDF, WebP, PNG, JPEG) into a real `%PDF-` buffer.
 * - If already a PDF: returns it unchanged.
 * - If an image and mode === 'SIGNATURE_BOX' and basePdfBuffer is a valid PDF:
 *   stamps the signature cleanly into the exact customer signature box (`વાહન લેનાર`).
 * - Otherwise (mode === 'FULL_PAGE' or missing base PDF): wraps the photo as an A4 PDF.
 */
export async function normalizeUploadedAgreementToPdf({
  fileBuffer,
  basePdfBuffer = null,
  agreementType = 'SALE',
  signedAt = new Date(),
  mode = 'SIGNATURE_BOX',
}) {
  const buf = Buffer.from(fileBuffer || []);
  if (!buf.length) {
    throw new Error('Uploaded file is empty.');
  }

  if (isPdfBuffer(buf)) {
    return {
      pdfBuffer: buf,
      appliedMode: 'PDF',
      isImageSource: false,
    };
  }

  if (mode === 'SIGNATURE_BOX' && isPdfBuffer(basePdfBuffer)) {
    const composited = await embedWetSignatureInPdf({
      basePdfBuffer,
      signatureBuffer: buf,
      agreementType,
      signedAt,
    });
    return {
      pdfBuffer: composited,
      appliedMode: 'SIGNATURE_BOX',
      isImageSource: true,
    };
  }

  const wrapped = await wrapImageAsA4Pdf({ imageBuffer: buf });
  return {
    pdfBuffer: wrapped,
    appliedMode: 'FULL_PAGE',
    isImageSource: true,
  };
}
