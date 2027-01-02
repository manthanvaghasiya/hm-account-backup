import crypto from 'crypto';

// One single car-document PDF, always in Hariram Motors RTO sequence:
// RC Front + Back (same A4 page when both present), then RC Book,
// Insurance, Bank NOC / NOC, Seller Aadhaar Front + Back (same A4 page),
// PAN Card, TTO, Buyer Aadhaar Front + Back (same A4 page), Buyer PAN,
// and Other documents last.
//
// Includes canonical alias normalization so labels from DocumentUploader
// (`Aadhaar Front`, `Aadhaar Back`, `Aadhar Card`, `NOC`, `TTO`, `Other`)
// are NEVER silently dropped.
export const CAR_DOC_ORDER = [
  'RC Front',
  'RC Back',
  'RC Book',
  'Insurance',
  'Bank NOC',
  'Aadhaar Card Front',
  'Aadhaar Card',
  'Aadhaar Card Back',
  'PAN Card',
  'TTO',
  'Buyer Aadhaar Card Front',
  'Buyer Aadhaar Card',
  'Buyer Aadhaar Card Back',
  'Buyer PAN Card',
  'Other Document',
  'Other Document 2',
];

const DOC_LABEL_ALIASES = {
  'rc front': 'RC Front',
  'rc book front': 'RC Front',
  'rc back': 'RC Back',
  'rc book back': 'RC Back',
  'rc book': 'RC Book',
  'rc': 'RC Book',
  'insurance': 'Insurance',
  'bank noc': 'Bank NOC',
  'noc': 'Bank NOC',
  'aadhaar front': 'Aadhaar Card Front',
  'aadhar front': 'Aadhaar Card Front',
  'aadhaar card front': 'Aadhaar Card Front',
  'aadhar card front': 'Aadhaar Card Front',
  'aadhaar card': 'Aadhaar Card',
  'aadhar card': 'Aadhaar Card',
  'aadhaar back': 'Aadhaar Card Back',
  'aadhar back': 'Aadhaar Card Back',
  'aadhaar card back': 'Aadhaar Card Back',
  'aadhar card back': 'Aadhaar Card Back',
  'pan card': 'PAN Card',
  'pan': 'PAN Card',
  'tto': 'TTO',
  'buyer aadhaar front': 'Buyer Aadhaar Card Front',
  'buyer aadhar front': 'Buyer Aadhaar Card Front',
  'buyer aadhaar card front': 'Buyer Aadhaar Card Front',
  'buyer aadhaar card': 'Buyer Aadhaar Card',
  'buyer aadhar card': 'Buyer Aadhaar Card',
  'buyer aadhaar back': 'Buyer Aadhaar Card Back',
  'buyer aadhar back': 'Buyer Aadhaar Card Back',
  'buyer aadhaar card back': 'Buyer Aadhaar Card Back',
  'buyer pan card': 'Buyer PAN Card',
  'buyer pan': 'Buyer PAN Card',
  'other': 'Other Document',
  'other document': 'Other Document',
  'other document 2': 'Other Document 2',
};

export function normalizeDocLabel(rawLabel) {
  const key = String(rawLabel || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return DOC_LABEL_ALIASES[key] || (CAR_DOC_ORDER.includes(rawLabel) ? rawLabel : 'Other Document');
}

export function getDocSortRank(rawLabel) {
  const canonical = normalizeDocLabel(rawLabel);
  const idx = CAR_DOC_ORDER.indexOf(canonical);
  return idx >= 0 ? idx : CAR_DOC_ORDER.length;
}

const FRONT_BACK_PAIRS = [
  ['RC Front', 'RC Back', 'RC Book (Front & Back)'],
  ['Aadhaar Card Front', 'Aadhaar Card Back', 'Aadhaar Card (Front & Back)'],
  ['Buyer Aadhaar Card Front', 'Buyer Aadhaar Card Back', 'Buyer Aadhaar Card (Front & Back)'],
];

export function docContentHash(dataUrl) {
  const base64 = String(dataUrl || '').split(',')[1] || '';
  return crypto.createHash('sha256').update(Buffer.from(base64, 'base64')).digest('hex').slice(0, 16);
}

export function docMarker(label, dataUrl) {
  return `doc:${label.replace(/ /g, '-')}:${docContentHash(dataUrl)}`;
}

// Dedupe + sequence in one pass:
// - normalizes DocumentUploader labels to CAR_DOC_ORDER so none are dropped;
// - same label uploaded again replaces its old page (last wins);
// - identical photo bytes under two labels keep only the earlier label;
// - result is always returned in CAR_DOC_ORDER.
export function dedupeAndOrderDocEntries(entries) {
  const byLabel = new Map();
  const extraOthers = [];
  for (const [rawLabel, dataUrl] of entries || []) {
    if (!dataUrl) continue;
    const label = normalizeDocLabel(rawLabel);
    if (label === 'Other Document' && byLabel.has('Other Document')) {
      if (!byLabel.has('Other Document 2')) {
        byLabel.set('Other Document 2', dataUrl);
      } else {
        // Keep ALL 3rd+ misc documents instead of silently overwriting earlier pages!
        extraOthers.push([String(rawLabel || `Other Document ${extraOthers.length + 3}`).trim() || `Other Document ${extraOthers.length + 3}`, dataUrl]);
      }
    } else if (CAR_DOC_ORDER.includes(label)) {
      byLabel.set(label, dataUrl);
    } else {
      extraOthers.push([String(rawLabel || 'Other Document').trim() || 'Other Document', dataUrl]);
    }
  }
  // Front/back upgrade: a new Front replaces the legacy single Aadhaar
  // page instead of doubling it.
  if (byLabel.has('Aadhaar Card Front')) byLabel.delete('Aadhaar Card');
  if (byLabel.has('Buyer Aadhaar Card Front')) byLabel.delete('Buyer Aadhaar Card');

  const seenHashes = new Set();
  const ordered = [];
  for (const label of CAR_DOC_ORDER) {
    if (!byLabel.has(label)) continue;
    const dataUrl = byLabel.get(label);
    const hash = docContentHash(dataUrl);
    if (seenHashes.has(hash)) continue;
    seenHashes.add(hash);
    ordered.push([label, dataUrl]);
  }
  for (const [label, dataUrl] of extraOthers) {
    const hash = docContentHash(dataUrl);
    if (seenHashes.has(hash)) continue;
    seenHashes.add(hash);
    ordered.push([label, dataUrl]);
  }
  return ordered;
}

function drawFitImage(doc, dataUrl, boxX, boxY, boxW, boxH) {
  const format = String(dataUrl).startsWith('data:image/png') ? 'PNG' : 'JPEG';
  const props = doc.getImageProperties(dataUrl);
  const scale = Math.min(boxW / props.width, boxH / props.height);
  const w = props.width * scale;
  const h = props.height * scale;
  doc.addImage(dataUrl, format, boxX + (boxW - w) / 2, boxY + (boxH - h) / 2, w, h);
}

/**
 * Builds a single A4 PDF in exact RTO sequence.
 * When both Front & Back exist for RC Book or Aadhaar Card, they are
 * placed neatly on ONE A4 page (top = Front, bottom = Back) with crisp
 * borders and zero clipping.
 */
export async function combineCarDocPdf(entries, reg = '') {
  const ordered = dedupeAndOrderDocEntries(entries);
  if (ordered.length === 0) {
    throw new Error('No valid document photos to combine into PDF.');
  }
  const byLabel = new Map(ordered);
  const consumed = new Set();
  const pages = [];

  for (const [label, dataUrl] of ordered) {
    if (consumed.has(label)) continue;
    const pair = FRONT_BACK_PAIRS.find(([front, back]) => front === label && byLabel.has(back));
    if (pair) {
      const [frontLabel, backLabel, title] = pair;
      consumed.add(frontLabel);
      consumed.add(backLabel);
      pages.push({ kind: 'PAIR', title, frontLabel, frontUrl: byLabel.get(frontLabel), backLabel, backUrl: byLabel.get(backLabel) });
    } else {
      consumed.add(label);
      pages.push({ kind: 'SINGLE', label, dataUrl });
    }
  }

  const mod = await import('jspdf');
  const jsPDF = mod.jsPDF || mod.default;
  const doc = new jsPDF('portrait', 'mm', 'a4');
  doc.setProperties({
    title: `Hariram Motors car documents ${reg}`.trim(),
    keywords: ordered.map(([label, dataUrl]) => docMarker(label, dataUrl)).join(' '),
  });

  const totalPages = pages.length;
  pages.forEach((page, i) => {
    if (i) doc.addPage();

    // Luxury Obsidian Header Band + Royal Violet Accent Rule (matches Complete RTO Dossier)
    doc.setFillColor(11, 15, 23);
    doc.rect(0, 0, 210, 20, 'F');
    doc.setFillColor(109, 79, 196);
    doc.rect(0, 20, 210, 1.2, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(255, 255, 255);
    const header = page.kind === 'PAIR' ? page.title : page.label;
    doc.text(header.toUpperCase(), 12, 9.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(167, 148, 235);
    doc.text('HARIRAM MOTORS  ·  VERIFIED VEHICLE DOCUMENT SCAN', 12, 15.5);

    if (reg) {
      doc.setFillColor(21, 27, 42);
      doc.setDrawColor(167, 148, 235);
      doc.setLineWidth(0.3);
      doc.roundedRect(156, 5.2, 42, 9.5, 2, 2, 'FD');
      doc.setFont('courier', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(255, 255, 255);
      doc.text(String(reg).toUpperCase(), 177, 11.3, { align: 'center' });
    }

    if (page.kind === 'PAIR') {
      // Top card: Front
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(218, 224, 232);
      doc.setLineWidth(0.35);
      doc.roundedRect(12, 26, 186, 122, 3, 3, 'FD');
      doc.setFillColor(243, 240, 252);
      doc.roundedRect(16, 30, 18, 6, 1.5, 1.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(109, 79, 196);
      doc.text('FRONT', 25, 34.2, { align: 'center' });
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(page.frontLabel.toUpperCase(), 38, 34.4);
      drawFitImage(doc, page.frontUrl, 16, 39, 178, 105);

      // Subtle dashed divider
      doc.setDrawColor(203, 213, 225);
      doc.setLineDashPattern([2, 2], 0);
      doc.line(16, 152.5, 194, 152.5);
      doc.setLineDashPattern([], 0);

      // Bottom card: Back
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(218, 224, 232);
      doc.roundedRect(12, 157, 186, 122, 3, 3, 'FD');
      doc.setFillColor(243, 240, 252);
      doc.roundedRect(16, 161, 18, 6, 1.5, 1.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(109, 79, 196);
      doc.text('BACK', 25, 165.2, { align: 'center' });
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(page.backLabel.toUpperCase(), 38, 165.4);
      drawFitImage(doc, page.backUrl, 16, 170, 178, 105);
    } else {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(218, 224, 232);
      doc.setLineWidth(0.35);
      doc.roundedRect(12, 27, 186, 252, 3, 3, 'FD');
      drawFitImage(doc, page.dataUrl, 16, 32, 178, 242);
    }

    // Matching Obsidian Footer Bar
    doc.setFillColor(109, 79, 196);
    doc.rect(0, 286.5, 210, 0.7, 'F');
    doc.setFillColor(11, 15, 23);
    doc.rect(0, 287.2, 210, 9.8, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(191, 201, 222);
    doc.text(`Hariram Motors  ·  Simada Canal, BRTS Rd, Surat${reg ? `  ·  ${String(reg).toUpperCase()}` : ''}`, 12, 293.3);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(167, 148, 235);
    doc.text(`Page ${i + 1} of ${totalPages}`, 198, 293.3, { align: 'right' });
  });
  return Buffer.from(doc.output('arraybuffer'));
}

// Extract labelled JPEG pages from a combined PDF generated by
// combineCarDocPdf(): page labels are plain text "(RC Front) Tj"
// (older sell pages: "(Buyer Aadhaar Card - GJ05XX0001) Tj") and each
// photo is an embedded DCTDecode (JPEG) stream, in the same order.
// Duplicate labels / identical photos already inside the PDF are
// collapsed here, so re-saving cleans doubles instead of keeping
// them. Returns [[label, dataUrl], ...] in sequence, or null when
// the PDF is not one of ours / cannot be mapped safely.
export function extractCarDocPages(buffer) {
  try {
    if (!buffer || buffer.subarray(0, 4).toString() !== '%PDF') return null;
    const text = buffer.toString('latin1');
    const labelRe = new RegExp(`\\((${CAR_DOC_ORDER.join('|')})(?: - [A-Z0-9-]+)?\\)\\s*Tj`, 'g');
    const labels = [...text.matchAll(labelRe)].map((m) => m[1]);
    const images = [];
    let idx = 0;
    while (true) {
      const start = text.indexOf('stream', idx);
      if (start === -1) break;
      const dict = text.slice(Math.max(0, start - 400), start);
      let dataStart = start + 'stream'.length;
      if (text[dataStart] === '\r') dataStart += 1;
      if (text[dataStart] === '\n') dataStart += 1;
      const end = text.indexOf('endstream', dataStart);
      if (end === -1) break;
      if (dict.includes('DCTDecode')) {
        let dataEnd = end;
        while (dataEnd > dataStart && (buffer[dataEnd - 1] === 0x0a || buffer[dataEnd - 1] === 0x0d)) dataEnd -= 1;
        const jpeg = buffer.subarray(dataStart, dataEnd);
        if (jpeg.length > 100 && jpeg[0] === 0xff && jpeg[1] === 0xd8 &&
            jpeg[jpeg.length - 2] === 0xff && jpeg[jpeg.length - 1] === 0xd9) {
          images.push(`data:image/jpeg;base64,${jpeg.toString('base64')}`);
        }
      }
      idx = end + 'endstream'.length;
    }
    if (!labels.length || labels.length !== images.length) return null;
    return dedupeAndOrderDocEntries(labels.map((label, i) => [label, images[i]]));
  } catch {
    return null;
  }
}
