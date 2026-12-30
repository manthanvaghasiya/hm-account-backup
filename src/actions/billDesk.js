'use server';

import crypto from 'crypto';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { getCachedVehicleModels } from '@/lib/cachedRefs';
import { requireAuth } from '@/lib/authGuard';
import { generateAgreementPdfBuffer } from '@/lib/pdfAgreement';
import { logAuditEvent, logStructuredError, toFriendlyErrorMessage } from '@/lib/auditLog';
import {
  REGISTRATION_FORMAT_RE,
  INDIAN_MOBILE_RE,
  redactRawGovIds,
} from '@/lib/validations';

const BillDeskSchema = z.object({
  agreementType: z.enum(['PURCHASE', 'SALE', 'BOOKING_TOKEN']),
  partyType: z.enum(['CUSTOMER', 'DEALER']).default('CUSTOMER'),
  dealDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a valid deal date.'),
  place: z.string().trim().min(1).max(60).default('Surat, Gujarat'),
  make: z.string().trim().min(1, 'Car brand is required.').max(60),
  model: z.string().trim().min(1, 'Car model is required.').max(80),
  year: z.string().trim().optional().default(''),
  registration: z
    .string()
    .trim()
    .min(4, 'Registration number is required.')
    .max(32)
    .refine((v) => REGISTRATION_FORMAT_RE.test(v), 'Invalid registration format (e.g. GJ05AB1234).'),
  color: z.string().trim().max(24).optional().default(''),
  chassisNumber: z.string().trim().max(30).optional().default('As per RC Book'),
  engineNumber: z.string().trim().max(30).optional().default('As per RC Book'),
  odometerKm: z.string().trim().max(10).optional().default(''),
  partyName: z.string().trim().min(2, 'Party / customer name is required.').max(80),
  partyMobile: z
    .string()
    .trim()
    .refine((v) => v === '' || INDIAN_MOBILE_RE.test(v), 'Enter a valid 10-digit Indian mobile number.'),
  partyAddress: z.string().trim().max(140).optional().default(''),
  buyerCity: z.string().trim().max(64).optional().default('Surat, Gujarat'),
  handoverTime: z.string().trim().max(20).optional().default(''),
  totalAmount: z.coerce.number().finite().positive('Deal amount must be greater than zero.').max(100_000_000),
  paidAmount: z.coerce.number().finite().min(0).max(100_000_000).default(0),
  deductionAmount: z.coerce.number().finite().min(0).max(100_000_000).default(0),
  balanceDueDays: z.string().trim().max(3).optional().default(''),
  docsNote: z.string().trim().max(120).optional().default(''),
  aadhaarLast4: z
    .string()
    .trim()
    .refine((v) => v === '' || /^\d{4}$/.test(v), 'Aadhaar last 4 must be exactly 4 digits.')
    .optional()
    .default(''),
  panLast4: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => v === '' || /^[A-Z0-9]{4}$/.test(v), 'PAN last 4 must be exactly 4 characters.')
    .optional()
    .default(''),
  checklistDocs: z.array(z.string().max(40)).max(15).optional().default([]),
  useEnglishFallback: z.boolean().optional().default(false),
});

/**
 * Returns ONLY non-financial vehicle metadata + model list + recent Bill Desk logs.
 * Strictly NEVER exposes profit, purchase price, bank balances, capital, or partner shares to STAFF.
 */
export async function getBillDeskData() {
  const session = await requireAuth();
  const isAdmin = session.role === 'ADMIN';

  const [inStockCars, vehicleModels, recentLogs, pendingLogs] = await Promise.all([
    prisma.vehicle.findMany({
      where: { status: 'IN_STOCK' },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        make: true,
        model: true,
        year: true,
        registration: true,
      },
    }),
    getCachedVehicleModels(),
    prisma.auditLog
      .findMany({
        where: {
          action: { in: ['BILL_DESK_PURCHASE_PDF', 'BILL_DESK_SALE_PDF', 'BILL_DESK_TOKEN_PDF'] },
          ...(isAdmin ? {} : { actor: session.username }),
        },
        orderBy: { createdAt: 'desc' },
        take: 12,
        select: {
          id: true,
          actor: true,
          action: true,
          detail: true,
          createdAt: true,
        },
      })
      .catch(() => []),
    prisma.auditLog
      .findMany({
        where: {
          action: 'STAFF_DEAL_PENDING_APPROVAL',
          ...(isAdmin ? {} : { actor: session.username }),
        },
        orderBy: { createdAt: 'desc' },
        take: 15,
        select: {
          id: true,
          actor: true,
          entityId: true,
          detail: true,
          createdAt: true,
        },
      })
      .catch(() => []),
  ]);

  return {
    inStockCars,
    vehicleModels,
    recentBills: recentLogs.map((l) => ({
      ...l,
      createdAt: l.createdAt ? l.createdAt.toISOString() : null,
    })),
    pendingApprovals: pendingLogs.map((l) => ({
      ...l,
      createdAt: l.createdAt ? l.createdAt.toISOString() : null,
    })),
    currentUser: {
      name: session.name || session.username,
      username: session.username,
      role: session.role,
    },
  };
}

/**
 * Generates an official A4 Gujarati Purchase or Sale Bill-Book PDF for staff use
 * when Admin is away. Zero ledger/accounting writes — Admin finalizes stock &
 * cash/bank entries later. Every generated bill is permanently logged in AuditLog
 * under the exact staff member's username.
 */
export async function createStaffBillPdf(rawInput) {
  try {
    const session = await requireAuth();
    const parsed = BillDeskSchema.safeParse(rawInput);
    if (!parsed.success) {
      const firstErr = parsed.error.issues?.[0]?.message || 'Please check the bill details.';
      return { success: false, error: firstErr };
    }

    const d = parsed.data;
    const netAmount = Math.max(0, d.totalAmount - d.deductionAmount);
    if (d.paidAmount > netAmount && d.deductionAmount === 0) {
      return { success: false, error: 'Paid amount cannot exceed total deal amount.' };
    }
    const pendingAmount = Math.max(0, netAmount - d.paidAmount);
    const cleanReg = d.registration.toUpperCase();
    const parsedYear = d.year && /^\d{4}$/.test(d.year) ? Number(d.year) : null;
    const billRef = `BD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const maskedNote = [
      d.docsNote,
      d.aadhaarLast4 ? `Aadhaar: XXXX-XXXX-${d.aadhaarLast4}` : '',
      d.panLast4 ? `PAN: XXXXXX${d.panLast4}` : '',
    ]
      .filter(Boolean)
      .join(' | ');

    const pdfBuffer = await generateAgreementPdfBuffer({
      agreementId: billRef,
      agreementType: d.agreementType,
      partyType: d.partyType,
      dealDate: new Date(`${d.dealDate}T12:00:00`),
      place: redactRawGovIds(d.place),
      partyName: redactRawGovIds(d.partyName),
      partyMobile: d.partyMobile,
      partyAddress: redactRawGovIds(d.partyAddress),
      buyerCity: redactRawGovIds(d.buyerCity || d.place),
      handoverTime: d.handoverTime,
      deliveryDate: new Date(`${d.dealDate}T12:00:00`),
      deliveryTime: d.handoverTime,
      balanceDueDays: d.balanceDueDays.replace(/[^\d]/g, '').slice(0, 3),
      deductionAmount: d.deductionAmount,
      docsNote: redactRawGovIds(maskedNote).slice(0, 120),
      useEnglishFallback: d.useEnglishFallback,
      vehicle: {
        make: d.make,
        model: d.model,
        year: parsedYear,
        registration: cleanReg,
      },
      rcDetails: {
        color: d.color,
        chassisNumber: d.chassisNumber || 'As per RC Book',
        engineNumber: d.engineNumber || 'As per RC Book',
        odometerKm: d.odometerKm.replace(/[^\d]/g, '').slice(0, 8),
      },
      financials: {
        totalAmount: d.totalAmount,
        paidAmount: d.paidAmount,
        pendingAmount,
      },
      checklistDocs: d.checklistDocs,
      uploadedDocsCount: 0,
    });

    const action =
      d.agreementType === 'PURCHASE'
        ? 'BILL_DESK_PURCHASE_PDF'
        : d.agreementType === 'BOOKING_TOKEN'
          ? 'BILL_DESK_TOKEN_PDF'
          : 'BILL_DESK_SALE_PDF';
    const typeLabel =
      d.agreementType === 'PURCHASE' ? 'BUY' : d.agreementType === 'BOOKING_TOKEN' ? 'TOKEN' : 'SELL';
    const detail = `${billRef} · ${typeLabel} (${d.partyType}) · ${d.make} ${d.model} ${cleanReg} · ${d.partyName} · Rs.${d.totalAmount.toLocaleString('en-IN')}${d.paidAmount > 0 ? ` · Paid Rs.${d.paidAmount.toLocaleString('en-IN')}` : ''}`;

    await prisma.auditLog
      .create({
        data: {
          actor: session.username,
          action,
          entity: 'BillDesk',
          entityId: billRef,
          detail: redactRawGovIds(detail),
        },
      })
      .catch(() => {});

    logAuditEvent({
      event: action,
      actor: session,
      target: `BillDesk:${billRef}`,
      outcome: 'SUCCESS',
      meta: {
        agreementType: d.agreementType,
        partyType: d.partyType,
        registration: cleanReg,
        totalAmount: d.totalAmount,
      },
    });

    const safeRegFile = cleanReg.replace(/[^A-Z0-9-]/g, '');
    return {
      success: true,
      billRef,
      fileName: `Hariram-${d.agreementType}-${safeRegFile || billRef}.pdf`,
      pdfBase64: Buffer.from(pdfBuffer).toString('base64'),
      pendingAmount,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    logStructuredError({ action: 'createStaffBillPdf', error });
    return { success: false, error: toFriendlyErrorMessage(error, 'Could not generate bill PDF.') };
  }
}

/**
 * Staff submits a prepared Buy / Sell / Token deal to Admin's Approval Queue.
 * Zero ledger writes & zero paid e-Sign OTP sent until Admin approves.
 */
export async function submitStaffDealForApproval({ billRef, agreementType, partyType, make, model, registration, partyName, partyMobile, totalAmount, paidAmount }) {
  try {
    const session = await requireAuth();
    const safeRef = String(billRef || '').replace(/[^A-Z0-9-]/gi, '').slice(0, 24);
    const safeType = ['PURCHASE', 'SALE', 'BOOKING_TOKEN'].includes(agreementType) ? agreementType : 'SALE';
    const safePartyType = partyType === 'DEALER' ? 'DEALER' : 'CUSTOMER';
    const safeReg = String(registration || '').toUpperCase().replace(/[^A-Z0-9 -]/g, '').slice(0, 24);
    const safeName = redactRawGovIds(String(partyName || '').trim()).slice(0, 80);
    const safeMobile = String(partyMobile || '').replace(/[^\d]/g, '').slice(-10);
    const total = Number(totalAmount || 0);
    const paid = Number(paidAmount || 0);

    if (!safeRef || !safeReg || !safeName || !Number.isFinite(total) || total <= 0) {
      return { success: false, error: 'Generate the Bill PDF first before submitting for Admin approval.' };
    }

    const typeLabel = safeType === 'PURCHASE' ? 'BUY' : safeType === 'BOOKING_TOKEN' ? 'TOKEN' : 'SELL';
    const detail = redactRawGovIds(
      `PENDING_APPROVAL · ${safeRef} · ${typeLabel} (${safePartyType}) · ${String(make || '').slice(0, 30)} ${String(model || '').slice(0, 40)} ${safeReg} · ${safeName}${safeMobile.length === 10 ? ` (${safeMobile})` : ''} · Total Rs.${total.toLocaleString('en-IN')} · Paid Rs.${paid.toLocaleString('en-IN')}`
    );

    await prisma.auditLog.create({
      data: {
        actor: session.username,
        action: 'STAFF_DEAL_PENDING_APPROVAL',
        entity: 'BillDeskApproval',
        entityId: safeRef,
        detail: detail.slice(0, 490),
      },
    });

    logAuditEvent({
      event: 'STAFF_DEAL_PENDING_APPROVAL',
      actor: session,
      target: `BillDeskApproval:${safeRef}`,
      outcome: 'SUCCESS',
      meta: { agreementType: safeType, partyType: safePartyType, registration: safeReg, totalAmount: total },
    });

    return { success: true, billRef: safeRef };
  } catch (error) {
    logStructuredError({ action: 'submitStaffDealForApproval', error });
    return { success: false, error: toFriendlyErrorMessage(error, 'Could not submit deal for Admin approval.') };
  }
}
