import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import {
  SALE_PX_SLOTS,
  SALE_SIGNATURE_COORDINATES,
  pxBoxToPdfBox,
  getShowroomPhones,
  getWeekdayInfo,
} from './saleBillBookLayout.js';
import {
  PURCHASE_PX_SLOTS,
  PURCHASE_SIGNATURE_COORDINATES,
  PURCHASE_CHECKLIST_ITEMS,
} from './purchaseBillBookLayout.js';

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const MARGIN = 34;

/**
 * Official Hariram Motors Showroom Details (verified from physical bill book)
 */
const SHOWROOM = {
  name: 'HARIRAM MOTORS',
  tagline: 'SYMBOL OF TRUST',
  address: 'Simada Canal, BRTS Rd, Surat, Gujarat 395006',
  hours: '10:00 AM - 8:00 PM',
};

/**
 * Fixed PDF coordinates (bottom-left origin, PDF points) reserved for e-Sign APIs.
 * Page is 1-indexed for ASP/ESP providers like Leegality & Signzy.
 * NEVER alter these boxes without updating provider workflow drop coordinates.
 */
export const SIGNATURE_COORDINATES = {
  party: { page: 1, x: 42, y: 62, width: 230, height: 68 },
  dealer: { page: 1, x: 323, y: 62, width: 230, height: 68 },
};

/**
 * Returns exact e-Sign signature box coordinates per agreement type.
 * SALE:     stacked LEFT column — Dealer (Seller) TOP, Customer (Buyer) BOTTOM.
 * PURCHASE: stacked LEFT column — Customer (Seller / party) TOP, Dealer (Buyer) BOTTOM.
 * BOOKING_TOKEN: side-by-side bottom boxes.
 */
export function getSignatureCoordinates(agreementType = 'SALE') {
  if (agreementType === 'SALE') {
    return SALE_SIGNATURE_COORDINATES;
  }
  if (agreementType === 'PURCHASE') {
    return PURCHASE_SIGNATURE_COORDINATES;
  }
  return SIGNATURE_COORDINATES;
}

let cachedPurchaseBgBytes = null;
async function loadPurchaseBgBytes() {
  if (cachedPurchaseBgBytes !== null) return cachedPurchaseBgBytes;
  try {
    const bgPath = path.join(process.cwd(), 'public', 'templates', 'purchase-bg.png');
    cachedPurchaseBgBytes = await fs.readFile(bgPath);
    return cachedPurchaseBgBytes;
  } catch {
    cachedPurchaseBgBytes = false;
    return cachedPurchaseBgBytes;
  }
}

let cachedSaleBgBytes = null;
async function loadSaleBgBytes() {
  if (cachedSaleBgBytes !== null) return cachedSaleBgBytes;
  try {
    const bgPath = path.join(process.cwd(), 'public', 'templates', 'sale-bg.png');
    cachedSaleBgBytes = await fs.readFile(bgPath);
    return cachedSaleBgBytes;
  } catch {
    cachedSaleBgBytes = false;
    return cachedSaleBgBytes;
  }
}

/**
 * Draws a crisp vector Hariram Motors Authorised Seal/Stamp inside the dealer box.
 * Drawn BEFORE sending to Leegality so Adobe Reader's cryptographic /ByteRange stays valid.
 */
function drawDealerSealStamp(page, box, fontBold, fontRegular, stampColor = rgb(0.494, 0.122, 0.122), { topReserve = 0 } = {}) {
  const isCompact = box.height < 60 || box.width < 160;
  const smallSeal = isCompact || topReserve > 0;
  const footerReserve = isCompact ? 11 : topReserve > 0 ? 18 : 14;
  const usableH = Math.max(24, box.height - footerReserve - topReserve);
  const r = Math.min(smallSeal ? 16.5 : 22, usableH * 0.48);
  const cx = box.x + box.width / 2;
  const cy = box.y + footerReserve + usableH / 2 - (topReserve > 0 ? 0 : 1);

  page.drawCircle({
    x: cx,
    y: cy,
    size: r,
    borderColor: stampColor,
    borderWidth: smallSeal ? 1.15 : 1.35,
    borderOpacity: 0.78,
  });
  page.drawCircle({
    x: cx,
    y: cy,
    size: r - 2.6,
    borderColor: stampColor,
    borderWidth: 0.55,
    borderOpacity: 0.6,
  });

  const lineHalf = r * 0.72;
  page.drawLine({
    start: { x: cx - lineHalf, y: cy + (smallSeal ? 4.4 : 6.0) },
    end: { x: cx + lineHalf, y: cy + (smallSeal ? 4.4 : 6.0) },
    thickness: 0.45,
    color: stampColor,
    opacity: 0.55,
  });
  page.drawLine({
    start: { x: cx - lineHalf, y: cy - (smallSeal ? 4.4 : 6.0) },
    end: { x: cx + lineHalf, y: cy - (smallSeal ? 4.4 : 6.0) },
    thickness: 0.45,
    color: stampColor,
    opacity: 0.55,
  });

  const topTxt = 'HARIRAM';
  const topSize = smallSeal ? 4.2 : 5.2;
  page.drawText(topTxt, {
    x: cx - fontBold.widthOfTextAtSize(topTxt, topSize) / 2,
    y: cy + (smallSeal ? 6.6 : 8.7),
    size: topSize,
    font: fontBold,
    color: stampColor,
    opacity: 0.85,
  });

  const midTxt = 'AUTHORISED';
  const midSize = smallSeal ? 3.9 : 4.8;
  page.drawText(midTxt, {
    x: cx - fontBold.widthOfTextAtSize(midTxt, midSize) / 2,
    y: cy - (smallSeal ? 1.3 : 1.6),
    size: midSize,
    font: fontBold,
    color: stampColor,
    opacity: 0.88,
  });

  const botTxt = 'SURAT';
  const botSize = smallSeal ? 4.0 : 5.0;
  page.drawText(botTxt, {
    x: cx - fontRegular.widthOfTextAtSize(botTxt, botSize) / 2,
    y: cy - (smallSeal ? 9.8 : 12.6),
    size: botSize,
    font: fontRegular,
    color: stampColor,
    opacity: 0.82,
  });
}

function drawCustomerEsignGuide(page, box, fontRegular, inkColor = rgb(0.06, 0.42, 0.30), fontBold = null, { topReserve = 0 } = {}) {
  const bold = fontBold || fontRegular;
  const isCompact = box.height < 60 || box.width < 160;
  const footerReserve = isCompact ? 11 : topReserve > 0 ? 18 : 14;
  const usableH = Math.max(24, box.height - footerReserve - topReserve);

  // Executive double-bordered SQUARE Leegality e-Sign seal frame, perfectly centered
  // in exact visual symmetry with the dealer's circular maroon stamp.
  const stampW = isCompact ? Math.min(82, box.width - 18) : Math.min(108, box.width - 28);
  const stampH = Math.min(isCompact ? 34 : topReserve > 0 ? 31 : 40, usableH - 3);
  const sx = box.x + (box.width - stampW) / 2;
  const sy = box.y + footerReserve + (usableH - stampH) / 2 - (topReserve > 0 ? 0 : 1);
  const emerald = rgb(0.055, 0.415, 0.295);
  const mintFill = rgb(0.935, 0.985, 0.962);

  // Soft mint card + crisp outer & inner square border
  page.drawRectangle({
    x: sx,
    y: sy,
    width: stampW,
    height: stampH,
    color: mintFill,
    borderColor: emerald,
    borderWidth: isCompact ? 1.1 : 1.3,
    borderOpacity: 0.78,
  });
  page.drawRectangle({
    x: sx + 2.2,
    y: sy + 2.2,
    width: stampW - 4.4,
    height: stampH - 4.4,
    borderColor: emerald,
    borderWidth: 0.5,
    borderOpacity: 0.52,
  });

  // Top & bottom subtle divider rules framing the middle headline
  const divPad = 6;
  page.drawLine({
    start: { x: sx + divPad, y: sy + stampH * 0.67 },
    end: { x: sx + stampW - divPad, y: sy + stampH * 0.67 },
    thickness: 0.45,
    color: emerald,
    opacity: 0.45,
  });
  page.drawLine({
    start: { x: sx + divPad, y: sy + stampH * 0.33 },
    end: { x: sx + stampW - divPad, y: sy + stampH * 0.33 },
    thickness: 0.45,
    color: emerald,
    opacity: 0.45,
  });

  const cx = sx + stampW / 2;
  const topTxt = 'LEEGALITY';
  const topSize = isCompact ? 4.4 : 5.1;
  page.drawText(topTxt, {
    x: cx - bold.widthOfTextAtSize(topTxt, topSize) / 2,
    y: sy + stampH * 0.76,
    size: topSize,
    font: bold,
    color: emerald,
    opacity: 0.85,
  });

  const midTxt = 'e-SIGN AREA';
  const midSize = isCompact ? 5.6 : 6.6;
  page.drawText(midTxt, {
    x: cx - bold.widthOfTextAtSize(midTxt, midSize) / 2,
    y: sy + stampH * 0.425,
    size: midSize,
    font: bold,
    color: emerald,
    opacity: 0.94,
  });

  const botTxt = 'AADHAAR / OTP';
  const botSize = isCompact ? 4.0 : 4.7;
  page.drawText(botTxt, {
    x: cx - fontRegular.widthOfTextAtSize(botTxt, botSize) / 2,
    y: sy + stampH * 0.13,
    size: botSize,
    font: fontRegular,
    color: inkColor || emerald,
    opacity: 0.78,
  });

  // Subtle baseline above customer name footer
  page.drawLine({
    start: { x: box.x + (isCompact ? 5 : 8), y: box.y + footerReserve - 1.5 },
    end: { x: box.x + box.width - (isCompact ? 5 : 8), y: box.y + footerReserve - 1.5 },
    thickness: 0.4,
    color: emerald,
    opacity: 0.25,
  });
}

function formatInrPlain(amount) {
  const num = Number(amount || 0);
  if (!Number.isFinite(num)) return '0/-';
  const rounded = Math.round(num * 100) / 100;
  const hasPaise = Math.abs(rounded - Math.round(rounded)) >= 0.001;
  return `${rounded.toLocaleString('en-IN', {
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: hasPaise ? 2 : 0,
  })}/-`;
}

function formatNumericDate(d) {
  const parsed = d ? new Date(d) : new Date();
  const safe = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  return safe.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

function drawFittedText(page, text, slotPx, font, size, color, { align = 'left', yOffsetPt = 4, maxWidthShrink = true } = {}) {
  const clean = sanitizeWinAnsi(text);
  if (!clean) return;
  const box = pxBoxToPdfBox(slotPx);
  let fontSize = size;
  let w = font.widthOfTextAtSize(clean, fontSize);
  if (maxWidthShrink && w > box.width - 4) {
    fontSize = Math.max(5.5, (fontSize * (box.width - 4)) / w);
    w = font.widthOfTextAtSize(clean, fontSize);
  }
  let x = box.x + 2;
  if (align === 'right') x = box.x + box.width - w - 3;
  if (align === 'center') x = box.x + (box.width - w) / 2;
  page.drawText(clean, {
    x,
    y: box.y + yOffsetPt,
    size: fontSize,
    font,
    color,
  });
}

async function renderGujaratiSaleBillBookPdf({
  agreementId,
  partyType,
  dealDate,
  place,
  partyName,
  partyMobile,
  partyAddress,
  buyerCity,
  sellerName,
  sellerMobile,
  handoverTime,
  deliveryDate,
  deliveryTime,
  commissionAmount,
  balanceDueDays,
  vehicle,
  rcDetails,
  financials,
  paymentHistory,
  checklistDocs,
}) {
  const bgBytes = await loadSaleBgBytes();
  if (!bgBytes) return null;

  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
  const bgImg = await pdfDoc.embedPng(bgBytes);
  page.drawImage(bgImg, { x: 0, y: 0, width: A4_WIDTH, height: A4_HEIGHT });

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const ink = rgb(0.08, 0.1, 0.16);
  const maroon = rgb(0.545, 0.149, 0.149);
  const muted = rgb(0.32, 0.36, 0.44);
  const white = rgb(1, 1, 1);

  const S = SALE_PX_SLOTS;
  const phones = getShowroomPhones();

  // Header Phones (env-configurable without re-rendering PNG)
  drawFittedText(page, phones.phone1, S.phone1, fontBold, 9.2, white, { align: 'center', yOffsetPt: 6.5 });
  drawFittedText(page, phones.phone2, S.phone2, fontBold, 9.2, white, { align: 'center', yOffsetPt: 6.5 });

  // Deal Metadata
  const dateDisplay = formatNumericDate(dealDate);
  const { weekday: dealDayEn, timeStr: dealTimeStr } = formatDayAndTime(dealDate, handoverTime);
  const resolvedSeller = sanitizeWinAnsi(sellerName || 'Hariram Motors') || 'Hariram Motors';
  // Single manually-typed address printed on the `રહેવાસી` line (no duplicate under customer name)
  const resolvedBuyerAddress = sanitizeWinAnsi(partyAddress || buyerCity || place || '').trim() || '-';
  const rc = rcDetails && typeof rcDetails === 'object' ? rcDetails : {};
  const makeModel = sanitizeWinAnsi(`${vehicle?.make || ''} ${vehicle?.model || ''}`.trim());
  const regNo = sanitizeWinAnsi(vehicle?.registration || 'UNREGISTERED').toUpperCase();
  const modelYear = vehicle?.year ? String(vehicle.year) : '';
  const chassisVal = sanitizeWinAnsi(rc.chassisNumber || 'As per RC Book').trim() || 'As per RC Book';
  const engineVal = sanitizeWinAnsi(rc.engineNumber || 'As per RC Book').trim() || 'As per RC Book';
  const colorVal = sanitizeWinAnsi(rc.color || '-').trim() || '-';

  // Row 1: Buyer Mobile (seller mobile removed from SALE Bill-Book layout)
  drawFittedText(page, partyMobile || '-', S.buyerMobile, fontBold, 9.5, ink, { yOffsetPt: 3.5 });

  // Row 2: Names — NO duplicate address below buyer name, so long customer names get full 2-line room!
  const buyerNameBox = pxBoxToPdfBox(S.buyerName);
  const buyerSpaceBox = pxBoxToPdfBox(S.buyerAddress);
  const cleanBuyerName = sanitizeWinAnsi(partyName || '-').trim() || '-';
  const buyerNameSingleW = fontBold.widthOfTextAtSize(cleanBuyerName, 9.5);
  if (buyerNameSingleW <= buyerNameBox.width - 6) {
    drawFittedText(page, cleanBuyerName, S.buyerName, fontBold, 9.5, ink, { yOffsetPt: 3.5 });
  } else {
    // Wrap gracefully onto 2 clean lines using the extra vertical space below `buyerName`
    const nameLines = wrapText(cleanBuyerName, fontBold, 9.0, buyerNameBox.width - 4).slice(0, 2);
    page.drawText(nameLines[0] || cleanBuyerName, {
      x: buyerNameBox.x + 2,
      y: buyerNameBox.y + 3.5,
      size: 9.0,
      font: fontBold,
      color: ink,
    });
    if (nameLines[1]) {
      page.drawText(nameLines[1], {
        x: buyerSpaceBox.x + 2,
        y: buyerSpaceBox.y + 3.5,
        size: 9.0,
        font: fontBold,
        color: ink,
      });
    }
  }
  drawFittedText(page, resolvedSeller, S.sellerName, fontBold, 9.2, ink, { yOffsetPt: 3.5 });

  // Row 3: 3 Framed Pills (Reg No, Model Year, Date)
  drawFittedText(page, regNo, S.regNo, fontBold, 10, ink, { align: 'center', yOffsetPt: 5 });
  drawFittedText(page, modelYear || '-', S.modelYear, fontBold, 10, ink, { align: 'center', yOffsetPt: 5 });
  drawFittedText(page, dateDisplay, S.dealDate, fontBold, 9.8, ink, { align: 'center', yOffsetPt: 5 });

  // Sale Declaration Slots
  drawFittedText(page, makeModel || '-', S.make, fontBold, 9, ink, { yOffsetPt: 3 });
  drawFittedText(page, chassisVal, S.chassisNo, fontBold, 8.8, ink, { yOffsetPt: 3 });
  drawFittedText(page, colorVal, S.color, fontBold, 9, ink, { yOffsetPt: 3 });
  drawFittedText(page, engineVal, S.engineNo, fontBold, 8.8, ink, { yOffsetPt: 3 });
  drawFittedText(page, partyName || '-', S.declBuyerName, fontBold, 9.2, ink, { yOffsetPt: 3 });
  drawFittedText(page, resolvedBuyerAddress, S.declBuyerCity, fontRegular, 8.8, ink, { yOffsetPt: 3 });
  drawFittedText(page, dateDisplay, S.declDate, fontBold, 8.8, ink, { align: 'center', yOffsetPt: 3 });
  drawFittedText(page, dealDayEn, S.declDay, fontBold, 8.6, ink, { align: 'center', yOffsetPt: 3 });
  drawFittedText(page, dealTimeStr, S.declTime, fontBold, 8.6, ink, { align: 'center', yOffsetPt: 3 });

  // Dealer box (TOP on SALE): centered circular Authorised Seal; Customer box (BOTTOM): centered square Leegality e-Sign seal
  const sellerPdfBox = pxBoxToPdfBox(S.sellerSignBox);
  const buyerPdfBox = pxBoxToPdfBox(S.buyerSignBox);
  drawDealerSealStamp(page, sellerPdfBox, fontBold, fontRegular, maroon);
  drawCustomerEsignGuide(page, buyerPdfBox, fontRegular, rgb(0.055, 0.415, 0.295), fontBold);
  const sellerFooterTxt = wrapText(resolvedSeller, fontBold, 6.2, sellerPdfBox.width - 10)[0] || '';
  page.drawText(sellerFooterTxt, {
    x: sellerPdfBox.x + (sellerPdfBox.width - fontBold.widthOfTextAtSize(sellerFooterTxt, 6.2)) / 2,
    y: sellerPdfBox.y + 3.2,
    size: 6.2,
    font: fontBold,
    color: muted,
  });
  const buyerFooterTxt = wrapText(partyName || 'Buyer', fontBold, 6.2, buyerPdfBox.width - 10)[0] || '';
  page.drawText(buyerFooterTxt, {
    x: buyerPdfBox.x + (buyerPdfBox.width - fontBold.widthOfTextAtSize(buyerFooterTxt, 6.2)) / 2,
    y: buyerPdfBox.y + 3.2,
    size: 6.2,
    font: fontBold,
    color: muted,
  });

  // CENTER: 5-Row Price Table (display-only commissionAmount; zero ledger mutation)
  const salePriceNum = Math.max(0, Number(financials?.totalAmount || 0));
  const commNum = Math.max(0, Number(commissionAmount || 0) || 0);
  const totalDealNum = salePriceNum + commNum;
  const advanceNum = Math.max(0, Number(financials?.paidAmount || 0));
  const balanceNum = Math.max(0, totalDealNum - advanceNum);

  drawFittedText(page, formatInrPlain(salePriceNum), S.tblSalePrice, fontBold, 9.5, ink, { align: 'right', yOffsetPt: 6.5 });
  drawFittedText(page, formatInrPlain(commNum), S.tblCommission, fontBold, 9.5, ink, { align: 'right', yOffsetPt: 6.5 });
  drawFittedText(page, formatInrPlain(totalDealNum), S.tblTotal, fontBold, 9.8, maroon, { align: 'right', yOffsetPt: 6.5 });
  drawFittedText(page, formatInrPlain(advanceNum), S.tblAdvance, fontBold, 9.5, rgb(0.04, 0.45, 0.22), { align: 'right', yOffsetPt: 6.5 });
  drawFittedText(page, formatInrPlain(balanceNum), S.tblBalance, fontBold, 9.8, maroon, { align: 'right', yOffsetPt: 6.5 });

  // RIGHT: Auto-generated Payment & Installment History (`સોદો કરનારનો હિસાબ`)
  const ledgerBox = pxBoxToPdfBox(S.paymentLedgerBox);
  const rows = Array.isArray(paymentHistory) ? paymentHistory : [];
  if (rows.length > 0) {
    let ry = ledgerBox.y + ledgerBox.height - 10;
    const colDate = ledgerBox.x + 3;
    const colMode = ledgerBox.x + 41;
    const colPaidRight = ledgerBox.x + 114;
    const colBalRight = ledgerBox.x + ledgerBox.width - 4;

    page.drawText('Date', { x: colDate, y: ry, size: 6.1, font: fontBold, color: muted });
    page.drawText('Mode', { x: colMode, y: ry, size: 6.1, font: fontBold, color: muted });
    const paidHdr = 'Paid';
    page.drawText(paidHdr, { x: colPaidRight - fontBold.widthOfTextAtSize(paidHdr, 6.1), y: ry, size: 6.1, font: fontBold, color: muted });
    const balHdr = 'Bal.';
    page.drawText(balHdr, { x: colBalRight - fontBold.widthOfTextAtSize(balHdr, 6.1), y: ry, size: 6.1, font: fontBold, color: muted });
    ry -= 3;
    page.drawLine({
      start: { x: ledgerBox.x + 2, y: ry },
      end: { x: ledgerBox.x + ledgerBox.width - 2, y: ry },
      thickness: 0.5,
      color: rgb(0.75, 0.65, 0.65),
    });
    ry -= 9;

    let runningBal = totalDealNum;
    for (const p of rows.slice(0, 6)) {
      const pAmt = Math.max(0, Number(p.amount || 0));
      runningBal = Math.max(0, runningBal - pAmt);
      const fullDate = formatNumericDate(p.date);
      const pDate = /^\d{2}\/\d{2}\/\d{4}$/.test(fullDate)
        ? `${fullDate.slice(0, 6)}${fullDate.slice(8, 10)}`
        : fullDate.slice(0, 8);
      const pMode = sanitizeWinAnsi(p.mode || 'CASH').toUpperCase().slice(0, 6);
      const pAmtText = (() => {
        const r = Math.round(pAmt * 100) / 100;
        const p = Math.abs(r - Math.round(r)) >= 0.001;
        return r.toLocaleString('en-IN', { minimumFractionDigits: p ? 2 : 0, maximumFractionDigits: p ? 2 : 0 });
      })();
      const rBalText = (() => {
        const r = Math.round(runningBal * 100) / 100;
        const p = Math.abs(r - Math.round(r)) >= 0.001;
        return r.toLocaleString('en-IN', { minimumFractionDigits: p ? 2 : 0, maximumFractionDigits: p ? 2 : 0 });
      })();
      page.drawText(pDate, { x: colDate, y: ry, size: 6.0, font: fontRegular, color: ink });
      page.drawText(pMode, { x: colMode, y: ry, size: 5.9, font: fontBold, color: muted });
      page.drawText(pAmtText, {
        x: colPaidRight - fontBold.widthOfTextAtSize(pAmtText, 6.0),
        y: ry,
        size: 6.0,
        font: fontBold,
        color: rgb(0.04, 0.45, 0.22),
      });
      page.drawText(rBalText, {
        x: colBalRight - fontRegular.widthOfTextAtSize(rBalText, 6.0),
        y: ry,
        size: 6.0,
        font: fontRegular,
        color: ink,
      });
      ry -= 12.5;
      if (ry < ledgerBox.y + 8) break;
    }
  } else {
    page.drawText('Total Payable:', { x: ledgerBox.x + 6, y: ledgerBox.y + ledgerBox.height - 14, size: 7, font: fontRegular, color: muted });
    page.drawText(formatInrPlain(totalDealNum), { x: ledgerBox.x + 6, y: ledgerBox.y + ledgerBox.height - 25, size: 8, font: fontBold, color: ink });
    page.drawText('Advance Paid:', { x: ledgerBox.x + 6, y: ledgerBox.y + ledgerBox.height - 40, size: 7, font: fontRegular, color: muted });
    page.drawText(formatInrPlain(advanceNum), { x: ledgerBox.x + 6, y: ledgerBox.y + ledgerBox.height - 51, size: 8, font: fontBold, color: rgb(0.04, 0.45, 0.22) });
    page.drawText('Balance Remaining:', { x: ledgerBox.x + 6, y: ledgerBox.y + ledgerBox.height - 66, size: 7, font: fontRegular, color: muted });
    page.drawText(formatInrPlain(balanceNum), { x: ledgerBox.x + 6, y: ledgerBox.y + ledgerBox.height - 78, size: 8.5, font: fontBold, color: maroon });
  }

  // Delivery Note (`ડિલીવરી નોટ`)
  const resolvedDelivDate = deliveryDate || dealDate;
  const { timeStr: delivTimeStr } = formatDayAndTime(resolvedDelivDate, deliveryTime || handoverTime);
  drawFittedText(page, resolvedSeller, S.delivPartyName, fontBold, 9, ink, { yOffsetPt: 3 });
  drawFittedText(page, formatNumericDate(resolvedDelivDate), S.delivDate, fontBold, 8.8, ink, { align: 'center', yOffsetPt: 3 });
  drawFittedText(page, delivTimeStr, S.delivTime, fontBold, 8.6, ink, { align: 'center', yOffsetPt: 3 });

  const dueDaysNum = parseInt(String(balanceDueDays || '').replace(/[^\d]/g, ''), 10);
  if (dueDaysNum > 0) {
    const baseD = resolvedDelivDate ? new Date(resolvedDelivDate) : new Date();
    const dueObj = Number.isNaN(baseD.getTime()) ? new Date() : new Date(baseD.getTime());
    dueObj.setDate(dueObj.getDate() + dueDaysNum);
    const { en: dueDayEn } = getWeekdayInfo(dueObj);
    drawFittedText(page, String(dueDaysNum), S.delivDueDays, fontBold, 9.2, maroon, { align: 'center', yOffsetPt: 3 });
    drawFittedText(page, formatNumericDate(dueObj), S.delivDueDate, fontBold, 8.8, maroon, { align: 'center', yOffsetPt: 3 });
    drawFittedText(page, dueDayEn, S.delivDueDay, fontBold, 8.6, maroon, { align: 'center', yOffsetPt: 3 });
  }

  // Tamper-Evident Audit Footer Strip (ASCII/WinAnsi safe)
  const shortRef = sanitizeWinAnsi(agreementId || 'DRAFT').slice(0, 12);
  const hashPayload = JSON.stringify({
    id: String(agreementId || 'DRAFT'),
    type: 'SALE',
    partyType,
    partyName: sanitizeWinAnsi(partyName || ''),
    reg: regNo,
    total: totalDealNum,
    paid: advanceNum,
    pending: balanceNum,
    docs: [...(Array.isArray(checklistDocs) ? checklistDocs : [])].sort(),
  });
  const shortHash = crypto.createHash('sha256').update(hashPayload).digest('hex').slice(0, 12).toUpperCase();
  const auditBox = pxBoxToPdfBox(S.auditStrip);
  page.drawText(
    sanitizeWinAnsi(`Ref: ${shortRef} | SALE (GU Bill Book) | SHA256: ${shortHash} | System-Verified`),
    {
      x: auditBox.x,
      y: auditBox.y + 4,
      size: 6.1,
      font: fontRegular,
      color: muted,
    }
  );

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}

function isChecklistItemChecked(item, checklistDocs) {
  const normalized = (Array.isArray(checklistDocs) ? checklistDocs : []).map((d) =>
    String(d || '').toLowerCase().trim()
  );
  if (normalized.length === 0) return false;
  return item.aliases.some((alias) => normalized.some((doc) => doc === alias || doc.includes(alias)));
}

async function renderGujaratiPurchaseBillBookPdf({
  agreementId,
  partyType,
  dealDate,
  place,
  partyName,
  partyMobile,
  partyAddress,
  buyerCity,
  sellerName,
  sellerMobile,
  handoverTime,
  deliveryDate,
  deliveryTime,
  deductionAmount = 0,
  balanceDueDays = '',
  docsNote = '',
  vehicle,
  rcDetails,
  financials,
  paymentHistory,
  checklistDocs,
}) {
  const bgBytes = await loadPurchaseBgBytes();
  if (!bgBytes) return null;

  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
  const bgImg = await pdfDoc.embedPng(bgBytes);
  page.drawImage(bgImg, { x: 0, y: 0, width: A4_WIDTH, height: A4_HEIGHT });

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const ink = rgb(0.08, 0.1, 0.16);
  const maroon = rgb(0.545, 0.149, 0.149);
  const muted = rgb(0.32, 0.36, 0.44);
  const green = rgb(0.04, 0.48, 0.24);
  const white = rgb(1, 1, 1);

  const P = PURCHASE_PX_SLOTS;
  const phones = getShowroomPhones();

  // Header Phones (env-configurable, matched to SALE)
  drawFittedText(page, phones.phone1, P.phone1, fontBold, 9.2, white, { align: 'center', yOffsetPt: 6.5 });
  drawFittedText(page, phones.phone2, P.phone2, fontBold, 9.2, white, { align: 'center', yOffsetPt: 6.5 });

  // Deal Metadata
  const dateDisplay = formatNumericDate(dealDate);
  const { weekday: dealDayEn, timeStr: dealTimeStr } = formatDayAndTime(dealDate, handoverTime);
  const resolvedSeller = sanitizeWinAnsi(partyName || sellerName || 'Seller') || 'Seller';
  const resolvedSellerMobile = sanitizeWinAnsi(partyMobile || sellerMobile || '');
  const resolvedBuyer = 'Hariram Motors, Surat';
  const resolvedBuyerMobile = sanitizeWinAnsi(phones.phone1);
  const resolvedCity = sanitizeWinAnsi(buyerCity || place || 'Surat, Gujarat');

  const rc = rcDetails && typeof rcDetails === 'object' ? rcDetails : {};
  const makeModel = sanitizeWinAnsi(`${vehicle?.make || ''} ${vehicle?.model || ''}`.trim());
  const regNo = sanitizeWinAnsi(vehicle?.registration || 'UNREGISTERED').toUpperCase();
  const modelYear = vehicle?.year ? String(vehicle.year) : '';
  const chassisVal = sanitizeWinAnsi(rc.chassisNumber || 'As per RC Book').trim() || 'As per RC Book';
  const engineVal = sanitizeWinAnsi(rc.engineNumber || 'As per RC Book').trim() || 'As per RC Book';
  const colorVal = sanitizeWinAnsi(rc.color || '-').trim() || '-';

  // Row 1: Mobiles
  drawFittedText(page, resolvedSellerMobile || '-', P.sellerMobile, fontBold, 9.5, ink, { yOffsetPt: 3.5 });
  drawFittedText(page, resolvedBuyerMobile, P.buyerMobile, fontBold, 9.2, ink, { yOffsetPt: 3.5 });

  // Row 2: Names & Multi-line Address
  drawFittedText(page, resolvedSeller, P.sellerName, fontBold, 9.5, ink, { yOffsetPt: 3.5 });
  drawFittedText(page, resolvedBuyer, P.buyerName, fontBold, 9.2, ink, { yOffsetPt: 3.5 });

  const addrBox = pxBoxToPdfBox(P.sellerAddress);
  const addrLines = wrapText(partyAddress || resolvedCity || '-', fontRegular, 8.2, addrBox.width - 4).slice(0, 2);
  addrLines.forEach((line, idx) => {
    page.drawText(line, {
      x: addrBox.x + 2,
      y: addrBox.y + addrBox.height - 13 - idx * 17,
      size: 8.2,
      font: fontRegular,
      color: ink,
    });
  });

  // Row 3: 3 Framed Metadata Pills
  drawFittedText(page, regNo, P.regNo, fontBold, 10, ink, { align: 'center', yOffsetPt: 5 });
  drawFittedText(page, modelYear || '-', P.modelYear, fontBold, 10, ink, { align: 'center', yOffsetPt: 5 });
  drawFittedText(page, dateDisplay, P.dealDate, fontBold, 9.8, ink, { align: 'center', yOffsetPt: 5 });

  // Vehicle Verification & Cut-off Timestamp
  drawFittedText(page, makeModel || '-', P.make, fontBold, 9, ink, { yOffsetPt: 3 });
  drawFittedText(page, chassisVal, P.chassisNo, fontBold, 8.8, ink, { yOffsetPt: 3 });
  drawFittedText(page, colorVal, P.color, fontBold, 9, ink, { yOffsetPt: 3 });
  drawFittedText(page, engineVal, P.engineNo, fontBold, 8.8, ink, { yOffsetPt: 3 });
  drawFittedText(page, dateDisplay, P.declDate, fontBold, 8.8, ink, { align: 'center', yOffsetPt: 3 });
  drawFittedText(page, dealDayEn, P.declDay, fontBold, 8.6, ink, { align: 'center', yOffsetPt: 3 });
  drawFittedText(page, dealTimeStr, P.declTime, fontBold, 8.6, ink, { align: 'center', yOffsetPt: 3 });

  // Customer box (TOP on PURCHASE): centered square Leegality e-Sign seal; Dealer box (BOTTOM): centered circular Authorised Seal
  const sellerPdfBox = pxBoxToPdfBox(P.sellerSignBox);
  const buyerPdfBox = pxBoxToPdfBox(P.buyerSignBox);
  drawCustomerEsignGuide(page, sellerPdfBox, fontRegular, rgb(0.055, 0.415, 0.295), fontBold);
  drawDealerSealStamp(page, buyerPdfBox, fontBold, fontRegular, maroon);
  const pSellerFooterTxt = wrapText(resolvedSeller, fontBold, 6.2, sellerPdfBox.width - 10)[0] || '';
  page.drawText(pSellerFooterTxt, {
    x: sellerPdfBox.x + (sellerPdfBox.width - fontBold.widthOfTextAtSize(pSellerFooterTxt, 6.2)) / 2,
    y: sellerPdfBox.y + 3.2,
    size: 6.2,
    font: fontBold,
    color: muted,
  });
  const pBuyerFooterTxt = 'Hariram Motors';
  page.drawText(pBuyerFooterTxt, {
    x: buyerPdfBox.x + (buyerPdfBox.width - fontBold.widthOfTextAtSize(pBuyerFooterTxt, 6.2)) / 2,
    y: buyerPdfBox.y + 3.2,
    size: 6.2,
    font: fontBold,
    color: muted,
  });

  // CENTER: 5-Row Purchase Financial Table (deductionAmount is display metadata only)
  const purchasePriceNum = Math.max(0, Number(financials?.totalAmount || 0));
  const deductNum = Math.max(0, Number(deductionAmount || 0) || 0);
  const netPayableNum = Math.max(0, purchasePriceNum - deductNum);
  const paidNum = Math.max(0, Number(financials?.paidAmount || 0));
  const balanceNum = Math.max(0, netPayableNum - paidNum);

  drawFittedText(page, formatInrPlain(purchasePriceNum), P.tblPurchasePrice, fontBold, 9.5, ink, { align: 'right', yOffsetPt: 6.5 });
  drawFittedText(page, formatInrPlain(deductNum), P.tblDeduction, fontBold, 9.5, deductNum > 0 ? maroon : muted, { align: 'right', yOffsetPt: 6.5 });
  drawFittedText(page, formatInrPlain(netPayableNum), P.tblTotal, fontBold, 9.8, maroon, { align: 'right', yOffsetPt: 6.5 });
  drawFittedText(page, formatInrPlain(paidNum), P.tblPaid, fontBold, 9.5, green, { align: 'right', yOffsetPt: 6.5 });
  drawFittedText(page, formatInrPlain(balanceNum), P.tblBalance, fontBold, 9.8, maroon, { align: 'right', yOffsetPt: 6.5 });

  // RIGHT: Payment Payout Log (`ચુકવણીની વિગત`)
  const ledgerBox = pxBoxToPdfBox(P.paymentLedgerBox);
  const rows = Array.isArray(paymentHistory) ? paymentHistory : [];
  if (rows.length > 0) {
    let ry = ledgerBox.y + ledgerBox.height - 10;
    const colDate = ledgerBox.x + 3;
    const colMode = ledgerBox.x + 41;
    const colPaidRight = ledgerBox.x + 114;
    const colBalRight = ledgerBox.x + ledgerBox.width - 4;

    page.drawText('Date', { x: colDate, y: ry, size: 6.1, font: fontBold, color: muted });
    page.drawText('Mode', { x: colMode, y: ry, size: 6.1, font: fontBold, color: muted });
    const paidHdr = 'Paid';
    page.drawText(paidHdr, { x: colPaidRight - fontBold.widthOfTextAtSize(paidHdr, 6.1), y: ry, size: 6.1, font: fontBold, color: muted });
    const balHdr = 'Bal.';
    page.drawText(balHdr, { x: colBalRight - fontBold.widthOfTextAtSize(balHdr, 6.1), y: ry, size: 6.1, font: fontBold, color: muted });
    ry -= 3;
    page.drawLine({
      start: { x: ledgerBox.x + 2, y: ry },
      end: { x: ledgerBox.x + ledgerBox.width - 2, y: ry },
      thickness: 0.5,
      color: rgb(0.75, 0.65, 0.65),
    });
    ry -= 9;

    let runningBal = netPayableNum;
    for (const p of rows.slice(0, 6)) {
      const pAmt = Math.max(0, Number(p.amount || 0));
      runningBal = Math.max(0, runningBal - pAmt);
      const fullDate = formatNumericDate(p.date);
      const pDate = /^\d{2}\/\d{2}\/\d{4}$/.test(fullDate)
        ? `${fullDate.slice(0, 6)}${fullDate.slice(8, 10)}`
        : fullDate.slice(0, 8);
      const pMode = sanitizeWinAnsi(p.mode || 'CASH').toUpperCase().slice(0, 6);
      const pAmtText = (() => {
        const r = Math.round(pAmt * 100) / 100;
        const p = Math.abs(r - Math.round(r)) >= 0.001;
        return r.toLocaleString('en-IN', { minimumFractionDigits: p ? 2 : 0, maximumFractionDigits: p ? 2 : 0 });
      })();
      const rBalText = (() => {
        const r = Math.round(runningBal * 100) / 100;
        const p = Math.abs(r - Math.round(r)) >= 0.001;
        return r.toLocaleString('en-IN', { minimumFractionDigits: p ? 2 : 0, maximumFractionDigits: p ? 2 : 0 });
      })();
      page.drawText(pDate, { x: colDate, y: ry, size: 6.0, font: fontRegular, color: ink });
      page.drawText(pMode, { x: colMode, y: ry, size: 5.9, font: fontBold, color: muted });
      page.drawText(pAmtText, {
        x: colPaidRight - fontBold.widthOfTextAtSize(pAmtText, 6.0),
        y: ry,
        size: 6.0,
        font: fontBold,
        color: green,
      });
      page.drawText(rBalText, {
        x: colBalRight - fontRegular.widthOfTextAtSize(rBalText, 6.0),
        y: ry,
        size: 6.0,
        font: fontRegular,
        color: ink,
      });
      ry -= 12.5;
      if (ry < ledgerBox.y + 8) break;
    }
  } else {
    page.drawText('Net Payable:', { x: ledgerBox.x + 6, y: ledgerBox.y + ledgerBox.height - 14, size: 7, font: fontRegular, color: muted });
    page.drawText(formatInrPlain(netPayableNum), { x: ledgerBox.x + 6, y: ledgerBox.y + ledgerBox.height - 25, size: 8, font: fontBold, color: ink });
    page.drawText('Paid / Token:', { x: ledgerBox.x + 6, y: ledgerBox.y + ledgerBox.height - 40, size: 7, font: fontRegular, color: muted });
    page.drawText(formatInrPlain(paidNum), { x: ledgerBox.x + 6, y: ledgerBox.y + ledgerBox.height - 51, size: 8, font: fontBold, color: green });
    page.drawText('Remaining Balance:', { x: ledgerBox.x + 6, y: ledgerBox.y + ledgerBox.height - 66, size: 7, font: fontRegular, color: muted });
    page.drawText(formatInrPlain(balanceNum), { x: ledgerBox.x + 6, y: ledgerBox.y + ledgerBox.height - 78, size: 8.5, font: fontBold, color: maroon });
  }

  // 2-Column Document Handover Checklist (crisp vector checkmarks inside empty squares)
  PURCHASE_CHECKLIST_ITEMS.forEach((item, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const boxPx = {
      x: P.checklistStartX[col],
      y: P.checklistStartY + row * P.checklistRowStep,
      w: P.checklistBoxSize,
      h: P.checklistBoxSize,
    };
    const box = pxBoxToPdfBox(boxPx);
    if (isChecklistItemChecked(item, checklistDocs)) {
      // Soft green tint fill + crisp vector checkmark
      page.drawRectangle({
        x: box.x + 1,
        y: box.y + 1,
        width: box.width - 2,
        height: box.height - 2,
        color: rgb(0.9, 0.98, 0.93),
      });
      page.drawLine({
        start: { x: box.x + 2.4, y: box.y + box.height * 0.48 },
        end: { x: box.x + box.width * 0.42, y: box.y + 2.6 },
        thickness: 1.4,
        color: green,
      });
      page.drawLine({
        start: { x: box.x + box.width * 0.42, y: box.y + 2.6 },
        end: { x: box.x + box.width - 2.2, y: box.y + box.height - 2.5 },
        thickness: 1.4,
        color: green,
      });
    }
  });

  // Custom Docs Note
  if (docsNote) {
    drawFittedText(page, docsNote, P.docsNote, fontRegular, 8.6, ink, { yOffsetPt: 3 });
  }

  // Handover Timestamp + Pending Docs / NOC Window
  const resolvedDelivDate = deliveryDate || dealDate;
  const { timeStr: delivTimeStr } = formatDayAndTime(resolvedDelivDate, deliveryTime || handoverTime);
  drawFittedText(page, formatNumericDate(resolvedDelivDate), P.delivDate, fontBold, 8.8, ink, { align: 'center', yOffsetPt: 2.5 });
  drawFittedText(page, delivTimeStr, P.delivTime, fontBold, 8.6, ink, { align: 'center', yOffsetPt: 2.5 });

  const dueDaysNum = parseInt(String(balanceDueDays || '').replace(/[^\d]/g, ''), 10);
  if (dueDaysNum > 0) {
    const baseD = resolvedDelivDate ? new Date(resolvedDelivDate) : new Date();
    const dueObj = Number.isNaN(baseD.getTime()) ? new Date() : new Date(baseD.getTime());
    dueObj.setDate(dueObj.getDate() + dueDaysNum);
    const { en: dueDayEn } = getWeekdayInfo(dueObj);
    drawFittedText(page, String(dueDaysNum), P.pendingDueDays, fontBold, 9.2, maroon, { align: 'center', yOffsetPt: 2.5 });
    drawFittedText(page, formatNumericDate(dueObj), P.pendingDueDate, fontBold, 8.8, maroon, { align: 'center', yOffsetPt: 2.5 });
    drawFittedText(page, dueDayEn, P.pendingDueDay, fontBold, 8.6, maroon, { align: 'center', yOffsetPt: 2.5 });
  }

  // Tamper-Evident Audit Footer Strip
  const shortRef = sanitizeWinAnsi(agreementId || 'DRAFT').slice(0, 12);
  const hashPayload = JSON.stringify({
    id: String(agreementId || 'DRAFT'),
    type: 'PURCHASE',
    partyType,
    partyName: sanitizeWinAnsi(resolvedSeller),
    reg: regNo,
    total: netPayableNum,
    paid: paidNum,
    pending: balanceNum,
    docs: [...(Array.isArray(checklistDocs) ? checklistDocs : [])].sort(),
  });
  const shortHash = crypto.createHash('sha256').update(hashPayload).digest('hex').slice(0, 12).toUpperCase();
  const auditBox = pxBoxToPdfBox(P.auditStrip);
  page.drawText(
    sanitizeWinAnsi(`Ref: ${shortRef} | PURCHASE (GU Bill Book) | SHA256: ${shortHash} | System-Verified`),
    {
      x: auditBox.x,
      y: auditBox.y + 4,
      size: 6.1,
      font: fontRegular,
      color: muted,
    }
  );

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}

const ALL_DOCS = [
  'RC Book',
  'Aadhar Card',
  'PAN Card',
  'NOC',
  'Second Key',
  'TTO',
  'Insurance',
];

// Authentic Hariram Motors bill-book showroom rules (English, zero missing WinAnsi glyphs)
const BILL_BOOK_RULES = [
  '1. Broker Liability: In this vehicle transaction, Hariram Motors (as broker/mediator) bears no legal or financial liability. All RTO transfer expenses are borne by the Buyer.',
  '2. RC Book Pickup: Original Sale Agreement MUST be brought when coming to collect the R.T.O. RC Book (only after 20 days of delivery, not before).',
  '3. Voter ID / KYC Penalty: Copy of Voter ID / KYC must be submitted within 5 days of vehicle delivery; failing which a Rs. 501/- penalty applies.',
  '4. 45-Day RC Window: Once RTO transfer completes, RC Book must be collected within 45 days. Showroom bears no responsibility thereafter.',
  '5. Odometer / Taxes / Insurance: No guarantee on KM reading. Existing insurance name transfer is Buyer\'s duty. Octroi/pending tax liabilities are not broker\'s responsibility.',
  '6. Collection & Showroom Hours: 10:00 AM to 8:00 PM. Advance / booking payment is strictly non-refundable.',
];

let cachedLogoBytes = null;
async function loadBrandLogoBytes() {
  if (cachedLogoBytes !== null) return cachedLogoBytes;
  for (const filename of ['without_background_logo.png', 'icon-192.png']) {
    try {
      const logoPath = path.join(process.cwd(), 'public', filename);
      const bytes = await fs.readFile(logoPath);
      cachedLogoBytes = { bytes, isBanner: filename === 'without_background_logo.png' };
      return cachedLogoBytes;
    } catch {
      // Try fallback asset
    }
  }
  cachedLogoBytes = false;
  return cachedLogoBytes;
}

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

function formatRs(amount) {
  const num = Number(amount || 0);
  if (!Number.isFinite(num)) return 'Rs. 0';
  const rounded = Math.round(num * 100) / 100;
  const hasPaise = Math.abs(rounded - Math.round(rounded)) >= 0.001;
  return `Rs. ${rounded.toLocaleString('en-IN', {
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: hasPaise ? 2 : 0,
  })}`;
}

function formatDate(d) {
  const parsed = d ? new Date(d) : new Date();
  const safe = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  return safe.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatDayAndTime(d, customTime) {
  const parsed = d ? new Date(d) : new Date();
  const safe = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const weekday = safe.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'Asia/Kolkata' });
  const timeStr = sanitizeWinAnsi(customTime || '') || safe.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
  return { weekday, timeStr };
}

function wrapText(text, font, fontSize, maxWidth) {
  const clean = sanitizeWinAnsi(text);
  if (!clean) return [];
  const words = clean.split(' ');
  const lines = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      // Hard-slice single ultra-long token (e.g. long chassis/ID without spaces)
      if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
        let chunk = '';
        for (const ch of word) {
          if (font.widthOfTextAtSize(chunk + ch, fontSize) <= maxWidth) {
            chunk += ch;
          } else {
            if (chunk) lines.push(chunk);
            chunk = ch;
          }
        }
        current = chunk;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

const AGREEMENT_CONFIG = {
  PURCHASE: {
    title: 'VEHICLE PURCHASE AGREEMENT',
    subtitle: 'Digital Vehicle Purchase Deed & Seller Declaration',
    partyRoleLabel: 'SELLER DETAILS',
    partySignLabel: 'Seller Signature (Aadhaar e-Sign)',
    clausesTitle: 'SELLER DECLARATION & TERMS',
    clauses: [
      '1. The Seller confirms being the lawful owner of the above-described vehicle and declares it is free from undisclosed hypothecation, court attachment, theft record, or pending legal dispute.',
      '2. All pending traffic e-challans, Motor Vehicle Act taxes, and third-party liabilities prior to the purchase date & time remain solely the responsibility of the Seller.',
      '3. The Seller has handed over the marked vehicle documents and agrees to cooperate fully (Form 29/30 & OTP verification) for smooth RTO ownership transfer.',
      '4. Payment received as recorded above constitutes valid settlement towards the purchase consideration of the vehicle.',
    ],
  },
  SALE: {
    title: 'VEHICLE SALE & DELIVERY AGREEMENT',
    subtitle: 'Official Sale Deed (Vechan Khat) & Delivery Confirmation Note',
    partyRoleLabel: 'BUYER DETAILS',
    partySignLabel: 'Buyer Signature (Aadhaar e-Sign)',
    clausesTitle: 'SALE DECLARATION & DELIVERY NOTE',
  },
  BOOKING_TOKEN: {
    title: 'ADVANCE BOOKING TOKEN RECEIPT',
    subtitle: 'Vehicle Reservation & Agreed Deal Terms',
    partyRoleLabel: 'BOOKING CUSTOMER DETAILS',
    partySignLabel: 'Customer Signature (Aadhaar e-Sign)',
    clausesTitle: 'BOOKING TERMS & CONDITIONS',
    clauses: [
      '1. Hariram Motors acknowledges receipt of the Booking Token amount listed above to reserve the specified vehicle at the agreed deal price.',
      '2. Balance payment must be settled within the mutually agreed delivery window (typically 7 days) to complete vehicle delivery and RTO documentation.',
      '3. Advance / Booking token payment is strictly non-refundable if the Buyer cancels or fails to settle the balance within the agreed period, unless mutually extended in writing.',
      '4. Original Booking Receipt / Agreement must be presented at the showroom during delivery and RTO document handover.',
    ],
  },
};

/**
 * Generates a brand-authentic A4 PDF agreement buffer for PURCHASE, SALE, or BOOKING_TOKEN.
 * Mirrors Hariram Motors' official logo, obsidian+lavender brand system, bill-book financial
 * breakdown, Delivery Note, and showroom rules while keeping Leegality/Signzy coordinates exact.
 */
export async function generateAgreementPdfBuffer({
  agreementId,
  agreementType = 'SALE',
  partyType = 'CUSTOMER',
  dealDate,
  place = 'Surat, Gujarat',
  partyName,
  partyMobile,
  partyAddress = '',
  buyerCity = '',
  sellerName = '',
  sellerMobile = '',
  handoverTime = '',
  deliveryDate = null,
  deliveryTime = '',
  balanceDueDays = '',
  commissionAmount = 0,
  deductionAmount = 0,
  docsNote = '',
  useEnglishFallback = false,
  vehicle = {},
  rcDetails = null,
  financials = {},
  paymentHistory = [],
  checklistDocs = [],
  uploadedDocsCount = 0,
}) {
  // Default SALE agreements to Hariram Motors' authentic Gujarati Bill-Book overlay template
  if (agreementType === 'SALE' && !useEnglishFallback) {
    const guPdf = await renderGujaratiSaleBillBookPdf({
      agreementId,
      partyType,
      dealDate,
      place,
      partyName,
      partyMobile,
      partyAddress,
      buyerCity,
      sellerName,
      sellerMobile,
      handoverTime,
      deliveryDate,
      deliveryTime,
      commissionAmount,
      balanceDueDays,
      vehicle,
      rcDetails,
      financials,
      paymentHistory,
      checklistDocs,
    });
    if (guPdf) return guPdf;
  }

  // Default PURCHASE agreements to Hariram Motors' authentic Gujarati Buy Bill-Book overlay
  if (agreementType === 'PURCHASE' && !useEnglishFallback) {
    const guPurchasePdf = await renderGujaratiPurchaseBillBookPdf({
      agreementId,
      partyType,
      dealDate,
      place,
      partyName,
      partyMobile,
      partyAddress,
      buyerCity,
      sellerName,
      sellerMobile,
      handoverTime,
      deliveryDate,
      deliveryTime,
      deductionAmount,
      balanceDueDays,
      docsNote,
      vehicle,
      rcDetails,
      financials,
      paymentHistory,
      checklistDocs,
    });
    if (guPurchasePdf) return guPurchasePdf;
  }

  const cfg = AGREEMENT_CONFIG[agreementType] || AGREEMENT_CONFIG.SALE;
  const safeChecklistDocs = Array.isArray(checklistDocs) ? checklistDocs : [];
  const safePlace = sanitizeWinAnsi(place || 'Surat, Gujarat').slice(0, 36) || 'Surat, Gujarat';
  const safeAddress = sanitizeWinAnsi(partyAddress || '').slice(0, 96);
  const { weekday, timeStr } = formatDayAndTime(dealDate, handoverTime);
  const dateDisplay = formatDate(dealDate);

  const rc = rcDetails && typeof rcDetails === 'object' ? rcDetails : {};
  const rcEngine = sanitizeWinAnsi(rc.engineNumber || '').toUpperCase().slice(0, 24);
  const rcChassis = sanitizeWinAnsi(rc.chassisNumber || '').toUpperCase().slice(0, 26);
  const rcOdoDigits = String(rc.odometerKm || '').replace(/[^\d]/g, '');
  const rcOdo = rcOdoDigits ? `${Number(rcOdoDigits).toLocaleString('en-IN')} km` : '';
  const rcColor = sanitizeWinAnsi(rc.color || '').slice(0, 18);
  const rcFuel = sanitizeWinAnsi(rc.fuelType || '').slice(0, 14);
  const hasAnyRcInput = Boolean(rcEngine || rcChassis || rcOdo || rcColor || rcFuel);
  const showRcStrip = agreementType === 'SALE' || hasAnyRcInput;

  const commNum = Math.max(0, Number(commissionAmount || 0) || 0);
  const baseAmount = Number(financials.totalAmount || 0);
  const paidNum = Number(financials.paidAmount || 0);
  const totalWithComm = commNum > 0 ? Math.round((baseAmount + commNum) * 100) / 100 : baseAmount;
  const pendingNum =
    agreementType === 'SALE' && commNum > 0
      ? Math.max(0, Math.round((totalWithComm - paidNum) * 100) / 100)
      : Math.max(0, Number(financials.pendingAmount || 0));

  const dueDaysClean = String(balanceDueDays || '').replace(/[^\d]/g, '').slice(0, 3);
  const dueDateDisplay = (() => {
    if (!dueDaysClean) return '';
    const days = parseInt(dueDaysClean, 10);
    if (!days || days <= 0) return '';
    const base = dealDate ? new Date(dealDate) : new Date();
    const dt = Number.isNaN(base.getTime()) ? new Date() : new Date(base.getTime());
    dt.setDate(dt.getDate() + days);
    return formatDate(dt);
  })();

  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  // Official Hariram Motors Stationery Palette (matched maroon/cream with SALE & PURCHASE bill books)
  const obsidian = rgb(0.494, 0.122, 0.122); // #7E1F1F Deep Hariram Maroon
  const lavender = rgb(0.608, 0.173, 0.173); // #9B2C2C Crimson Accent
  const lavenderDark = rgb(0.48, 0.12, 0.12); // Rich maroon for readable print headings
  const lavenderBg = rgb(0.992, 0.96, 0.937); // Soft warm cream tint
  const gold = rgb(0.96, 0.84, 0.72); // Warm champagne highlight on maroon
  const goldBg = rgb(0.992, 0.976, 0.957);
  const slateDark = rgb(0.08, 0.1, 0.16);
  const slateMuted = rgb(0.36, 0.34, 0.34);
  const borderCol = rgb(0.76, 0.58, 0.56);
  const bgLight = rgb(0.992, 0.976, 0.96); // Soft bill-book cream paper
  const greenCol = rgb(0.04, 0.48, 0.24);
  const white = rgb(1, 1, 1);

  const CONTENT_W = A4_WIDTH - MARGIN * 2;

  // Outer Crisp Page Border
  page.drawRectangle({
    x: 16,
    y: 36,
    width: A4_WIDTH - 32,
    height: A4_HEIGHT - 130,
    borderColor: rgb(0.87, 0.89, 0.94),
    borderWidth: 0.75,
  });

  // ── HEADER BANNER (Obsidian + Lavender Accent + Real Hariram Motors Logo) ──
  const headerH = 88;
  page.drawRectangle({
    x: 0,
    y: A4_HEIGHT - headerH,
    width: A4_WIDTH,
    height: headerH,
    color: obsidian,
  });
  page.drawRectangle({
    x: 0,
    y: A4_HEIGHT - headerH - 3.5,
    width: A4_WIDTH,
    height: 3.5,
    color: lavender,
  });

  // Top utility strip inside header: Shared env-configured showroom phones & doc ref
  const sharedPhones = getShowroomPhones();
  page.drawText(`Ph: ${sanitizeWinAnsi(sharedPhones.phone1)}  |  ${sanitizeWinAnsi(sharedPhones.phone2)}`, {
    x: MARGIN,
    y: A4_HEIGHT - 16,
    size: 7.4,
    font: fontBold,
    color: rgb(0.97, 0.87, 0.82),
  });
  const docRefStr = `Doc Ref: ${sanitizeWinAnsi(agreementId || 'DRAFT').slice(0, 18)}`;
  const docRefW = fontBold.widthOfTextAtSize(docRefStr, 7.4);
  page.drawText(docRefStr, {
    x: A4_WIDTH - MARGIN - 62 - docRefW,
    y: A4_HEIGHT - 16,
    size: 7.4,
    font: fontBold,
    color: gold,
  });

  // Real Brand Logo
  let logoRendered = false;
  try {
    const logoAsset = await loadBrandLogoBytes();
    if (logoAsset && logoAsset.bytes) {
      const logoImg = await pdfDoc.embedPng(logoAsset.bytes);
      if (logoAsset.isBanner) {
        const logoH = 44;
        const logoW = logoH * (logoImg.width / logoImg.height);
        page.drawImage(logoImg, {
          x: MARGIN,
          y: A4_HEIGHT - 68,
          width: Math.min(logoW, 180),
          height: logoH,
        });
        logoRendered = true;
      } else {
        page.drawImage(logoImg, { x: MARGIN, y: A4_HEIGHT - 66, width: 42, height: 42 });
        page.drawText(SHOWROOM.name, {
          x: MARGIN + 52,
          y: A4_HEIGHT - 44,
          size: 18,
          font: fontBold,
          color: white,
        });
        logoRendered = true;
      }
    }
  } catch {
    logoRendered = false;
  }

  if (!logoRendered) {
    page.drawText(SHOWROOM.name, {
      x: MARGIN,
      y: A4_HEIGHT - 46,
      size: 20,
      font: fontBold,
      color: white,
    });
  }

  page.drawText(SHOWROOM.address, {
    x: MARGIN,
    y: A4_HEIGHT - 80,
    size: 7.3,
    font: fontRegular,
    color: rgb(0.75, 0.79, 0.87),
  });

  // Right-side deal metadata beside QR
  const metaRightX = A4_WIDTH - MARGIN - 62;
  const dateHeader = `Date: ${dateDisplay}`;
  page.drawText(dateHeader, {
    x: metaRightX - fontBold.widthOfTextAtSize(dateHeader, 9),
    y: A4_HEIGHT - 36,
    size: 9,
    font: fontBold,
    color: white,
  });
  const modeHeader = `Mode: ${partyType === 'DEALER' ? 'Dealer Trade' : 'Retail Customer'}`;
  page.drawText(modeHeader, {
    x: metaRightX - fontRegular.widthOfTextAtSize(modeHeader, 7.8),
    y: A4_HEIGHT - 49,
    size: 7.8,
    font: fontRegular,
    color: rgb(0.8, 0.84, 0.91),
  });
  const placeHeader = `Place: ${safePlace}`;
  page.drawText(placeHeader, {
    x: metaRightX - fontBold.widthOfTextAtSize(placeHeader, 7.6),
    y: A4_HEIGHT - 62,
    size: 7.6,
    font: fontBold,
    color: gold,
  });
  const timeHeader = `${weekday}, ${timeStr} IST`;
  page.drawText(timeHeader, {
    x: metaRightX - fontRegular.widthOfTextAtSize(timeHeader, 6.8),
    y: A4_HEIGHT - 75,
    size: 6.8,
    font: fontRegular,
    color: rgb(0.72, 0.76, 0.85),
  });

  // Verification QR Stamp (strictly non-PII metadata)
  try {
    const shortId = sanitizeWinAnsi(agreementId || 'DRAFT').slice(0, 12);
    const qrReg = sanitizeWinAnsi((vehicle.registration || 'UNREG').toUpperCase());
    const parsedDate = dealDate ? new Date(dealDate) : new Date();
    const isoDate = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString().slice(0, 10)
      : parsedDate.toISOString().slice(0, 10);
    const qrPayload = `HM-AGREE | ${shortId} | ${qrReg} | ${agreementType} | ${isoDate}`;
    const qrPngBuffer = await QRCode.toBuffer(qrPayload, {
      type: 'png',
      width: 140,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0C0F18', light: '#FFFFFF' },
    });
    const qrImage = await pdfDoc.embedPng(qrPngBuffer);
    const qrSize = 50;
    const qrX = A4_WIDTH - MARGIN - qrSize;
    const qrY = A4_HEIGHT - 72;
    page.drawRectangle({
      x: qrX - 2,
      y: qrY - 2,
      width: qrSize + 4,
      height: qrSize + 4,
      color: white,
      borderColor: lavender,
      borderWidth: 1,
    });
    page.drawImage(qrImage, { x: qrX, y: qrY, width: qrSize, height: qrSize });
  } catch {
    // Non-fatal fallback
  }

  // ── DOCUMENT TITLE STRIP ──
  let cursorY = A4_HEIGHT - 114;
  const titleW = fontBold.widthOfTextAtSize(cfg.title, 14);
  page.drawText(cfg.title, {
    x: (A4_WIDTH - titleW) / 2,
    y: cursorY,
    size: 14,
    font: fontBold,
    color: obsidian,
  });
  cursorY -= 13;
  const subW = fontRegular.widthOfTextAtSize(cfg.subtitle, 8.2);
  page.drawText(cfg.subtitle, {
    x: (A4_WIDTH - subW) / 2,
    y: cursorY,
    size: 8.2,
    font: fontRegular,
    color: lavenderDark,
  });
  page.drawLine({
    start: { x: MARGIN + 100, y: cursorY - 5 },
    end: { x: A4_WIDTH - MARGIN - 100, y: cursorY - 5 },
    thickness: 1.2,
    color: lavender,
  });

  // ── SECTION 1: TWO-COLUMN PARTY & VEHICLE DETAILS ──
  cursorY -= 14;
  const boxH = 88;
  const colGap = 12;
  const colW = (CONTENT_W - colGap) / 2;

  // Left: Party Box
  page.drawRectangle({
    x: MARGIN,
    y: cursorY - boxH,
    width: colW,
    height: boxH,
    color: bgLight,
    borderColor: borderCol,
    borderWidth: 0.9,
  });
  page.drawRectangle({
    x: MARGIN,
    y: cursorY - 19,
    width: colW,
    height: 19,
    color: lavenderBg,
  });
  page.drawText(cfg.partyRoleLabel, {
    x: MARGIN + 10,
    y: cursorY - 13,
    size: 7.5,
    font: fontBold,
    color: lavenderDark,
  });
  const nameLine = wrapText(`Name: ${sanitizeWinAnsi(partyName || 'N/A')}`, fontBold, 9.2, colW - 20)[0] || 'Name: N/A';
  page.drawText(nameLine, {
    x: MARGIN + 10,
    y: cursorY - 33,
    size: 9.2,
    font: fontBold,
    color: slateDark,
  });
  page.drawText(`Mobile: ${sanitizeWinAnsi(partyMobile || 'Not Provided')}`, {
    x: MARGIN + 10,
    y: cursorY - 47,
    size: 8.3,
    font: fontRegular,
    color: slateDark,
  });
  const addrLines = safeAddress
    ? wrapText(`Address: ${safeAddress}`, fontRegular, 7.6, colW - 20).slice(0, 2)
    : [`Party Type: ${partyType === 'DEALER' ? 'Dealer / Broker' : 'Individual Customer'}`];
  let addrY = cursorY - 61;
  for (const al of addrLines) {
    page.drawText(al, { x: MARGIN + 10, y: addrY, size: 7.6, font: fontRegular, color: slateMuted });
    addrY -= 10.5;
  }
  if (safeAddress) {
    // subtle bottom tag if address took 1 line
    if (addrLines.length < 2) {
      page.drawText(`Type: ${partyType === 'DEALER' ? 'Dealer / Broker' : 'Individual Customer'}`, {
        x: MARGIN + 10,
        y: cursorY - 76,
        size: 7.4,
        font: fontRegular,
        color: slateMuted,
      });
    }
  } else {
    page.drawText(`Handover: ${dateDisplay}, ${timeStr} IST`, {
      x: MARGIN + 10,
      y: cursorY - 74,
      size: 7.6,
      font: fontRegular,
      color: slateMuted,
    });
  }

  // Right: Vehicle Box
  const rightX = MARGIN + colW + colGap;
  page.drawRectangle({
    x: rightX,
    y: cursorY - boxH,
    width: colW,
    height: boxH,
    color: bgLight,
    borderColor: borderCol,
    borderWidth: 0.9,
  });
  page.drawRectangle({
    x: rightX,
    y: cursorY - 19,
    width: colW,
    height: 19,
    color: lavenderBg,
  });
  page.drawText('VEHICLE PARTICULARS', {
    x: rightX + 10,
    y: cursorY - 13,
    size: 7.5,
    font: fontBold,
    color: lavenderDark,
  });
  const vehLine =
    wrapText(sanitizeWinAnsi(`${vehicle.make || ''} ${vehicle.model || ''}`.trim() || 'Vehicle'), fontBold, 9.5, colW - 20)[0] ||
    'Vehicle';
  page.drawText(vehLine, {
    x: rightX + 10,
    y: cursorY - 33,
    size: 9.5,
    font: fontBold,
    color: slateDark,
  });
  page.drawText(`Reg. No.: ${sanitizeWinAnsi((vehicle.registration || 'UNREGISTERED').toUpperCase())}`, {
    x: rightX + 10,
    y: cursorY - 47,
    size: 9,
    font: fontBold,
    color: lavenderDark,
  });
  page.drawText(`Model Year: ${vehicle.year ? String(vehicle.year) : 'N/A'}`, {
    x: rightX + 10,
    y: cursorY - 61,
    size: 7.9,
    font: fontRegular,
    color: slateMuted,
  });
  page.drawText(`Vehicle Ref: ${sanitizeWinAnsi(vehicle.id || '').slice(0, 20) || 'N/A'}`, {
    x: rightX + 10,
    y: cursorY - 74,
    size: 7.6,
    font: fontRegular,
    color: slateMuted,
  });

  // ── SECTION 1b: RC TECHNICAL DETAILS STRIP (Matches real bill book fields!) ──
  if (showRcStrip) {
    cursorY -= boxH + 8;
    const rcH = 24;
    page.drawRectangle({
      x: MARGIN,
      y: cursorY - rcH,
      width: CONTENT_W,
      height: rcH,
      color: goldBg,
      borderColor: gold,
      borderWidth: 0.75,
    });
    const rcParts = [
      `Engine: ${rcEngine || 'As per RC Book'}`,
      `Chassis: ${rcChassis || 'As per RC Book'}`,
      ...(rcOdo ? [`Odo: ${rcOdo}`] : []),
      ...(rcColor ? [`Color: ${rcColor}`] : []),
      ...(rcFuel ? [`Fuel: ${rcFuel}`] : []),
    ];
    const rcText = wrapText(rcParts.join('   |   '), fontBold, 7.2, CONTENT_W - 16)[0] || '';
    page.drawText(rcText, {
      x: MARGIN + 8,
      y: cursorY - 15,
      size: 7.2,
      font: fontBold,
      color: slateDark,
    });
    cursorY -= rcH + 9;
  } else {
    cursorY -= boxH + 10;
  }

  // ── SECTION 2: FINANCIAL BREAKDOWN (Matches real bill-book ledger table!) ──
  const finH = 66;
  page.drawRectangle({
    x: MARGIN,
    y: cursorY - finH,
    width: CONTENT_W,
    height: finH,
    color: lavenderBg,
    borderColor: lavender,
    borderWidth: 0.9,
  });
  page.drawText(
    agreementType === 'SALE'
      ? 'DEAL PAYMENT BREAKDOWN (BILL BOOK SUMMARY)'
      : 'FINANCIAL & PAYMENT SUMMARY',
    {
      x: MARGIN + 10,
      y: cursorY - 14,
      size: 7.4,
      font: fontBold,
      color: lavenderDark,
    }
  );
  if (agreementType === 'SALE' || agreementType === 'BOOKING_TOKEN') {
    const nrText = '* Advance payment is non-refundable';
    page.drawText(nrText, {
      x: A4_WIDTH - MARGIN - 10 - fontRegular.widthOfTextAtSize(nrText, 6.7),
      y: cursorY - 14,
      size: 6.7,
      font: fontRegular,
      color: rgb(0.65, 0.16, 0.16),
    });
  }

  const finCols = [];
  if (agreementType === 'PURCHASE') {
    finCols.push(
      { label: 'Purchase Price', value: formatRs(baseAmount) },
      { label: 'Amount Paid', value: formatRs(paidNum) },
      { label: 'Pending Payable', value: formatRs(pendingNum) }
    );
  } else if (agreementType === 'BOOKING_TOKEN') {
    finCols.push(
      {
        label: 'Agreed Vehicle Price',
        value: financials.agreedSalePrice ? formatRs(financials.agreedSalePrice) : 'TBD',
      },
      { label: 'Booking Token (Advance)', value: formatRs(paidNum) },
      { label: 'Balance on Delivery', value: formatRs(pendingNum) }
    );
  } else if (commNum > 0) {
    finCols.push(
      { label: 'Sale Price', value: formatRs(baseAmount) },
      { label: 'Commission', value: formatRs(commNum) },
      { label: 'Total Amount', value: formatRs(totalWithComm) },
      { label: 'Advance / Recd.', value: formatRs(paidNum) },
      { label: 'Balance Due', value: formatRs(pendingNum) }
    );
  } else {
    finCols.push(
      { label: 'Agreed Sale Price', value: formatRs(baseAmount) },
      { label: 'Received (Down + Token)', value: formatRs(paidNum) },
      { label: 'Balance Due / Loan', value: formatRs(pendingNum) }
    );
  }

  const colWidthFin = (CONTENT_W - 20) / finCols.length;
  const valSize = finCols.length >= 5 ? 9.8 : 11.8;
  finCols.forEach((fc, idx) => {
    const fx = MARGIN + 10 + idx * colWidthFin;
    if (idx > 0) {
      page.drawLine({
        start: { x: fx - 6, y: cursorY - 22 },
        end: { x: fx - 6, y: cursorY - finH + 8 },
        thickness: 0.6,
        color: borderCol,
      });
    }
    page.drawText(sanitizeWinAnsi(fc.label), {
      x: fx,
      y: cursorY - 31,
      size: finCols.length >= 5 ? 7 : 7.8,
      font: fontRegular,
      color: slateMuted,
    });
    page.drawText(sanitizeWinAnsi(fc.value), {
      x: fx,
      y: cursorY - 49,
      size: valSize,
      font: fontBold,
      color: idx === 0 || (finCols.length === 5 && idx === 2) ? obsidian : slateDark,
    });
  });

  // ── SECTION 3: TWO-COLUMN DOCUMENT HANDOVER CHECKLIST ──
  cursorY -= finH + 9;
  const docBoxH = 74;
  page.drawRectangle({
    x: MARGIN,
    y: cursorY - docBoxH,
    width: CONTENT_W,
    height: docBoxH,
    color: white,
    borderColor: borderCol,
    borderWidth: 0.9,
  });
  page.drawRectangle({
    x: MARGIN,
    y: cursorY - 18,
    width: CONTENT_W,
    height: 18,
    color: bgLight,
  });
  page.drawText(
    `DOCUMENT HANDOVER CHECKLIST (${safeChecklistDocs.length}/${ALL_DOCS.length} Checked  |  ${uploadedDocsCount} Cloud Files Archived)`,
    {
      x: MARGIN + 10,
      y: cursorY - 12.5,
      size: 7.3,
      font: fontBold,
      color: lavenderDark,
    }
  );

  const normalizedChecked = new Set(safeChecklistDocs.map((d) => String(d).toLowerCase()));
  const docColW = (CONTENT_W - 20) / 2;
  page.drawLine({
    start: { x: MARGIN + 10 + docColW - 4, y: cursorY - 22 },
    end: { x: MARGIN + 10 + docColW - 4, y: cursorY - docBoxH + 5 },
    thickness: 0.5,
    color: borderCol,
  });

  ALL_DOCS.forEach((docName, idx) => {
    const col = idx < 4 ? 0 : 1;
    const row = idx < 4 ? idx : idx - 4;
    const dx = MARGIN + 12 + col * docColW;
    const dy = cursorY - 30 - row * 12.5;
    const isChecked = normalizedChecked.has(docName.toLowerCase());
    page.drawText(isChecked ? `[YES] ${docName} - Received / Verified` : `[  ] ${docName} - Pending`, {
      x: dx,
      y: dy,
      size: 7.7,
      font: isChecked ? fontBold : fontRegular,
      color: isChecked ? greenCol : slateMuted,
    });
  });

  // ── SECTION 4: DECLARATION + DELIVERY NOTE + SHOWROOM RULES ──
  cursorY -= docBoxH + 12;
  const pBox = SIGNATURE_COORDINATES.party;
  const dBox = SIGNATURE_COORDINATES.dealer;
  const witnessLineY = pBox.y + pBox.height + 28;
  const minContentY = witnessLineY + 18;

  if (agreementType === 'SALE') {
    // 4a. Sale Declaration (Vechan Khat)
    page.drawText('SALE DEED DECLARATION (VECHAN KHAT)', {
      x: MARGIN,
      y: cursorY,
      size: 7.8,
      font: fontBold,
      color: obsidian,
    });
    cursorY -= 11;
    const declText =
      `This vehicle (${sanitizeWinAnsi(`${vehicle.make || ''} ${vehicle.model || ''}`.trim() || 'Vehicle')}, Reg: ${sanitizeWinAnsi((vehicle.registration || 'UNREG').toUpperCase())}) is sold and handed over to ${sanitizeWinAnsi(partyName || 'the Buyer')} on ${dateDisplay} (${weekday}) at ${timeStr} IST. ` +
      'The Buyer has inspected the vehicle in running condition and verified the Engine & Chassis numbers against the RC Book. ' +
      'All Motor Vehicle Act rules, traffic e-challans, RTO tax, and insurance liabilities up to handover date & time belong to the Seller; thereafter all responsibility vests solely with the Buyer.';
    for (const line of wrapText(declText, fontRegular, 7.6, CONTENT_W)) {
      if (cursorY < minContentY) break;
      page.drawText(line, { x: MARGIN, y: cursorY, size: 7.6, font: fontRegular, color: slateDark });
      cursorY -= 10.5;
    }

    // 4b. Official Delivery Note Box (from Hariram Motors bill book!)
    cursorY -= 5;
    const duePhrase =
      pendingNum > 0
        ? dueDateDisplay
          ? `The pending balance of ${formatRs(pendingNum)} shall be paid within ${dueDaysClean} days (by ${dueDateDisplay}); failing which the Buyer must return the vehicle and bear any resulting loss.`
          : `The pending balance/loan amount of ${formatRs(pendingNum)} shall be settled within the mutually agreed timeframe; failing which the Buyer must return the vehicle and bear any resulting loss.`
        : 'Full deal payment is settled as recorded above.';

    const deliveryLines = wrapText(
      `I, ${sanitizeWinAnsi(partyName || 'the Buyer')}, confirm taking physical possession of the above vehicle on ${dateDisplay} at ${timeStr} IST after verifying Engine & Chassis numbers against the RC Book. I accept full responsibility from this moment onward and undertake to complete RTO RC transfer promptly. ${duePhrase}`,
      fontRegular,
      7.4,
      CONTENT_W - 18
    );
    const delBoxH = Math.max(46, 20 + deliveryLines.length * 10);
    if (cursorY - delBoxH > minContentY) {
      page.drawRectangle({
        x: MARGIN,
        y: cursorY - delBoxH,
        width: CONTENT_W,
        height: delBoxH,
        color: bgLight,
        borderColor: obsidian,
        borderWidth: 0.75,
      });
      page.drawRectangle({
        x: MARGIN,
        y: cursorY - 15,
        width: 108,
        height: 15,
        color: obsidian,
      });
      page.drawText('DELIVERY NOTE', {
        x: MARGIN + 8,
        y: cursorY - 10.5,
        size: 7.1,
        font: fontBold,
        color: white,
      });
      let delY = cursorY - 26;
      for (const line of deliveryLines) {
        page.drawText(line, { x: MARGIN + 9, y: delY, size: 7.4, font: fontRegular, color: slateDark });
        delY -= 9.8;
      }
      cursorY -= delBoxH + 10;
    }

    // 4c. Authentic Bill-Book Showroom Rules (Special Notes)
    if (cursorY > minContentY + 24) {
      page.drawRectangle({
        x: MARGIN,
        y: cursorY - 13,
        width: CONTENT_W,
        height: 14,
        color: lavenderBg,
      });
      page.drawText('IMPORTANT SHOWROOM RULES & TERMS (SPECIAL NOTE)', {
        x: MARGIN + 8,
        y: cursorY - 9,
        size: 7,
        font: fontBold,
        color: lavenderDark,
      });
      cursorY -= 21;
      for (const rule of BILL_BOOK_RULES) {
        const lines = wrapText(rule, fontRegular, 6.95, CONTENT_W - 8);
        for (const line of lines) {
          if (cursorY < minContentY) break;
          page.drawText(line, { x: MARGIN + 4, y: cursorY, size: 6.95, font: fontRegular, color: slateDark });
          cursorY -= 9.1;
        }
        if (cursorY < minContentY) break;
        cursorY -= 1.2;
      }
    }
  } else {
    // PURCHASE & BOOKING_TOKEN clauses
    page.drawText(cfg.clausesTitle, {
      x: MARGIN,
      y: cursorY,
      size: 8.2,
      font: fontBold,
      color: obsidian,
    });
    cursorY -= 13;
    for (const clause of cfg.clauses) {
      const lines = wrapText(clause, fontRegular, 8.1, CONTENT_W);
      for (const line of lines) {
        if (cursorY < minContentY) break;
        page.drawText(line, { x: MARGIN, y: cursorY, size: 8.1, font: fontRegular, color: slateDark });
        cursorY -= 11.4;
      }
      if (cursorY < minContentY) break;
      cursorY -= 3;
    }
    if (cursorY > minContentY + 28) {
      cursorY -= 6;
      page.drawRectangle({
        x: MARGIN,
        y: cursorY - 13,
        width: CONTENT_W,
        height: 14,
        color: lavenderBg,
      });
      page.drawText('HARIRAM MOTORS SHOWROOM POLICY SUMMARY', {
        x: MARGIN + 8,
        y: cursorY - 9,
        size: 7,
        font: fontBold,
        color: lavenderDark,
      });
      cursorY -= 21;
      const summaryRules =
        agreementType === 'PURCHASE'
          ? [
              '1. Broker / Dealership Note: Vehicle is purchased subject to clear title, original RC, and valid KYC verification.',
              '2. Document Cooperation: Seller agrees to sign Form 29/30, NOC (if applicable), and complete Aadhaar/RTO OTP whenever requested.',
              '3. Prior Liabilities: Any traffic e-challan, loan hypothecation, court case, or tax dues before handover belong solely to the Seller.',
              `4. Showroom Hours: ${SHOWROOM.hours}. Queries: ${sanitizeWinAnsi(sharedPhones.phone1)} / ${sanitizeWinAnsi(sharedPhones.phone2)}.`,
            ]
          : BILL_BOOK_RULES.slice(0, 4);
      for (const rule of summaryRules) {
        for (const line of wrapText(rule, fontRegular, 6.95, CONTENT_W - 8)) {
          if (cursorY < minContentY) break;
          page.drawText(line, { x: MARGIN + 4, y: cursorY, size: 6.95, font: fontRegular, color: slateMuted });
          cursorY -= 9.2;
        }
      }
    }
  }

  // ── WITNESS 1 & WITNESS 2 SINGLE VECTOR LINES (Strictly above e-Sign boxes) ──
  const wHalfW = (CONTENT_W - 26) / 2;
  page.drawLine({
    start: { x: MARGIN, y: witnessLineY },
    end: { x: MARGIN + wHalfW, y: witnessLineY },
    thickness: 0.6,
    color: borderCol,
  });
  page.drawText('Witness 1 (Name & Mobile):', {
    x: MARGIN,
    y: witnessLineY + 5,
    size: 7.2,
    font: fontRegular,
    color: slateMuted,
  });
  const w2X = MARGIN + wHalfW + 26;
  page.drawLine({
    start: { x: w2X, y: witnessLineY },
    end: { x: w2X + wHalfW, y: witnessLineY },
    thickness: 0.6,
    color: borderCol,
  });
  page.drawText('Witness 2 (Name & Mobile):', {
    x: w2X,
    y: witnessLineY + 5,
    size: 7.2,
    font: fontRegular,
    color: slateMuted,
  });

  // ── SECTION 5: RESERVED SIGNATURE BOXES (Exact Fixed Coordinates) ──
  page.drawText('SIGNATURES & DIGITAL VERIFICATION', {
    x: MARGIN,
    y: pBox.y + pBox.height + 12,
    size: 7.5,
    font: fontBold,
    color: lavenderDark,
  });

  // Party Signature Box
  page.drawRectangle({
    x: pBox.x,
    y: pBox.y,
    width: pBox.width,
    height: pBox.height,
    color: bgLight,
    borderColor: lavender,
    borderWidth: 1,
  });
  page.drawText(sanitizeWinAnsi(cfg.partySignLabel), {
    x: pBox.x + 8,
    y: pBox.y + pBox.height - 14,
    size: 7.4,
    font: fontBold,
    color: lavenderDark,
  });
  drawCustomerEsignGuide(page, pBox, fontRegular, rgb(0.055, 0.415, 0.295), fontBold, { topReserve: 16 });
  const clampedPartySignName =
    wrapText(`Name: ${sanitizeWinAnsi(partyName || 'Customer')}`, fontRegular, 7.9, pBox.width - 16)[0] ||
    'Name: Customer';
  page.drawText(clampedPartySignName, {
    x: pBox.x + 8,
    y: pBox.y + 8,
    size: 7.9,
    font: fontRegular,
    color: slateDark,
  });

  // Dealer Signature Box
  page.drawRectangle({
    x: dBox.x,
    y: dBox.y,
    width: dBox.width,
    height: dBox.height,
    color: bgLight,
    borderColor: obsidian,
    borderWidth: 1,
  });
  page.drawText('For Hariram Motors (Authorised Signatory)', {
    x: dBox.x + 8,
    y: dBox.y + dBox.height - 14,
    size: 7.4,
    font: fontBold,
    color: obsidian,
  });
  drawDealerSealStamp(page, dBox, fontBold, fontRegular, obsidian, { topReserve: 16 });
  page.drawLine({
    start: { x: dBox.x + 8, y: dBox.y + 20 },
    end: { x: dBox.x + dBox.width - 66, y: dBox.y + 20 },
    thickness: 0.45,
    color: slateMuted,
    opacity: 0.45,
  });
  page.drawText('Authorised Signatory', {
    x: dBox.x + 8,
    y: dBox.y + 24,
    size: 6.1,
    font: fontRegular,
    color: slateMuted,
    opacity: 0.78,
  });
  page.drawText(`Hariram Motors | ${safePlace}`, {
    x: dBox.x + 8,
    y: dBox.y + 8,
    size: 7.9,
    font: fontRegular,
    color: slateDark,
  });

  // ── BOTTOM OBSIDIAN FOOTER STRIP (Tamper-Evident Audit Hash) ──
  const generatedIst = new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const shortRef = sanitizeWinAnsi(agreementId || 'DRAFT').slice(0, 12);
  const hashPayload = JSON.stringify({
    id: String(agreementId || 'DRAFT'),
    type: agreementType,
    partyType,
    partyName: sanitizeWinAnsi(partyName || ''),
    place: safePlace,
    date: dateDisplay,
    reg: sanitizeWinAnsi(vehicle?.registration || ''),
    total: baseAmount,
    paid: paidNum,
    pending: pendingNum,
    docs: [...safeChecklistDocs].sort(),
  });
  const shortHash = crypto
    .createHash('sha256')
    .update(hashPayload)
    .digest('hex')
    .slice(0, 12)
    .toUpperCase();

  page.drawRectangle({
    x: 0,
    y: 0,
    width: A4_WIDTH,
    height: 30,
    color: obsidian,
  });
  page.drawRectangle({
    x: 0,
    y: 30,
    width: A4_WIDTH,
    height: 2,
    color: lavender,
  });
  page.drawText(SHOWROOM.tagline, {
    x: MARGIN,
    y: 11.5,
    size: 7.4,
    font: fontBold,
    color: gold,
  });
  const footerMeta = sanitizeWinAnsi(
    `Ref: ${shortRef} | ${agreementType} | SHA256: ${shortHash} | ${generatedIst} IST | System-Verified`
  );
  page.drawText(footerMeta, {
    x: A4_WIDTH - MARGIN - fontRegular.widthOfTextAtSize(footerMeta, 6.7),
    y: 11.5,
    size: 6.7,
    font: fontRegular,
    color: rgb(0.82, 0.85, 0.91),
  });

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}
