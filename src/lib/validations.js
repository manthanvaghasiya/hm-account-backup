import { z } from 'zod';
import { toDecimal } from './math.js';

export const MAX_CURRENCY_AMOUNT = 1_000_000_000; // ₹100 Cr sanity ceiling
export const MAX_EXPENSE_AMOUNT = 100_000_000;   // ₹10 Cr sanity ceiling
export const INDIAN_MOBILE_RE = /^[6-9]\d{9}$/;
export const REGISTRATION_FORMAT_RE = /^[A-Za-z]{2}[ -]?[0-9]{2}[ -]?[A-Za-z]{0,3}[ -]?[0-9]{4}(?:[ -]?[A-Za-z0-9()\-]+)?$/;
export const MASKED_ID_REF_RE = /^(?:[X*]{4}[-\s]?[X*]{4}[-\s]?|[X*]{8}|\*{4,8}|XXXX[- ]?)\d{4}$/i;

/**
 * Shared registration normalization helper (`gj-05 ab 1234` === `GJ05AB1234`).
 */
export function normalizeRegistration(value) {
  return String(value || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function isValidIndianMobile(value) {
  const cleaned = String(value || '').replace(/\s+/g, '');
  return INDIAN_MOBILE_RE.test(cleaned);
}

export function isValidModelYear(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return true;
  if (!/^\d{4}$/.test(raw)) return false;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 1980 && parsed <= 2040;
}

export function isValidRegistrationFormat(value) {
  const raw = String(value || '').trim();
  if (!raw) return true;
  return raw.length <= 32 && REGISTRATION_FORMAT_RE.test(raw);
}

// Helper to preprocess form-data string inputs into safe finite Decimals
const decimalPreprocess = (val) => {
  if (val === undefined || val === null || val === '') return undefined;
  return toDecimal(val).toNumber();
};

export const ZDecimal = z.preprocess(
  decimalPreprocess,
  z.number({ invalid_type_error: "Must be a valid number" }).finite("Must be a finite number")
);

export const ZDate = z.preprocess((val) => {
  if (val === null || val === undefined || val === '') return new Date();
  return new Date(val);
}, z.date({ invalid_type_error: "Must be a valid date" }).refine(
  (d) => !Number.isNaN(d.getTime()) && d.getUTCFullYear() >= 1990 && d.getUTCFullYear() <= 2100,
  { message: "Date must be valid and between 1990 and 2100" }
));

export const ZId = z.string().uuid({ message: "Invalid ID format" });
export const ZOptionalId = z.string().uuid().optional().or(z.literal(''));
export const PartyTypeSchema = z.enum(['CUSTOMER', 'DEALER']).default('CUSTOMER');

const ZOptionalPhone = z.preprocess((val) => {
  if (typeof val === 'string') {
    const cleaned = val.replace(/\s+/g, '');
    return cleaned === '' ? null : cleaned;
  }
  return val || null;
}, z.string().regex(INDIAN_MOBILE_RE, { message: "Mobile number must be a valid 10-digit Indian number" }).optional().nullable());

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

export function isValidMaskedIdRef(value) {
  if (value === null || value === undefined || value === '') return true;
  const trimmed = String(value).trim();
  if (!trimmed) return true;
  if (containsRawGovId(trimmed)) return false;
  return MASKED_ID_REF_RE.test(trimmed);
}

export const MaskedIdRefSchema = z.preprocess(
  (val) => (typeof val === 'string' && !val.trim() ? null : val),
  z.string()
    .max(24, "Masked ID reference is too long")
    .refine(isValidMaskedIdRef, {
      message: "Must be a redacted last-4 reference only (never a raw 12-digit ID number)",
    })
    .optional()
    .nullable()
);

export const AddVehicleSchema = z.object({
  make: z.string().trim().min(1, "Make is required").max(80, "Make is too long"),
  model: z.string().trim().min(1, "Model is required").max(80, "Model is too long"),
  year: z.preprocess((val) => {
    if (val === undefined || val === null || val === '') return null;
    const parsed = parseInt(val, 10);
    return isNaN(parsed) ? null : parsed;
  }, z.number().int().min(1980, "Year must be 1980 or later").max(2040, "Year must be 2040 or earlier").optional().nullable()),
  registration: z.preprocess((val) => {
    if (typeof val === 'string' && val.trim()) return val.trim().toUpperCase();
    return val;
  }, z.string().max(32, "Registration number is too long").optional().nullable().refine(val => {
    if (!val) return true;
    return REGISTRATION_FORMAT_RE.test(val.trim());
  }, { message: "Invalid Registration Number format. Example: GJ 01 BS 8801" })),
  purchasePrice: ZDecimal.refine(v => v >= 0, "Purchase price must be positive").refine(v => v <= MAX_CURRENCY_AMOUNT, "Purchase price exceeds maximum allowed limit"),
  purchaseDate: ZDate.default(() => new Date()),
  purchasePartyType: PartyTypeSchema,
  sellerName: z.preprocess((val) => (typeof val === 'string' && val.trim() ? val.trim() : null), z.string().max(100, "Seller name is too long").optional().nullable()),
  sellerMobile: ZOptionalPhone,
  isLegacy: z.boolean().default(false),
  legacyExpenses: z.preprocess((val) => {
    if (val === '' || val === null || val === undefined) return 0;
    return val;
  }, ZDecimal.refine(v => v >= 0, "Legacy expenses cannot be negative").refine(v => v <= MAX_EXPENSE_AMOUNT, "Legacy expenses exceed maximum allowed limit")),
});

export const SellVehicleSchema = z.object({
  vehicleId: ZId,
  salePrice: ZDecimal.refine(v => v > 0, "Sale price must be greater than zero").refine(v => v <= MAX_CURRENCY_AMOUNT, "Sale price exceeds maximum allowed limit"),
  saleDate: ZDate.default(() => new Date()),
  salePartyType: PartyTypeSchema,
  customerName: z.string().trim().min(1, "Customer Name is required").max(100, "Customer name is too long"),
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
  amount: ZDecimal.refine(v => v > 0, "Amount must be greater than zero").refine(v => v <= MAX_EXPENSE_AMOUNT, "Expense amount exceeds maximum allowed limit"),
  description: z.string().trim().min(1, "Description is required").max(240, "Description is too long"),
  expenseType: z.enum(['CAR_EXPENSE', 'OFFICE_EXPENSE', 'INCOME']),
  vehicleId: ZOptionalId.nullable(),
});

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
