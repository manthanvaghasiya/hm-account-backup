// Parse OCR text from an Indian RC (smart card / paper) front+back.
// Pure function, no dependencies — unit-testable. Tolerant of common OCR
// errors. Returns only fields it is reasonably confident about; the user
// always sees and can correct auto-filled values before eSign/submit.
//
// RC smart-card layout is label-row / value-row: several labels share one
// OCR line ("Regn No  Date of Regn.  Regn. Validity") and the values share
// the NEXT line ("GJ01RY1484 10-07-2017 09-07-2032"). Taking "rest of the
// label line" therefore returns the next column's label, not the value —
// that was the live failure on a real Gujarat RC (2026-12-27): model came
// out "B", colour "Body Type", mfg/reg dates empty. So every field tries
// same-line rest AND the following lines, and a candidate is accepted only
// if it passes that field's validator and is not itself a label.

const MONTHS = { JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06', JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12' };
const STATE_CODES = ['GJ', 'MH', 'MP', 'RJ', 'DL', 'UP', 'HR', 'PB', 'UK', 'HP', 'JK', 'CH', 'KA', 'KL', 'TN', 'AP', 'TS', 'PY', 'GA', 'WB', 'BR', 'JH', 'OD', 'CG', 'AS', 'AR', 'MN', 'ML', 'MZ', 'NL', 'TR', 'SK', 'AN', 'LD', 'DN', 'DD'];
const LABEL_WORDS = /^(regn|registration|owner|maker|model|colour|color|body|type|fuel|chassis|engine|motor|date|validity|serial|name|number|class|vehicle|seating|capacity|weight|cubic|horse|power|wheel|base|month|year|mfg|cylinders|authority|ownership|address|emission|norms|stage|individual|hatchback|sedan|suv|petrol|diesel)$/i;

function cleanLines(text) {
  return String(text || '')
    .replace(/[|]/g, ' ')
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

// All plausible value candidates after a label: same-line rest, then the
// next two lines (value row). Caller validates each in order.
function labelCandidates(lines, labelRe) {
  const out = [];
  for (let i = 0; i < lines.length; i += 1) {
    const m = lines[i].match(labelRe);
    if (!m) continue;
    const rest = lines[i].slice(m.index + m[0].length).replace(/^[\s:.\-—_=]+/, '').trim();
    if (rest) out.push(rest);
    if (lines[i + 1]) out.push(lines[i + 1].trim());
    if (lines[i + 2]) out.push(lines[i + 2].trim());
  }
  return out;
}
function afterLabel(lines, labelRe, validate) {
  for (const c of labelCandidates(lines, labelRe)) {
    const v = validate ? validate(c) : c;
    if (v) return v;
  }
  return '';
}

// OCR confusion maps by position. District/serial are digits: O/Q/D->0,
// I/l/T->1, Z->2, S->5, B->8. State/series are letters: 0->O, 1->I.
const toDigit = (c) => ({ O: '0', Q: '0', D: '0', I: '1', L: '1', T: '1', Z: '2', S: '5', B: '8', G: '6' }[c] || c);
const toLetter = (c) => ({ 0: 'O', 1: 'I', 5: 'S', 8: 'B' }[c] || c);

function fixReg(raw) {
  if (!raw) return '';
  const s = String(raw).toUpperCase().replace(/[^A-Z0-9]/g, '');
  // GJ01RY1484 (10), GJ1RY1484-style district 1 digit, series 1-3 letters.
  for (const seriesLen of [2, 1, 3]) {
    if (s.length !== 2 + 2 + seriesLen + 4) continue;
    const state = [...s.slice(0, 2)].map(toLetter).join('');
    // J is commonly read as I (GJ -> GI); only accept if that yields a
    // real state code and the raw second letter was I/J-like.
    const stateFixed = STATE_CODES.includes(state) ? state
      : (state[1] === 'I' && STATE_CODES.includes(`${state[0]}J`) ? `${state[0]}J` : '');
    if (!stateFixed) continue;
    const district = [...s.slice(2, 4)].map(toDigit).join('');
    const series = [...s.slice(4, 4 + seriesLen)].map(toLetter).join('');
    const serial = [...s.slice(4 + seriesLen)].map(toDigit).join('');
    if (!/^\d{2}$/.test(district) || district === '00') continue;
    if (!/^[A-Z]+$/.test(series)) continue;
    if (!/^\d{4}$/.test(serial) || serial === '0000') continue;
    return `${stateFixed}${district}${series}${serial}`;
  }
  return '';
}

function findRegistration(text, lines) {
  // Labelled first (value row is usually the next line), token by token
  // and as joined pairs ("GJOIRY 1484").
  for (const c of labelCandidates(lines, /reg(?:n|istration)?\.?\s*(?:no|number)?/i)) {
    const toks = c.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
    for (let i = 0; i < toks.length; i += 1) {
      const r = fixReg(toks[i]) || (toks[i + 1] ? fixReg(toks[i] + toks[i + 1]) : '');
      if (r) return r;
    }
  }
  const toks = String(text || '').toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
  for (let i = 0; i < toks.length; i += 1) {
    // Bare scan: require an exact state code start to avoid chassis/engine
    // numbers (17/11 chars) or dates being taken as a registration.
    if (!STATE_CODES.some((st) => toks[i].startsWith(st))) continue;
    const r = fixReg(toks[i]) || (toks[i + 1] ? fixReg(toks[i] + toks[i + 1]) : '');
    if (r) return r;
  }
  return '';
}

function allDates(text) {
  const out = [];
  const re = /(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/g;
  let m;
  while ((m = re.exec(String(text || '')))) {
    const d = +m[1]; const mo = +m[2]; const y = +m[3];
    if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12 && y >= 1990 && y <= 2045) {
      out.push(`${String(d).padStart(2, '0')}/${String(mo).padStart(2, '0')}/${y}`);
    }
  }
  return out;
}
function parseDate(s) { return allDates(s)[0] || ''; }

function parseMfg(s) {
  if (!s) return '';
  let m = String(s).match(/(0[1-9]|1[0-2])[\/\-.](\d{4})/);
  if (m && +m[2] >= 1990 && +m[2] <= 2045) return `${m[1]}/${m[2]}`;
  m = String(s).match(/(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*[\s\-]?(\d{4})/i);
  if (m) return `${MONTHS[m[1].toUpperCase()]}/${m[2]}`;
  return '';
}

const MAKES = ['MARUTI SUZUKI', 'MERCEDES-BENZ', 'LAND ROVER', 'ASHOK LEYLAND', 'MARUTI', 'SUZUKI', 'HYUNDAI', 'TATA', 'MAHINDRA', 'KIA', 'TOYOTA', 'HONDA', 'RENAULT', 'NISSAN', 'FORD', 'VOLKSWAGEN', 'SKODA', 'MG', 'JEEP', 'AUDI', 'BMW', 'MERCEDES', 'CHEVROLET', 'FIAT', 'DATSUN', 'ISUZU', 'FORCE', 'JAGUAR', 'VOLVO', 'PORSCHE', 'MINI', 'CITROEN', 'LEXUS'];
// Maker line often OCRs as "ONDA CARS INDIA LTD" (first letter eaten by
// the QR block) — match exact word boundaries first, then 1-missing-first-letter only on length >= 5.
function findMake(makerHay, fullHay) {
  for (const mk of MAKES) {
    if (new RegExp(`\\b${mk}\\b`).test(makerHay)) return mk;
  }
  for (const mk of MAKES) {
    if (mk.length >= 5 && new RegExp(`\\b${mk.slice(1)}\\b`).test(makerHay)) return mk;
  }
  for (const mk of MAKES) {
    if (mk.length >= 3 && new RegExp(`\\b${mk}\\b`).test(fullHay)) return mk;
  }
  return '';
}
const title = (s) => String(s).toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
const COLOURS = ['GOLDEN BROWN', 'PEARL WHITE', 'SILVER', 'GREY', 'GRAY', 'BLACK', 'WHITE', 'RED', 'BLUE', 'BROWN', 'BEIGE', 'GOLDEN', 'GOLD', 'GREEN', 'ORANGE', 'MAROON', 'YELLOW', 'CREAM', 'BRONZE', 'COPPER', 'PURPLE', 'PINK', 'TITANIUM', 'CHAMPAGNE', 'AQUA', 'TEAL'];

export function parseRcText(frontText, backText) {
  const text = `${frontText || ''}\n${backText || ''}`;
  const lines = cleanLines(text);
  const up = text.toUpperCase();
  const out = {};

  const reg = findRegistration(text, lines);
  if (reg) out.registration = reg;

  const owner = afterLabel(lines, /owner'?s?\s*name/i, (c) => {
    const v = c.split(/\b(?:fuel|colour|color|date|regn|chassis|engine)\b/i)[0].replace(/[^A-Za-z .]/g, ' ').replace(/\s+/g, ' ').trim();
    if (v.length < 5) return '';
    const words = v.split(' ').filter((w) => w.length > 1 && !LABEL_WORDS.test(w));
    return words.length >= 2 ? title(words.join(' ')) : '';
  });
  if (owner) out.sellerName = owner;

  const makerRaw = labelCandidates(lines, /maker'?s?\s*name|manufacturer/i).join(' ').toUpperCase();
  const modelRaw = afterLabel(lines, /mod(?:el)?\s*name/i, (c) => {
    const v = c.toUpperCase().replace(/[^A-Z0-9 .\-]/g, ' ').replace(/\s+/g, ' ').trim();
    if (v.length < 3) return '';
    const words = v.split(' ').filter((w) => !LABEL_WORDS.test(w));
    // A model value has a model-ish token (letters+digit, hyphen, or a
    // known length word), not just the next label ("Body Type").
    if (!words.length || words.every((w) => LABEL_WORDS.test(w))) return '';
    return words.join(' ');
  });
  const mk = findMake(`${makerRaw} ${modelRaw}`, up);
  if (mk) out.make = mk === 'MARUTI' ? 'Maruti Suzuki' : title(mk);
  if (modelRaw) {
    let model = modelRaw;
    for (const m2 of MAKES) model = model.replace(new RegExp(`\\b${m2}\\b`, 'g'), ' ');
    model = model.replace(/\bCARS?\b|\bINDIA\b|\bLTD\b|\bLIMITED\b/g, ' ').replace(/\s+/g, ' ').trim();
    // VR-V is the common OCR read of Honda WR-V.
    model = model.split(/\b(?:MONTH|YEAR OF MFG|COLOUR|COLOR|BODY TYPE|SEATING|FUEL)\b/)[0];
    model = model.replace(/\bVR-V\b/g, 'WR-V').replace(/\bI-VTEC\b|\bVTEC\b/g, '').replace(/\s+/g, ' ').trim();
    // Drop OCR junk tokens around the model ("PE OF) WR-V 1.2 VX MT R").
    const mt = model.split(' ');
    while (mt.length > 1 && mt[0].length <= 2) mt.shift();
    while (mt.length > 1 && mt[mt.length - 1].length <= 1) mt.pop();
    model = mt.join(' ');
    if (model.length >= 2) out.modelText = title(model);
  }
  if (!out.make && out.modelText && /^Wr-v\b/i.test(out.modelText)) out.make = 'Honda';

  // Reg date: labelled candidates first; else earliest plausible past
  // date on the card (validity is ~15y later, card-issue is recent).
  let regDate = afterLabel(lines, /date\s*of\s*reg(?:n|istration)?|reg(?:n|istration)?\s*date/i, (c) => {
    const ds = allDates(c).filter((d) => +d.slice(-4) <= new Date().getFullYear());
    return ds[0] || '';
  });
  if (!regDate) {
    const past = allDates(text).filter((d) => +d.slice(-4) < new Date().getFullYear());
    if (past.length) regDate = past.sort((a, b) => a.slice(-4).localeCompare(b.slice(-4)))[0];
  }
  if (regDate) { out.regDate = regDate; out.modelYear = regDate.slice(-4); }

  const mfg = afterLabel(lines, /month[\s\-\/]*year\s*of\s*mfg|mfg\.?\s*(?:month|date)?\s*\/?\s*(?:year)?|manufactur/i, (c) => parseMfg(c));
  if (mfg) out.mfgDate = mfg;
  if (!out.modelYear && mfg) out.modelYear = mfg.slice(-4);

  const chassis = afterLabel(lines, /chassis\s*(?:no|number)?/i, (c) => {
    const v = c.toUpperCase().replace(/[^A-Z0-9]/g, '');
    // Value row may carry the next column too; chassis is the long token.
    const tok = c.toUpperCase().split(/[^A-Z0-9]+/).filter((t) => t.length >= 10).sort((a, b) => b.length - a.length)[0] || '';
    const joined = tok && tok.length < 17 ? v.slice(0, 17) : tok;
    return joined.length >= 10 && joined.length <= 25 && /\d/.test(joined) ? joined : '';
  });
  if (chassis) out.chassisNo = chassis;
  const engine = afterLabel(lines, /engine\s*(?:\/\s*motor)?\s*(?:no|number)?/i, (c) => {
    const toks = c.toUpperCase().split(/[^A-Z0-9]+/).filter((t) => t.length >= 6 && /\d/.test(t));
    const v = toks.sort((a, b) => b.length - a.length)[0] || '';
    return v.length >= 6 && v.length <= 25 ? v : '';
  });
  if (engine) out.engineNo = engine;

  const fuelMatch = up.match(/\b(PETROL|DIESEL|CNG|LPG|ELECTRIC|HYBRID)\b/);
  if (fuelMatch) out.fuel = title(fuelMatch[1]);
  const colourLabel = afterLabel(lines, /colou?r/i, (c) => {
    const cu = c.toUpperCase();
    return COLOURS.find((col) => new RegExp(`\\b${col}\\b`).test(cu)) || '';
  });
  // Strictly use word boundaries so 'RED' never matches 'REGISTERED' or 'MANUFACTURED'
  const colour = colourLabel || COLOURS.find((c) => new RegExp(`\\b${c}\\b`).test(up));
  if (colour) out.colour = title(colour);

  return out;
}

// Score OCR text so the caller can try photo rotations (RC cards are
// often photographed sideways) and keep the most readable orientation.
// Parsed fields weigh most; RC label keywords break ties.
export function rcOcrScore(text) {
  const t = String(text || '');
  if (!t.trim()) return 0;
  const p = parseRcText(t, '');
  let score = 0;
  if (p.registration) score += 30;
  if (p.sellerName) score += 12;
  if (p.make) score += 10;
  if (p.modelText) score += 10;
  if (p.regDate) score += 8;
  if (p.mfgDate) score += 8;
  if (p.chassisNo) score += 10;
  if (p.engineNo) score += 10;
  if (p.fuel) score += 5;
  if (p.colour) score += 5;
  const up = t.toUpperCase();
  for (const kw of ['REGN', 'REGISTRATION', 'OWNER', 'CHASSIS', 'ENGINE', 'MAKER', 'MODEL', 'FUEL', 'COLOUR', 'COLOR', 'VEHICLE', 'MFG', 'VALIDITY', 'GUJARAT', 'PETROL', 'DIESEL']) {
    if (up.includes(kw)) score += 3;
  }
  const words = up.match(/[A-Z]{3,}/g) || [];
  score += Math.min(15, words.length);
  return score;
}
