/**
 * Single Source of Truth for Hariram Motors Gujarati Sale Agreement (`વાહન વેચાણ ખત`)
 * Canvas space: 794 x 1123 CSS px (exact A4 aspect ratio at 96 dpi).
 * PDF space:    595.28 x 841.89 pt (bottom-left origin, standard pdf-lib / Leegality v3.0).
 *
 * Pre-rendered static background: public/templates/sale-bg.png
 * Regenerate anytime with: node scripts/render-sale-bg.mjs
 */

export const A4_WIDTH_PT = 595.28;
export const A4_HEIGHT_PT = 841.89;
export const BG_WIDTH_PX = 794;
export const BG_HEIGHT_PX = 1123;

const SX = A4_WIDTH_PT / BG_WIDTH_PX;
const SY = A4_HEIGHT_PT / BG_HEIGHT_PX;

export function pxBoxToPdfBox({ x, y, w, h }) {
  return {
    x: Math.round(x * SX * 100) / 100,
    y: Math.round((A4_HEIGHT_PT - (y + h) * SY) * 100) / 100,
    width: Math.round(w * SX * 100) / 100,
    height: Math.round(h * SY * 100) / 100,
  };
}

/**
 * Configurable Showroom Phones (read from env; zero hardcoded unverified digits).
 * TODO: confirm exact printed digits with Bhavdipbhai before live launch.
 */
export function getShowroomPhones() {
  return {
    phone1: process.env.SHOWROOM_PHONE_1 || '+91 00000 00001',
    phone2: process.env.SHOWROOM_PHONE_2 || '+91 00000 00002',
  };
}

/**
 * Rule 3 switch: set to `true` to use generic KYC/ID Proof wording instead of Voter ID.
 */
export const SALE_RULE_3_USE_GENERIC_KYC = false;

export const SALE_RULE_3_TEXT = SALE_RULE_3_USE_GENERIC_KYC
  ? 'ગાડી લઈ ગયા બાદ માન્ય સરકારી ઓળખપત્ર (KYC / ID Proof) ની ઝેરોક્ષ દિવસ ૫ ની અંદર આપવાની રહેશે. નહીંતર રૂ. ૫૦૧/- દંડ થશે.'
  : 'ગાડી લઈ ગયા બાદ ચુંટણીકાર્ડની ઝેરોક્ષ દિવસ ૫ ની અંદર આપવાની રહેશે. નહીંતર રૂ. ૫૦૧/- દંડ થશે.';

/**
 * All 9 proofread Gujarati rules printed in the bottom maroon border box.
 * Spelling fixes applied: અંદર (not અંટ/અંત), તમોએ/મારે consistency, clean punctuation.
 */
export const SALE_AGREEMENT_GUJARATI_RULES = [
  'આ વાહનના સોદામાં અમો દલાલની કોઈપણ પ્રકારની જવાબદારી રહેતી નથી.',
  'R.T.O. બુક લેવા આવો ત્યારે આ વેચાણ ખત સાથે લાવવું જરૂરી છે.',
  SALE_RULE_3_TEXT,
  'R.T.O. માં ટ્રાન્સફર થઈને આવ્યા બાદ આર.સી. બુક દિવસ ૪૫ ની અંદર લઈ જવી. ત્યાર બાદ અમારી કોઈ જવાબદારી રહેશે નહીં.',
  'ગાડીમાં કિલોમીટર (ઓડોમીટર) ની કોઈપણ જવાબદારી અમારી રહેશે નહીં.',
  'ગાડી લીધા બાદ R.T.O. બુક દિવસ ૨૦ બાદ લેવા આવવી, ત્યાર પહેલા નહીં.',
  'બુક લેવાનો સમય સવારના ૧૦ થી સાંજના ૮ વાગ્યા સુધીનો રહેશે.',
  'જુનો વીમો ચાલુ રાખવાનો હોય તો પાર્ટીએ પોતે વીમા ઓફિસે વીમામાં નામ ફેરવવાનું રહેશે.',
  'જકાત તથા બાકી ટેક્ષની જવાબદારી દલાલની રહેશે નહીં.',
];

/**
 * Accurate Day-of-Week mapping (English + Gujarati) computed from ISO/Date.
 */
const GUJARATI_WEEKDAYS = [
  'રવિવાર',    // 0 Sunday
  'સોમવાર',    // 1 Monday
  'મંગળવાર',   // 2 Tuesday
  'બુધવાર',    // 3 Wednesday
  'ગુરુવાર',   // 4 Thursday
  'શુક્રવાર',   // 5 Friday
  'શનિવાર',    // 6 Saturday
];

const ENGLISH_WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export function getWeekdayInfo(dateInput) {
  if (!dateInput) return { en: '', gu: '', combined: '' };
  let date;
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput)) {
    const [y, m, d] = dateInput.split('-').map(Number);
    date = new Date(Date.UTC(y, m - 1, d, 6, 30, 0)); // Midday IST safe UTC anchor
  } else {
    date = new Date(dateInput);
  }
  if (Number.isNaN(date.getTime())) return { en: '', gu: '', combined: '' };
  // Resolve weekday in Asia/Kolkata
  const shortDay = date.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'Asia/Kolkata' });
  const idxMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const idx = idxMap[shortDay] ?? date.getDay();
  return {
    en: ENGLISH_WEEKDAYS[idx],
    gu: GUJARATI_WEEKDAYS[idx],
    combined: `${ENGLISH_WEEKDAYS[idx]} / ${GUJARATI_WEEKDAYS[idx]}`,
  };
}

/**
 * Pixel coordinates (794 x 1123 canvas) matching src/lib/templates/sale-agreement-bg.html.
 * EVERY dynamic text overlay AND e-Sign signature box is derived directly from this map.
 */
export const SALE_PX_SLOTS = {
  // Header phones (centered inside the two maroon header boxes)
  phone1: { x: 40, y: 32, w: 170, h: 26 },
  phone2: { x: 584, y: 32, w: 170, h: 26 },

  // Row 1: Buyer Mobile & Seller Mobile
  buyerMobile: { x: 120, y: 136, w: 186, h: 22 },
  sellerMobile: { x: 562, y: 136, w: 180, h: 22 },

  // Row 2: Buyer Name & Seller Name
  buyerName: { x: 128, y: 170, w: 268, h: 22 },
  sellerName: { x: 500, y: 170, w: 246, h: 22 },

  // Row 3: Reserved space below buyerName for 2nd line of long customer names
  buyerAddress: { x: 128, y: 194, w: 268, h: 18 },

  // Row 4: 3 Framed Pills (Reg No, Model Year, Date) — tightened cleanly below Row 2
  regNo: { x: 126, y: 216, w: 160, h: 24 },
  modelYear: { x: 374, y: 216, w: 80, h: 24 },
  dealDate: { x: 546, y: 216, w: 196, h: 24 },

  // Sale Declaration Dynamic Slots (evenly balanced spacing down to signature boxes at y=504)
  make: { x: 84, y: 287, w: 280, h: 20 },
  chassisNo: { x: 468, y: 287, w: 274, h: 20 },
  color: { x: 84, y: 316, w: 280, h: 20 },
  engineNo: { x: 468, y: 316, w: 274, h: 20 },
  declBuyerName: { x: 192, y: 345, w: 514, h: 20 },
  declBuyerCity: { x: 100, y: 374, w: 522, h: 20 },
  declDate: { x: 264, y: 403, w: 128, h: 20 },
  declDay: { x: 432, y: 403, w: 118, h: 20 },
  declTime: { x: 598, y: 403, w: 118, h: 20 },

  // 3-Column Center Section
  // LEFT: Stacked Signature Boxes (TOP = Seller, BOTTOM = Buyer)
  sellerSignBox: { x: 146, y: 506, w: 158, h: 72 },
  buyerSignBox: { x: 146, y: 590, w: 158, h: 72 },

  // CENTER: 5-Row Price Table Values
  tblSalePrice: { x: 382, y: 506, w: 126, h: 28 },
  tblCommission: { x: 382, y: 538, w: 126, h: 28 },
  tblTotal: { x: 382, y: 570, w: 126, h: 28 },
  tblAdvance: { x: 382, y: 602, w: 126, h: 28 },
  tblBalance: { x: 382, y: 634, w: 126, h: 28 },

  // RIGHT: Payment History (`સોદો કરનારનો હિસાબ`)
  paymentLedgerBox: { x: 520, y: 528, w: 224, h: 134 },

  // Delivery Note (`ડિલીવરી નોટ`) Dynamic Slots
  delivPartyName: { x: 342, y: 752, w: 344, h: 20 },
  delivDate: { x: 122, y: 777, w: 128, h: 20 },
  delivTime: { x: 298, y: 777, w: 108, h: 20 },
  delivDueDays: { x: 140, y: 868, w: 56, h: 20 },
  delivDueDate: { x: 266, y: 868, w: 124, h: 20 },
  delivDueDay: { x: 432, y: 868, w: 118, h: 20 },

  // Bottom Tamper-Evident Audit Strip (below footer tagline, left of QR)
  auditStrip: { x: 40, y: 1085, w: 652, h: 16 },
};

/**
 * Exact PDF-point signature coordinates exported for Leegality / Signzy / MOCK.
 * Stacked LEFT column for SALE: Seller (dealer) TOP, Buyer (party) BOTTOM.
 */
export const SALE_SIGNATURE_COORDINATES = {
  dealer: { page: 1, ...pxBoxToPdfBox(SALE_PX_SLOTS.sellerSignBox) },
  party: { page: 1, ...pxBoxToPdfBox(SALE_PX_SLOTS.buyerSignBox) },
};
