// Pure, zero-dependency parser for extracting a clean Indian postal address
// from Aadhaar Back / Aadhaar Front / RC Book OCR text.
// STRICT PRIVACY: strips ALL 12-digit Aadhaar numbers, 16-digit VIDs, phones,
// DOBs, and UIDAI boilerplate before returning any string.

const INDIAN_STATES_RE =
  /\b(GUJARAT|MAHARASHTRA|RAJASTHAN|MADHYA\s+PRADESH|UTTAR\s+PRADESH|DELHI|KARNATAKA|TAMIL\s+NADU|KERALA|PUNJAB|HARYANA|WEST\s+BENGAL|BIHAR|ODISHA|TELANGANA|ANDHRA\s+PRADESH|ASSAM|JHARKHAND|CHHATTISGARH|UTTARAKHAND|HIMACHAL\s+PRADESH|JAMMU|KASHMIR|GOA|SURAT|AHMEDABAD|VADODARA|RAJKOT|BHAVNAGAR|JAMNAGAR|GANDHINAGAR|JUNAGARH|NAVSARI|VALSAD|BHARUCH|ANAND|MEHSANA|MORBI|AMRELI|VAPI|BARDOLI)\b/i;

const NOISE_LINE_RE =
  /\b(unique\s+identification|authority\s+of\s+india|government\s+of\s+india|govt\.?\s+of\s+india|uidai\.gov\.in|help@uidai|www\.uidai|mera\s+aadhaar|meri\s+pehchan|enrolment|enrollment|download\s+date|issue\s+date|year\s+of\s+birth|yob|dob|date\s+of\s+birth|male|female|transgender|vid\s*:?|aadhaar|adhar|signature\s*:|authorised\s+sign|qr\s+code|income\s+tax|permanent\s+account|validity|registration\s+authority|regn\.?\s*no|chassis|engine|cubic\s+cap|seating|fuel\s*:|colour\s*:|color\s*:|maker\s*:|model\s*:|body\s+type|wheel\s+base|emission|norms|fitness|insurance\s*:|hypothecation|financier)\b/i;

const ADDRESS_ANCHOR_RE =
  /(?:\b(?:permanent\s+address|present\s+address|address\s*[:;\-.]?|addr\s*[:;\-.]?|add\s*[:;\-.])|પતા\s*[:;\-.]?)\s*/i;

const CARE_OF_RE = /\b(?:C\s*\/\s*O|S\s*\/\s*O|D\s*\/\s*O|W\s*\/\s*O|R\s*\/\s*O|CIO|SIO|DIO|WIO)\s*[:;\-.]?\s*/i;

const PIN_RE = /\b([1-9]\d{2})\s?(\d{3})\b/;

/**
 * Removes any 12-digit Aadhaar, 16-digit VID, or 10-digit mobile number from OCR text.
 */
export function scrubGovIdsFromAddress(input) {
  return String(input || '')
    // 16-digit VID (spaced or continuous)
    .replace(/\b\d{4}[\s\-]?\d{4}[\s\-]?\d{4}[\s\-]?\d{4}\b/g, ' ')
    // 12-digit Aadhaar (spaced or continuous)
    .replace(/\b\d{4}[\s\-]?\d{4}[\s\-]?\d{4}\b/g, ' ')
    // 10-digit mobile numbers
    .replace(/\b[6-9]\d{9}\b/g, ' ')
    // UIDAI toll-free helpline
    .replace(/\b1947\b/g, ' ')
    // Emails / URLs
    .replace(/\S+@\S+/g, ' ')
    .replace(/https?:\/\/\S+|www\.\S+/gi, ' ');
}

function cleanSegment(line) {
  return scrubGovIdsFromAddress(line)
    // Fix common OCR reads of S/O, C/O, D/O, W/O
    .replace(/\b([CSDW])\s*\/\s*0\b/gi, '$1/O')
    .replace(/[|¦~`^*_+=<>\\[\]{}]/g, ' ')
    .replace(/\s*,\s*/g, ', ')
    .replace(/,{2,}/g, ',')
    .replace(/^[,.\-:\s;]+|[,.\-:\s;]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function isPureNoiseLine(line) {
  const s = String(line || '').trim();
  if (!s) return true;
  if (s.length < 3) return true;
  // Drop lines dominated by non-ASCII/Gujarati/Hindi OCR garble from English-only Tesseract
  const asciiAlphaNum = (s.match(/[A-Za-z0-9]/g) || []).length;
  if (asciiAlphaNum < 3) return true;
  if (NOISE_LINE_RE.test(s) && !PIN_RE.test(s) && !CARE_OF_RE.test(s)) return true;
  // Drop lines that are just digits/spaces/punctuation (not a pincode)
  if (!/[A-Za-z]{2,}/.test(s) && !PIN_RE.test(s)) return true;
  return false;
}

function normalizePinFormat(text) {
  return text.replace(PIN_RE, '$1$2');
}

/**
 * Extracts a clean postal address from raw Tesseract OCR text.
 * Returns { address: string, score: number, hasPin: boolean }.
 */
export function parseAddressFromOcrText(rawText) {
  const text = String(rawText || '');
  if (!text.trim()) return { address: '', score: 0, hasPin: false };

  const rawLines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  // Locate start line: explicit Address anchor first, else C/O / S/O / D/O / W/O line
  let startIdx = -1;
  let firstLineRemainder = '';

  for (let i = 0; i < rawLines.length; i += 1) {
    const line = rawLines[i];
    const m = line.match(ADDRESS_ANCHOR_RE);
    if (m) {
      startIdx = i;
      firstLineRemainder = line.slice(m.index + m[0].length).trim();
      break;
    }
  }

  if (startIdx === -1) {
    for (let i = 0; i < rawLines.length; i += 1) {
      if (CARE_OF_RE.test(rawLines[i])) {
        startIdx = i;
        firstLineRemainder = rawLines[i];
        break;
      }
    }
  }

  // Fallback for cards where Tesseract dropped "Address:" — find lines around a PIN code
  if (startIdx === -1) {
    const pinIdx = rawLines.findIndex((l) => PIN_RE.test(l) && !NOISE_LINE_RE.test(l));
    if (pinIdx >= 0) {
      startIdx = Math.max(0, pinIdx - 4);
      firstLineRemainder = rawLines[startIdx];
    }
  }

  if (startIdx === -1) {
    return { address: '', score: 0, hasPin: false };
  }

  const collected = [];
  let foundPin = false;

  const pushIfValid = (rawLine) => {
    // Strip leading "Address:" if still attached
    let trimmed = String(rawLine || '').replace(ADDRESS_ANCHOR_RE, '').trim();
    // Cut off trailing noise segments (e.g. "... Gujarat - 395006  1947  help@uidai.gov.in")
    trimmed = trimmed.split(/\b(?:help@|www\.|uidai|1947|vid\s*:|aadhaar\s*no|mobile\s*:|tel\s*:)/i)[0].trim();
    const cleaned = cleanSegment(trimmed);
    if (!cleaned || isPureNoiseLine(cleaned)) return false;

    const pinMatch = cleaned.match(PIN_RE);
    if (pinMatch) {
      // Stop right after the 6-digit PIN code so garbage after the PIN is dropped
      const cutAt = pinMatch.index + pinMatch[0].length;
      const beforeAndPin = normalizePinFormat(cleaned.slice(0, cutAt)).replace(/[,.\-:\s]+$/, '');
      if (beforeAndPin) collected.push(beforeAndPin);
      foundPin = true;
      return true;
    }

    collected.push(cleaned);
    return false;
  };

  if (firstLineRemainder) {
    const done = pushIfValid(firstLineRemainder);
    if (done) {
      const address = finalizeAddress(collected);
      return scoreAddress(address, foundPin);
    }
  }

  for (let i = startIdx + 1; i < Math.min(rawLines.length, startIdx + 8); i += 1) {
    const line = rawLines[i];
    // Stop cleanly when hitting the footer / next major card section (allow street names like "Signature Park")
    if (
      collected.length > 0 &&
      /\b(?:unique\s+identification|help@uidai|www\.uidai|1947|vid\s*:|enrolment|authorised\s+sign|signature\s*:|regn\.?\s*validity|date\s+of\s+issue)\b/i.test(line)
    ) {
      break;
    }
    const done = pushIfValid(line);
    if (done) break;
    if (collected.length >= 6) break;
  }

  const address = finalizeAddress(collected);
  return scoreAddress(address, foundPin);
}

function finalizeAddress(parts) {
  const joined = parts
    .join(', ')
    .replace(/\s*,\s*/g, ', ')
    .replace(/,{2,}/g, ',')
    .replace(/\s*-\s*(\d{6})\b/g, ' - $1')
    .replace(/^[,.\-:\s]+|[,.\-:\s]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  // Deduplicate exact repeated comma segments (common on double-column OCR)
  const seen = new Set();
  const deduped = [];
  for (const seg of joined.split(', ')) {
    const norm = seg.trim();
    if (!norm) continue;
    const key = norm.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(norm);
  }

  // Final strict safety scrub before returning
  const safe = scrubGovIdsFromAddress(deduped.join(', '))
    .replace(/\s{2,}/g, ' ')
    .replace(/(,\s*){2,}/g, ', ')
    .replace(/^[,.\-:\s]+|[,.\-:\s]+$/g, '')
    .trim();

  // Fit cleanly inside the 140-char PDF bill-book address limit
  return safe.length > 140 ? safe.slice(0, 140).replace(/[,.\s-]+$/, '') : safe;
}

function scoreAddress(address, hasPin) {
  if (!address || address.length < 8) return { address: '', score: 0, hasPin: false };
  let score = 0;
  if (hasPin) score += 45;
  if (INDIAN_STATES_RE.test(address)) score += 30;
  if (CARE_OF_RE.test(address)) score += 12;
  if (address.includes(',')) score += 10;
  if (address.length >= 18) score += 10;
  // Require PIN or recognized state/city so random comma text never fills the address box
  if (!hasPin && !INDIAN_STATES_RE.test(address) && score < 25) return { address: '', score: 0, hasPin: false };
  if (score < 22) return { address: '', score: 0, hasPin: false };
  return { address, score, hasPin };
}
