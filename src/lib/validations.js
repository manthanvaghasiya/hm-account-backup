import { z } from 'zod';
import { toDecimal } from './math';

// Helper to preprocess form-data string inputs into safe Decimals
const decimalPreprocess = (val) => {
  if (val === undefined || val === null || val === '') return undefined;
  return toDecimal(val).toNumber(); // We validate against the number
};

export const ZDecimal = z.preprocess(
  decimalPreprocess,
  z.number({ invalid_type_error: "Must be a valid number" })
);

export const ZDate = z.preprocess((val) => {
  if (val === null || val === undefined || val === '') return new Date();
  return new Date(val);
}, z.date({ invalid_type_error: "Must be a valid date" }));

export const ZId = z.string().uuid({ message: "Invalid ID format" });
export const ZOptionalId = z.string().uuid().optional().or(z.literal(''));
export const PartyTypeSchema = z.enum(['CUSTOMER', 'DEALER']).default('CUSTOMER');

const ZOptionalPhone = z.preprocess((val) => {
  if (typeof val === 'string') {
    const cleaned = val.replace(/\s+/g, '');
    return cleaned === '' ? null : cleaned;
  }
  return val || null;
}, z.string().regex(/^[6-9]\d{9}$/, { message: "Mobile number must be a valid 10-digit Indian number" }).optional().nullable());

export const AddVehicleSchema = z.object({
  make: z.string().min(1, "Make is required"),
  model: z.string().min(1, "Model is required"),
  year: z.preprocess((val) => {
    if (val === undefined || val === null || val === '') return null;
    const parsed = parseInt(val, 10);
    return isNaN(parsed) ? null : parsed;
  }, z.number().int().min(1980, "Year must be 1980 or later").max(2040, "Year must be 2040 or earlier").optional().nullable()),
  registration: z.preprocess((val) => {
    if (typeof val === 'string' && val.trim()) return val.trim().toUpperCase();
    return val;
  }, z.string().optional().nullable().refine(val => {
    if (!val) return true;
    return /^[A-Za-z]{2}[ -]?[0-9]{2}[ -]?[A-Za-z]{0,3}[ -]?[0-9]{4}(?:[ -]?[A-Za-z0-9()\-]+)?$/.test(val.trim());
  }, { message: "Invalid Registration Number format. Example: GJ 01 BS 8801" })),
  purchasePrice: ZDecimal.refine(v => v >= 0, "Purchase price must be positive"),
  purchaseDate: ZDate.default(() => new Date()),
  purchasePartyType: PartyTypeSchema,
  sellerName: z.preprocess((val) => (typeof val === 'string' && val.trim() ? val.trim() : null), z.string().optional().nullable()),
  sellerMobile: ZOptionalPhone,
  isLegacy: z.boolean().default(false),
  legacyExpenses: z.preprocess((val) => {
    if (val === '' || val === null || val === undefined) return 0;
    return val;
  }, ZDecimal),
});

export const SellVehicleSchema = z.object({
  vehicleId: ZId,
  salePrice: ZDecimal.refine(v => v > 0, "Sale price must be greater than zero"),
  saleDate: ZDate.default(() => new Date()),
  salePartyType: PartyTypeSchema,
  customerName: z.string().min(1, "Customer Name is required"),
  customerMobile: ZOptionalPhone,
  receivableAccountId: ZOptionalId.nullable(),
  appliedTokenId: ZOptionalId.nullable(),
}).superRefine((data, ctx) => {
  if (data.salePartyType === 'CUSTOMER' && !data.customerMobile) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['customerMobile'],
      message: 'Valid 10-digit Indian mobile number is required for customer sales',
    });
  }
});

export const AddExpenseSchema = z.object({
  amount: ZDecimal.refine(v => v > 0, "Amount must be greater than zero"),
  description: z.string().min(1, "Description is required"),
  expenseType: z.enum(['CAR_EXPENSE', 'OFFICE_EXPENSE', 'INCOME']),
  vehicleId: ZOptionalId.nullable(),
});

// Privacy helpers (Aadhaar Act / UIDAI): detect & mask any standalone 12-digit ID sequence
const RAW_GOV_ID_PATTERN = /\b(\d{4})[\s-]?(\d{4})[\s-]?(\d{4})\b/g;
const TRANSIENT_URL_KEYS = new Set([
  'fileUrl',
  'signedFileUrl',
  'signedPdfUrl',
  'signedUrl',
  'documentUrl',
  'auditTrailUrl',
  'downloadUrl',
  'url',
]);

export function containsRawGovId(value) {
  if (typeof value !== 'string') return false;
  RAW_GOV_ID_PATTERN.lastIndex = 0;
  return RAW_GOV_ID_PATTERN.test(value);
}

export function redactRawGovIds(value) {
  if (typeof value !== 'string') return value;
  RAW_GOV_ID_PATTERN.lastIndex = 0;
  return value.replace(RAW_GOV_ID_PATTERN, 'XXXX-XXXX-$3');
}

export function sanitizeAuditObject(input, depth = 0) {
  if (depth > 4 || input === null || input === undefined) return input;
  if (typeof input === 'string') return redactRawGovIds(input);
  if (Array.isArray(input)) {
    return input.slice(0, 50).map((item) => sanitizeAuditObject(item, depth + 1));
  }
  if (typeof input === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(input)) {
      // Never persist short-lived provider CDN URLs or inline base64 PDFs into auditTrail JSON
      if (TRANSIENT_URL_KEYS.has(k) || k === 'file' || k === 'signedFile' || k === 'signedPdfBase64') {
        continue;
      }
      out[k] = sanitizeAuditObject(v, depth + 1);
    }
    return out;
  }
  return input;
}
