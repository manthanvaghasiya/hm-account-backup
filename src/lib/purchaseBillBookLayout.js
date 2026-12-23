/**
 * Single Source of Truth for Hariram Motors Gujarati Purchase Agreement (`વાહન ખરીદ ખત`)
 * Canvas space: 794 x 1123 CSS px (exact A4 aspect ratio at 96 dpi).
 * PDF space:    595.28 x 841.89 pt (bottom-left origin, standard pdf-lib / Leegality v3.0).
 *
 * Pre-rendered static background: public/templates/purchase-bg.png
 * Regenerate anytime with: node scripts/render-purchase-bg.mjs
 */

import {
  A4_WIDTH_PT,
  A4_HEIGHT_PT,
  BG_WIDTH_PX,
  BG_HEIGHT_PX,
  pxBoxToPdfBox,
  getShowroomPhones,
  getWeekdayInfo,
} from './saleBillBookLayout.js';

export {
  A4_WIDTH_PT,
  A4_HEIGHT_PT,
  BG_WIDTH_PX,
  BG_HEIGHT_PX,
  pxBoxToPdfBox,
  getShowroomPhones,
  getWeekdayInfo,
};

/**
 * Editable proofread Gujarati Purchase Agreement rules (6 rules).
 * Bhavdipbhai can review/tweak wording in this single config before live launch.
 */
export const PURCHASE_AGREEMENT_GUJARATI_RULES = [
  'કબ્જાની તારીખ અને સમય પહેલાંના તમામ ટ્રાફિક ઈ-ચલણ, અકસ્માત, પોલીસ/કોર્ટ કેસ, ટેક્ષ અને કાનૂની જવાબદારી વાહન વેચનારની રહેશે.',
  'વાહનનો ચેસીસ નંબર, એન્જીન નંબર અને મૂળ દસ્તાવેજો R.C. બુક મુજબ સાચા હોવા જરૂરી છે.',
  'જો વાહન પર લોન/હાઈપોથિકેશન ચાલુ હોય તો નિયત દિવસમાં બેંક NOC અને ફોર્મ ૩૫ આપવાના રહેશે; બાકી રકમ NOC ચકાસણી બાદ ચૂકવાશે.',
  'R.T.O. ટ્રાન્સફર, ફોર્મ ૨૯/૩૦ તથા જરૂરી OTP વેરીફિકેશન માટે વાહન વેચનારે સંપૂર્ણ સહકાર આપવાનો રહેશે.',
  'કોઈપણ છુપાવેલ બીજી ચાવી, ચોરીનો દાવો, જપ્તી કે જૂની જવાબદારી નીકળે તો વાહન વેચનાર કાયદેસર રીતે જવાબદાર રહેશે.',
  'શોરૂમનો કામકાજનો સમય સવારના ૧૦ થી સાંજના ૮ વાગ્યા સુધીનો રહેશે. કોઈપણ વિવાદ માટે ન્યાયક્ષેત્ર સુરત રહેશે.',
];

/**
 * 2-column document handover checklist synced directly from Vehicle.receivedDocs / checklistDocs.
 * UIDAI compliance: uses generic "ID Proof / KYC Copy" label (never raw government ID digits).
 */
export const PURCHASE_CHECKLIST_ITEMS = [
  { key: 'RC Book', aliases: ['rc book', 'rc'], label: 'RC Book (આર.સી. બુક)' },
  { key: 'TTO', aliases: ['tto', 'form 29/30', 'form 29', 'form 30'], label: 'Form 29/30 (TTO)' },
  { key: 'Insurance', aliases: ['insurance', 'insurance copy'], label: 'Insurance Copy (વીમો)' },
  { key: 'NOC', aliases: ['noc', 'bank noc', 'form 35'], label: 'Bank NOC / Form 35' },
  { key: 'PUC', aliases: ['puc'], label: 'PUC Certificate' },
  { key: 'Aadhar Card', aliases: ['aadhar card', 'aadhaar', 'kyc', 'id proof'], label: 'ID Proof / KYC Copy' },
  { key: 'Second Key', aliases: ['second key', '2nd key', 'spare key'], label: '2nd Key (બીજી ચાવી)' },
  { key: 'PAN Card', aliases: ['pan card', 'pan', 'pan copy'], label: 'PAN Copy (પાન કાર્ડ)' },
];

/**
 * Pixel coordinates (794 x 1123 canvas) matching src/lib/templates/purchase-agreement-bg.html.
 * EVERY dynamic text overlay, vector checkmark, and e-Sign signature box derives from this map.
 */
export const PURCHASE_PX_SLOTS = {
  // Header phones (exact same positions as SALE)
  phone1: { x: 40, y: 32, w: 170, h: 26 },
  phone2: { x: 584, y: 32, w: 170, h: 26 },
  // Verification QR (bottom-right next to footer tagline)
  qr: { x: 704, y: 1044, w: 42, h: 42 },

  // Row 1: Seller Mobile (Customer) & Buyer Mobile (Hariram Motors)
  sellerMobile: { x: 120, y: 136, w: 196, h: 22 },
  buyerMobile: { x: 562, y: 136, w: 180, h: 22 },

  // Row 2: Seller Name (Customer) & Buyer Name (Hariram Motors)
  sellerName: { x: 134, y: 170, w: 262, h: 22 },
  buyerName: { x: 498, y: 170, w: 248, h: 22 },

  // Row 3: Seller Multi-line Address
  sellerAddress: { x: 44, y: 196, w: 350, h: 44 },

  // Row 4: 3 Framed Pills (Reg No, Model Year, Date)
  regNo: { x: 126, y: 248, w: 160, h: 24 },
  modelYear: { x: 374, y: 248, w: 80, h: 24 },
  dealDate: { x: 546, y: 248, w: 196, h: 24 },

  // Pre-Purchase Verification & Liability Declaration
  make: { x: 84, y: 298, w: 280, h: 20 },
  chassisNo: { x: 468, y: 298, w: 274, h: 20 },
  color: { x: 84, y: 322, w: 280, h: 20 },
  engineNo: { x: 468, y: 322, w: 274, h: 20 },
  declDate: { x: 244, y: 352, w: 128, h: 20 },
  declDay: { x: 410, y: 352, w: 118, h: 20 },
  declTime: { x: 572, y: 352, w: 122, h: 20 },

  // 3-Column Center Section (mirrors SALE exactly)
  // LEFT: Stacked Signature Boxes
  // For PURCHASE: Customer (Seller / party) = TOP, Hariram Motors (Buyer / dealer) = BOTTOM!
  sellerSignBox: { x: 146, y: 478, w: 158, h: 72 },
  buyerSignBox: { x: 146, y: 562, w: 158, h: 72 },

  // CENTER: 5-Row Purchase Financial Table Values
  tblPurchasePrice: { x: 396, y: 478, w: 112, h: 28 },
  tblDeduction: { x: 396, y: 510, w: 112, h: 28 },
  tblTotal: { x: 396, y: 542, w: 112, h: 28 },
  tblPaid: { x: 396, y: 574, w: 112, h: 28 },
  tblBalance: { x: 396, y: 606, w: 112, h: 28 },

  // RIGHT: Payment Payout Log (`ચુકવણીની વિગત`)
  paymentLedgerBox: { x: 520, y: 502, w: 224, h: 132 },

  // 2-Column Document Handover Checklist (`દસ્તાવેજ અને કબ્જા નોટ`)
  // 4 rows x 2 columns (checkbox centers calibrated to HTML grid)
  checklistStartX: [46, 398],
  checklistStartY: 718,
  checklistRowStep: 25,
  checklistBoxSize: 14,

  // Custom Docs Note slot
  docsNote: { x: 132, y: 822, w: 610, h: 18 },

  // Pending Docs Handover Window
  delivDate: { x: 112, y: 858, w: 140, h: 18 },
  delivTime: { x: 306, y: 858, w: 108, h: 18 },
  pendingDueDays: { x: 162, y: 884, w: 54, h: 18 },
  pendingDueDate: { x: 298, y: 884, w: 108, h: 18 },
  pendingDueDay: { x: 448, y: 884, w: 114, h: 18 },

  // Bottom Tamper-Evident Audit Strip
  auditStrip: { x: 40, y: 1085, w: 652, h: 16 },
};

/**
 * Exact PDF-point signature coordinates exported for Leegality / Signzy / MOCK.
 * PURCHASE (Buy): Customer (Seller / party) = TOP, Hariram Motors (Buyer / dealer) = BOTTOM.
 * (Exact opposite of SALE, where Dealer is TOP and Customer/Buyer is BOTTOM!)
 */
export const PURCHASE_SIGNATURE_COORDINATES = {
  party: { page: 1, ...pxBoxToPdfBox(PURCHASE_PX_SLOTS.sellerSignBox) },
  dealer: { page: 1, ...pxBoxToPdfBox(PURCHASE_PX_SLOTS.buyerSignBox) },
};
