import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import QRCode from 'qrcode';

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const MARGIN = 40;

/**
 * Fixed PDF coordinates (bottom-left origin, PDF points) reserved for e-Sign APIs.
 * Page is 1-indexed for ASP/ESP providers like Leegality & Signzy.
 */
export const SIGNATURE_COORDINATES = {
  party: { page: 1, x: 42, y: 62, width: 230, height: 68 },
  dealer: { page: 1, x: 323, y: 62, width: 230, height: 68 },
};

const ALL_DOCS = [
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

function formatRs(amount) {
  const num = Number(amount || 0);
  if (!Number.isFinite(num)) return 'Rs. 0';
  return `Rs. ${Math.round(num).toLocaleString('en-IN')}`;
}

function formatDate(d) {
  if (!d) return new Date().toLocaleDateString('en-GB');
  const parsed = new Date(d);
  if (Number.isNaN(parsed.getTime())) return new Date().toLocaleDateString('en-GB');
  return parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function wrapText(text, font, fontSize, maxWidth) {
  const words = sanitizeWinAnsi(text).split(' ');
  const lines = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

const AGREEMENT_CONFIG = {
  PURCHASE: {
    title: 'VEHICLE PURCHASE AGREEMENT',
    subtitle: 'Digital Purchase & Seller Declaration Record',
    partyRoleLabel: 'Seller Details',
    partySignLabel: 'Seller Signature (Aadhaar e-Sign)',
    clauses: [
      '1. The Seller confirms being the lawful owner of the above-described vehicle and declares that the vehicle is free from any undisclosed hypothecation, court attachment, theft record, or pending legal dispute.',
      '2. All pending traffic e-challans, taxes, or liabilities prior to the purchase date and time remain the responsibility of the Seller unless explicitly adjusted in the agreed purchase price.',
      '3. The Seller has handed over the marked vehicle documents and agrees to cooperate fully (including RTO Form 29/30 & OTP verification) for smooth ownership transfer.',
      '4. Payment received as recorded above constitutes valid settlement towards the purchase consideration of the vehicle.',
    ],
  },
  SALE: {
    title: 'VEHICLE SALE & DELIVERY AGREEMENT',
    subtitle: 'Digital Sale Receipt & Buyer Delivery Confirmation',
    partyRoleLabel: 'Buyer Details',
    partySignLabel: 'Buyer Signature (Aadhaar e-Sign)',
    clauses: [
      '1. The Buyer has thoroughly inspected, test-driven, and verified the physical condition, odometer, engine, and documents of the vehicle prior to taking delivery.',
      '2. From the exact date and time of vehicle delivery, all risks, accidents, third-party liabilities, traffic challans, and insurance/RTO responsibilities rest solely with the Buyer.',
      '3. Ownership transfer (RTO RC transfer) shall be completed promptly with mutual cooperation. Any pending balance/loan disbursement recorded above remains payable as agreed.',
      '4. Vehicle is sold on an as-is-where-is basis unless covered by a separately issued written warranty certificate.',
    ],
  },
  BOOKING_TOKEN: {
    title: 'ADVANCE BOOKING TOKEN RECEIPT',
    subtitle: 'Vehicle Reservation & Agreed Deal Terms',
    partyRoleLabel: 'Booking Customer Details',
    partySignLabel: 'Customer Signature (Aadhaar e-Sign)',
    clauses: [
      '1. Hariram Motors acknowledges receipt of the Booking Token amount listed above to reserve the specified vehicle at the agreed deal price.',
      '2. The balance amount must be settled within the mutually agreed delivery window (typically 7 days) to complete full vehicle delivery and documentation.',
      '3. If the Buyer cancels or fails to complete full payment within the agreed period, the booking token may be forfeited as per dealership policy unless mutually extended in writing.',
      '4. This receipt is digitally recorded in Hariram Motors Accounting and confirmed via registered mobile notification.',
    ],
  },
};

/**
 * Generates an A4 PDF agreement buffer for PURCHASE, SALE, or BOOKING_TOKEN.
 */
export async function generateAgreementPdfBuffer({
  agreementId,
  agreementType = 'SALE',
  partyType = 'CUSTOMER',
  dealDate,
  partyName,
  partyMobile,
  vehicle = {},
  financials = {},
  checklistDocs = [],
  uploadedDocsCount = 0,
}) {
  const cfg = AGREEMENT_CONFIG[agreementType] || AGREEMENT_CONFIG.SALE;
  const safeChecklistDocs = Array.isArray(checklistDocs) ? checklistDocs : [];

  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const navy = rgb(0.05, 0.29, 0.41); // #0D4A68
  const teal = rgb(0.08, 0.43, 0.59); // #156E96
  const gold = rgb(0.95, 0.72, 0.02); // #F2B705
  const slateDark = rgb(0.06, 0.09, 0.16);
  const slateMuted = rgb(0.39, 0.45, 0.55);
  const borderCol = rgb(0.8, 0.84, 0.88);
  const bgLight = rgb(0.97, 0.98, 0.99);
  const greenCol = rgb(0.08, 0.5, 0.24);
  const white = rgb(1, 1, 1);

  // Outer A4 Frame Border
  page.drawRectangle({
    x: 18,
    y: 42,
    width: A4_WIDTH - 36,
    height: A4_HEIGHT - 140,
    borderColor: rgb(0.88, 0.91, 0.95),
    borderWidth: 0.75,
  });

  // Header Banner
  page.drawRectangle({
    x: 0,
    y: A4_HEIGHT - 86,
    width: A4_WIDTH,
    height: 86,
    color: navy,
  });
  page.drawRectangle({
    x: 0,
    y: A4_HEIGHT - 90,
    width: A4_WIDTH,
    height: 4,
    color: gold,
  });

  page.drawText('HARIRAM MOTORS', {
    x: MARGIN,
    y: A4_HEIGHT - 36,
    size: 20,
    font: fontBold,
    color: white,
  });
  page.drawText('Certified Pre-Owned Cars | Simada Canal, BRTS Rd, Surat, Gujarat 395006', {
    x: MARGIN,
    y: A4_HEIGHT - 54,
    size: 8.5,
    font: fontRegular,
    color: rgb(0.85, 0.92, 0.96),
  });
  page.drawText(`Doc Ref: ${sanitizeWinAnsi(agreementId).slice(0, 18)}`, {
    x: MARGIN,
    y: A4_HEIGHT - 70,
    size: 8.5,
    font: fontRegular,
    color: gold,
  });

  const rightHeaderX = A4_WIDTH - MARGIN - 60;
  const dateStr = `Date: ${formatDate(dealDate)}`;
  const dateW = fontBold.widthOfTextAtSize(dateStr, 9.5);
  page.drawText(dateStr, {
    x: rightHeaderX - dateW,
    y: A4_HEIGHT - 36,
    size: 9.5,
    font: fontBold,
    color: white,
  });
  const modeStr = `Mode: ${partyType === 'DEALER' ? 'Dealer Trade' : 'Retail Customer'}`;
  const modeW = fontRegular.widthOfTextAtSize(modeStr, 8.5);
  page.drawText(modeStr, {
    x: rightHeaderX - modeW,
    y: A4_HEIGHT - 52,
    size: 8.5,
    font: fontRegular,
    color: rgb(0.85, 0.92, 0.96),
  });

  // Compact Verification QR Code Stamp (strictly non-PII metadata: no phones/prices/IDs)
  try {
    const shortId = sanitizeWinAnsi(agreementId || 'DRAFT').slice(0, 12);
    const qrReg = sanitizeWinAnsi((vehicle.registration || 'UNREG').toUpperCase());
    const isoDate = (() => {
      const parsed = dealDate ? new Date(dealDate) : new Date();
      return Number.isNaN(parsed.getTime()) ? new Date().toISOString().slice(0, 10) : parsed.toISOString().slice(0, 10);
    })();
    const qrPayload = `HM-AGREE | ${shortId} | ${qrReg} | ${agreementType} | ${isoDate}`;
    const qrPngBuffer = await QRCode.toBuffer(qrPayload, {
      type: 'png',
      width: 140,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0D4A68', light: '#FFFFFF' },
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
      borderColor: gold,
      borderWidth: 0.9,
    });
    page.drawImage(qrImage, {
      x: qrX,
      y: qrY,
      width: qrSize,
      height: qrSize,
    });
  } catch {
    // Non-fatal fallback if QR rendering fails
  }

  // Document Title Strip
  let cursorY = A4_HEIGHT - 122;
  const titleW = fontBold.widthOfTextAtSize(cfg.title, 15);
  page.drawText(cfg.title, {
    x: (A4_WIDTH - titleW) / 2,
    y: cursorY,
    size: 15,
    font: fontBold,
    color: navy,
  });
  cursorY -= 15;
  const subW = fontRegular.widthOfTextAtSize(cfg.subtitle, 9.5);
  page.drawText(cfg.subtitle, {
    x: (A4_WIDTH - subW) / 2,
    y: cursorY,
    size: 9.5,
    font: fontRegular,
    color: slateMuted,
  });
  page.drawLine({
    start: { x: MARGIN + 80, y: cursorY - 7 },
    end: { x: A4_WIDTH - MARGIN - 80, y: cursorY - 7 },
    thickness: 1.2,
    color: gold,
  });

  // Section 1: Two-Column Party & Vehicle Box
  cursorY -= 20;
  const boxHeight = 104;
  const colGap = 14;
  const colW = (A4_WIDTH - MARGIN * 2 - colGap) / 2;

  // Left box: Party (wrap long names safely inside box)
  page.drawRectangle({
    x: MARGIN,
    y: cursorY - boxHeight,
    width: colW,
    height: boxHeight,
    color: bgLight,
    borderColor: borderCol,
    borderWidth: 1,
  });
  page.drawText(sanitizeWinAnsi(cfg.partyRoleLabel).toUpperCase(), {
    x: MARGIN + 12,
    y: cursorY - 16,
    size: 8.5,
    font: fontBold,
    color: teal,
  });
  const partyNameLines = wrapText(`Name: ${sanitizeWinAnsi(partyName || 'N/A')}`, fontBold, 9.5, colW - 24).slice(0, 2);
  let leftTextY = cursorY - 32;
  for (const line of partyNameLines) {
    page.drawText(line, {
      x: MARGIN + 12,
      y: leftTextY,
      size: 9.5,
      font: fontBold,
      color: slateDark,
    });
    leftTextY -= 12;
  }
  page.drawText(`Mobile: ${sanitizeWinAnsi(partyMobile || 'Not Provided')}`, {
    x: MARGIN + 12,
    y: Math.min(leftTextY - 2, cursorY - 56),
    size: 9,
    font: fontRegular,
    color: slateDark,
  });
  page.drawText(`Party Type: ${partyType === 'DEALER' ? 'Dealer / Broker' : 'Individual Customer'}`, {
    x: MARGIN + 12,
    y: cursorY - 76,
    size: 8.5,
    font: fontRegular,
    color: slateMuted,
  });
  page.drawText(`Deal Date: ${formatDate(dealDate)}`, {
    x: MARGIN + 12,
    y: cursorY - 91,
    size: 8.5,
    font: fontRegular,
    color: slateMuted,
  });

  // Right box: Vehicle (wrap long make/model safely inside box)
  const rightBoxX = MARGIN + colW + colGap;
  page.drawRectangle({
    x: rightBoxX,
    y: cursorY - boxHeight,
    width: colW,
    height: boxHeight,
    color: bgLight,
    borderColor: borderCol,
    borderWidth: 1,
  });
  page.drawText('VEHICLE DETAILS', {
    x: rightBoxX + 12,
    y: cursorY - 16,
    size: 8.5,
    font: fontBold,
    color: teal,
  });
  const vehicleTitleLines = wrapText(
    sanitizeWinAnsi(`${vehicle.make || ''} ${vehicle.model || ''}`.trim() || 'Vehicle'),
    fontBold,
    10,
    colW - 24
  ).slice(0, 2);
  let rightTextY = cursorY - 32;
  for (const line of vehicleTitleLines) {
    page.drawText(line, {
      x: rightBoxX + 12,
      y: rightTextY,
      size: 10,
      font: fontBold,
      color: slateDark,
    });
    rightTextY -= 12;
  }
  page.drawText(
    `Reg. No: ${sanitizeWinAnsi((vehicle.registration || 'UNREGISTERED').toUpperCase())}`,
    {
      x: rightBoxX + 12,
      y: Math.min(rightTextY - 2, cursorY - 56),
      size: 9.5,
      font: fontBold,
      color: navy,
    }
  );
  page.drawText(`Model Year: ${vehicle.year ? String(vehicle.year) : 'N/A'}`, {
    x: rightBoxX + 12,
    y: cursorY - 76,
    size: 8.5,
    font: fontRegular,
    color: slateMuted,
  });
  page.drawText(`Ref ID: ${sanitizeWinAnsi(vehicle.id || '').slice(0, 18)}`, {
    x: rightBoxX + 12,
    y: cursorY - 91,
    size: 8.5,
    font: fontRegular,
    color: slateMuted,
  });

  // Section 2: Financial Summary
  cursorY -= boxHeight + 18;
  const finBoxH = 74;
  page.drawRectangle({
    x: MARGIN,
    y: cursorY - finBoxH,
    width: A4_WIDTH - MARGIN * 2,
    height: finBoxH,
    color: rgb(0.95, 0.98, 1),
    borderColor: teal,
    borderWidth: 1,
  });
  page.drawText('FINANCIAL & PAYMENT SUMMARY', {
    x: MARGIN + 12,
    y: cursorY - 17,
    size: 8.5,
    font: fontBold,
    color: teal,
  });

  const finCols = [];
  if (agreementType === 'PURCHASE') {
    finCols.push(
      { label: 'Agreed Purchase Price', value: formatRs(financials.totalAmount) },
      { label: 'Amount Paid', value: formatRs(financials.paidAmount) },
      { label: 'Pending Payable', value: formatRs(financials.pendingAmount) }
    );
  } else if (agreementType === 'BOOKING_TOKEN') {
    finCols.push(
      { label: 'Agreed Vehicle Price', value: financials.agreedSalePrice ? formatRs(financials.agreedSalePrice) : 'To Be Finalized' },
      { label: 'Booking Token Received', value: formatRs(financials.paidAmount) },
      { label: 'Balance on Delivery', value: formatRs(financials.pendingAmount) }
    );
  } else {
    finCols.push(
      { label: 'Agreed Sale Price', value: formatRs(financials.totalAmount) },
      { label: 'Received (Down + Token)', value: formatRs(financials.paidAmount) },
      { label: 'Pending / Loan Balance', value: formatRs(financials.pendingAmount) }
    );
  }

  const finColW = (A4_WIDTH - MARGIN * 2 - 24) / 3;
  finCols.forEach((fc, idx) => {
    const fx = MARGIN + 12 + idx * finColW;
    if (idx > 0) {
      page.drawLine({
        start: { x: fx - 8, y: cursorY - 26 },
        end: { x: fx - 8, y: cursorY - finBoxH + 8 },
        thickness: 0.6,
        color: borderCol,
      });
    }
    page.drawText(sanitizeWinAnsi(fc.label), {
      x: fx,
      y: cursorY - 36,
      size: 8.5,
      font: fontRegular,
      color: slateMuted,
    });
    page.drawText(sanitizeWinAnsi(fc.value), {
      x: fx,
      y: cursorY - 56,
      size: 12,
      font: fontBold,
      color: idx === 0 ? navy : slateDark,
    });
  });

  // Section 3: Two-Column Document Handover Checklist
  cursorY -= finBoxH + 16;
  const docBoxH = 92;
  page.drawRectangle({
    x: MARGIN,
    y: cursorY - docBoxH,
    width: A4_WIDTH - MARGIN * 2,
    height: docBoxH,
    color: white,
    borderColor: borderCol,
    borderWidth: 1,
  });
  page.drawRectangle({
    x: MARGIN,
    y: cursorY - 24,
    width: A4_WIDTH - MARGIN * 2,
    height: 24,
    color: bgLight,
    borderColor: borderCol,
    borderWidth: 0.6,
  });
  page.drawText(
    `DOCUMENT HANDOVER CHECKLIST (TAKEN / GIVEN · ${safeChecklistDocs.length}/${ALL_DOCS.length} Checked | ${uploadedDocsCount} Cloud Files)`,
    {
      x: MARGIN + 12,
      y: cursorY - 15,
      size: 8.2,
      font: fontBold,
      color: teal,
    }
  );

  const normalizedChecked = new Set(safeChecklistDocs.map((d) => String(d).toLowerCase()));
  const docColW = (A4_WIDTH - MARGIN * 2 - 24) / 2;
  page.drawLine({
    start: { x: MARGIN + 12 + docColW - 6, y: cursorY - 28 },
    end: { x: MARGIN + 12 + docColW - 6, y: cursorY - docBoxH + 6 },
    thickness: 0.5,
    color: borderCol,
  });

  ALL_DOCS.forEach((docName, idx) => {
    const col = idx < 4 ? 0 : 1;
    const row = idx < 4 ? idx : idx - 4;
    const dx = MARGIN + 14 + col * docColW;
    const dy = cursorY - 38 - row * 15;
    const isChecked = normalizedChecked.has(docName.toLowerCase());

    page.drawText(isChecked ? `[YES] ${docName} - Received/Verified` : `[  ] ${docName} - Pending`, {
      x: dx,
      y: dy,
      size: 8.5,
      font: isChecked ? fontBold : fontRegular,
      color: isChecked ? greenCol : slateMuted,
    });
  });

  // Section 4: Legal Terms & Declarations
  cursorY -= docBoxH + 18;
  page.drawText('TERMS, DECLARATIONS & ACKNOWLEDGEMENT', {
    x: MARGIN,
    y: cursorY,
    size: 9,
    font: fontBold,
    color: navy,
  });
  cursorY -= 14;

  const pBox = SIGNATURE_COORDINATES.party;
  const dBox = SIGNATURE_COORDINATES.dealer;
  const minClauseY = pBox.y + pBox.height + 32;

  for (const clause of cfg.clauses) {
    const lines = wrapText(clause, fontRegular, 8.7, A4_WIDTH - MARGIN * 2);
    for (const line of lines) {
      if (cursorY < minClauseY) break;
      page.drawText(line, {
        x: MARGIN,
        y: cursorY,
        size: 8.7,
        font: fontRegular,
        color: slateDark,
      });
      cursorY -= 12.5;
    }
    if (cursorY < minClauseY) break;
    cursorY -= 3;
  }

  // Section 5: Reserved Signature Boxes (Fixed Bottom Coordinates)

  page.drawText('SIGNATURES & DIGITAL VERIFICATION', {
    x: MARGIN,
    y: pBox.y + pBox.height + 16,
    size: 8.5,
    font: fontBold,
    color: teal,
  });

  // Party Signature Box
  page.drawRectangle({
    x: pBox.x,
    y: pBox.y,
    width: pBox.width,
    height: pBox.height,
    color: bgLight,
    borderColor: borderCol,
    borderWidth: 1,
  });
  page.drawText(sanitizeWinAnsi(cfg.partySignLabel), {
    x: pBox.x + 8,
    y: pBox.y + pBox.height - 14,
    size: 7.5,
    font: fontBold,
    color: slateMuted,
  });
  const clampedPartySignName =
    wrapText(`Name: ${sanitizeWinAnsi(partyName || 'Customer')}`, fontRegular, 8, pBox.width - 16)[0] ||
    'Name: Customer';
  page.drawText(clampedPartySignName, {
    x: pBox.x + 8,
    y: pBox.y + 8,
    size: 8,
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
    borderColor: borderCol,
    borderWidth: 1,
  });
  page.drawText('For Hariram Motors (Authorised Signatory)', {
    x: dBox.x + 8,
    y: dBox.y + dBox.height - 14,
    size: 7.5,
    font: fontBold,
    color: slateMuted,
  });
  page.drawText('Hariram Motors | Surat, Gujarat', {
    x: dBox.x + 8,
    y: dBox.y + 8,
    size: 8,
    font: fontRegular,
    color: slateDark,
  });

  // Bottom Footer Strip
  const generatedIst = new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const shortRef = sanitizeWinAnsi(agreementId || 'DRAFT').slice(0, 14);
  page.drawRectangle({
    x: 0,
    y: 0,
    width: A4_WIDTH,
    height: 32,
    color: navy,
  });
  page.drawText(
    sanitizeWinAnsi(`Hariram Motors Deal Desk | Ref: ${shortRef} | Generated: ${generatedIst} IST | System-Verified`),
    {
      x: MARGIN,
      y: 12,
      size: 7.8,
      font: fontRegular,
      color: rgb(0.85, 0.92, 0.96),
    }
  );

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}
