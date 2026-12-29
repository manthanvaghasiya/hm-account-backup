'use server';

import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/authGuard';
import { revalidatePath } from 'next/cache';
import { logAuditEvent, logStructuredError, toFriendlyErrorMessage } from '@/lib/auditLog';
import { getIstDayBounds } from '@/lib/monthHelper';
import { sendAutoDealNotification, resolveWhatsAppTemplateName } from '@/lib/messaging';
import { driveConfigured, driveUploadVerified } from '@/lib/googleDrive';
import { resolveCarFolderParts } from '@/lib/driveCarFolder';
import { getFileBufferFromR2, isSafeDocumentKey } from '@/lib/r2Storage';
import { combineCarDocPdf } from '@/lib/carDocPdf';

async function safeDbAudit({ actor, action, entity = null, entityId = null, detail = null }) {
  logAuditEvent({ event: action, actor, target: `${entity || 'System'}:${entityId || ''}`, meta: detail ? { detail } : null });
  try {
    await prisma.auditLog.create({
      data: {
        actor: actor?.name || actor?.username || 'admin',
        action: String(action).slice(0, 80),
        entity: entity ? String(entity).slice(0, 60) : null,
        entityId: entityId ? String(entityId).slice(0, 80) : null,
        detail: detail ? String(detail).slice(0, 500) : null,
      },
    });
  } catch {
    // Persistent AuditLog table may not be pushed to staging/prod yet; never block main action
  }
}

export async function getToolsOverview() {
  try {
    await requireAdmin();
    const [pendingCars, closings, recentLogs, driveReady] = await Promise.all([
      prisma.vehicle.findMany({
        where: { status: 'SOLD', salePendingBalance: { gt: 0 } },
        orderBy: { saleDate: 'desc' },
        take: 30,
        select: {
          id: true,
          make: true,
          model: true,
          registration: true,
          customerName: true,
          customerMobile: true,
          salePendingBalance: true,
          saleDate: true,
        },
      }),
      prisma.dailyClosing
        .findMany({ orderBy: { closeDate: 'desc' }, take: 14 })
        .catch(() => []),
      prisma.auditLog
        .findMany({ orderBy: { createdAt: 'desc' }, take: 30 })
        .catch(() => []),
      Promise.resolve(driveConfigured()),
    ]);

    return {
      success: true,
      lockedUntil: closings[0]?.closeDate ? closings[0].closeDate.toISOString().slice(0, 10) : null,
      closings: closings.map((c) => ({
        id: c.id,
        closeDate: c.closeDate.toISOString().slice(0, 10),
        lockedBy: c.lockedBy || 'Admin',
        lockedAt: c.lockedAt.toISOString(),
        balances: c.balances || {},
      })),
      pendingReceivables: pendingCars.map((v) => ({
        ...v,
        salePendingBalance: Number(v.salePendingBalance || 0),
        saleDate: v.saleDate ? v.saleDate.toISOString() : null,
      })),
      auditLogs: recentLogs.map((l) => ({
        ...l,
        createdAt: l.createdAt.toISOString(),
      })),
      driveConfigured: driveReady,
      dueTemplateConfigured: Boolean(resolveWhatsAppTemplateName('DUE_REMINDER')),
    };
  } catch (error) {
    logStructuredError({ action: 'getToolsOverview', error });
    return { success: false, error: toFriendlyErrorMessage(error, 'Failed to load Admin Tools.') };
  }
}

export async function lockDailyClosing(dateStr) {
  try {
    const session = await requireAdmin();
    const dayStr = String(dateStr || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dayStr)) {
      return { success: false, error: 'Please select a valid date (YYYY-MM-DD).' };
    }
    const { endDate } = getIstDayBounds(new Date(`${dayStr}T12:00:00+05:30`));

    const cashBankAccounts = await prisma.account.findMany({
      where: { type: { in: ['CASH', 'BANK'] } },
      select: { id: true, name: true, type: true, openingBalance: true },
    });
    const txs = await prisma.transaction.findMany({
      where: {
        accountId: { in: cashBankAccounts.map((a) => a.id) },
        date: { lte: endDate },
      },
      select: { accountId: true, type: true, amount: true, category: true, description: true },
    });

    const balances = {};
    for (const acc of cashBankAccounts) {
      const accTxs = txs.filter((t) => t.accountId === acc.id);
      const hasOpening = accTxs.some(
        (t) => t.category === 'CAPITAL_INJECTION' && t.description === 'Opening Balance'
      );
      let bal = hasOpening ? 0 : Number(acc.openingBalance || 0);
      for (const t of accTxs) {
        if (t.category === 'SALARY') continue;
        bal += t.type === 'CREDIT' ? Number(t.amount || 0) : -Number(t.amount || 0);
      }
      balances[acc.name] = Math.round(bal * 100) / 100;
    }

    const closeDate = new Date(`${dayStr}T00:00:00.000Z`);
    await prisma.dailyClosing.upsert({
      where: { closeDate },
      update: { balances, lockedBy: session.name || session.username || 'Admin', lockedAt: new Date() },
      create: { closeDate, balances, lockedBy: session.name || session.username || 'Admin' },
    });

    await safeDbAudit({
      actor: session,
      action: 'DAILY_CLOSING_LOCK',
      entity: 'DailyClosing',
      entityId: dayStr,
      detail: `Locked closing balances for ${dayStr}`,
    });
    revalidatePath('/tools');
    return { success: true, day: dayStr, balances };
  } catch (error) {
    logStructuredError({ action: 'lockDailyClosing', error });
    return { success: false, error: toFriendlyErrorMessage(error, 'Could not lock day. Ensure DB migration is applied.') };
  }
}

export async function unlockDailyClosing(dateStr) {
  try {
    const session = await requireAdmin();
    const dayStr = String(dateStr || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dayStr)) {
      return { success: false, error: 'Please select a valid date.' };
    }
    const closeDate = new Date(`${dayStr}T00:00:00.000Z`);
    await prisma.dailyClosing.deleteMany({ where: { closeDate } });

    await safeDbAudit({
      actor: session,
      action: 'DAILY_CLOSING_UNLOCK',
      entity: 'DailyClosing',
      entityId: dayStr,
      detail: `Unlocked ${dayStr}`,
    });
    revalidatePath('/tools');
    return { success: true };
  } catch (error) {
    logStructuredError({ action: 'unlockDailyClosing', error });
    return { success: false, error: toFriendlyErrorMessage(error, 'Could not unlock day.') };
  }
}

export async function checkDuplicateExpense({ amount, date, description } = {}) {
  try {
    await requireAdmin();
    const numAmt = Number(String(amount || '').replace(/,/g, ''));
    const cleanDesc = String(description || '').trim();
    if (!Number.isFinite(numAmt) || numAmt <= 0 || cleanDesc.length < 2) {
      return { success: true, duplicates: [] };
    }
    const { startDate, endDate } = getIstDayBounds(date ? new Date(`${date}T12:00:00+05:30`) : new Date());
    const rows = await prisma.expense.findMany({
      where: {
        amount: numAmt,
        date: { gte: startDate, lte: endDate },
        description: { contains: cleanDesc, mode: 'insensitive' },
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { id: true, amount: true, date: true, description: true, status: true },
    });
    return {
      success: true,
      duplicates: rows.map((r) => ({
        id: r.id,
        amount: Number(r.amount || 0),
        date: r.date.toISOString().slice(0, 10),
        description: r.description,
        status: r.status,
      })),
    };
  } catch (error) {
    logStructuredError({ action: 'checkDuplicateExpense', error });
    return { success: false, duplicates: [], error: toFriendlyErrorMessage(error, 'Duplicate check failed.') };
  }
}

export async function sendDuePaymentReminder(vehicleId) {
  try {
    const session = await requireAdmin();
    const v = await prisma.vehicle.findUnique({
      where: { id: vehicleId },
      select: {
        id: true,
        make: true,
        model: true,
        registration: true,
        customerName: true,
        customerMobile: true,
        salePendingBalance: true,
      },
    });
    if (!v) return { success: false, error: 'Vehicle not found.' };
    const due = Math.max(0, Number(v.salePendingBalance || 0));
    if (due <= 0) return { success: false, error: 'No pending balance on this car.' };
    if (!v.customerMobile) return { success: false, error: 'Customer mobile number is missing.' };

    const vehicleLabel = `${v.make} ${v.model}${v.registration ? ` (${v.registration})` : ''}`;
    const res = await sendAutoDealNotification({
      eventType: 'DUE_REMINDER',
      mobile: v.customerMobile,
      referenceId: `due-${v.id}-${new Date().toISOString().slice(0, 10)}`,
      templateParams: [v.customerName || 'Customer', vehicleLabel, due.toLocaleString('en-IN')],
      buildMessage: (lang) =>
        lang === 'GU'
          ? `નમસ્તે ${v.customerName || 'ગ્રાહક'}, હરિરામ મોટર્સ (${vehicleLabel}) માટે તમારી બાકી રકમ ₹${due.toLocaleString('en-IN')} છે. કૃપા કરીને ઝડપથી જમા કરાવવા વિનંતી. આભાર.`
          : `Namaste ${v.customerName || 'Customer'}, a gentle reminder from Hariram Motors that Rs.${due.toLocaleString('en-IN')} is pending for ${vehicleLabel}. Thank you.`,
    });

    if (res.success) {
      await safeDbAudit({
        actor: session,
        action: 'WHATSAPP_DUE_REMINDER',
        entity: 'Vehicle',
        entityId: v.id,
        detail: `Due reminder Rs.${due}`,
      });
    }
    return res;
  } catch (error) {
    logStructuredError({ action: 'sendDuePaymentReminder', error });
    return { success: false, error: toFriendlyErrorMessage(error, 'Could not send reminder.') };
  }
}

const MAX_DRIVE_DOCS_PER_PDF = 15;
const MAX_DRIVE_SOURCE_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_DRIVE_FINAL_PDF_BYTES = 12 * 1024 * 1024;

/**
 * Optional mirror: copies a vehicle's uploaded R2 documents as a single ordered,
 * compressed A4 PDF into Google Drive under HARIRAM DATA/<IST year>/HARIRAM PEPAR/<CAR REG>/.
 * - Reuses existing car folders so zero duplicate/empty folders are created.
 * - Converts WebP/PNG/JPEG via sharp (1600px JPEG q78) to protect the 30 GB Drive quota.
 * - Enforces file-count & size caps and refuses to upload empty packets.
 * - Replaces `<last4>.pdf` cleanly instead of piling up duplicates.
 */
export async function mirrorVehicleDocsToGoogleDrive(vehicleId) {
  try {
    const session = await requireAdmin();
    if (!driveConfigured()) {
      return {
        success: false,
        error: 'Google Drive mirror is not configured yet (set GOOGLE_DRIVE_APPS_SCRIPT_URL & SECRET in Render).',
      };
    }

    const v = await prisma.vehicle.findUnique({
      where: { id: vehicleId },
      select: { id: true, make: true, model: true, registration: true, uploadedDocs: true, purchaseDate: true },
    });
    if (!v) return { success: false, error: 'Vehicle not found.' };
    if (!v.registration) return { success: false, error: 'Vehicle registration is required for Google Drive folder naming.' };

    const docs = Array.isArray(v.uploadedDocs) ? v.uploadedDocs : [];
    const sharpMod = await import('sharp');
    const sharpFn = sharpMod.default || sharpMod;

    const imgEntries = [];
    for (const d of docs) {
      if (imgEntries.length >= MAX_DRIVE_DOCS_PER_PDF) break;
      if (!d?.fileKey || !isSafeDocumentKey(d.fileKey)) continue;
      if ((d.mimeType || '').includes('pdf')) continue;
      const { buffer } = await getFileBufferFromR2(d.fileKey).catch(() => ({ buffer: null }));
      if (!buffer || buffer.length === 0 || buffer.length > MAX_DRIVE_SOURCE_IMAGE_BYTES) continue;
      try {
        const jpegBuf = await sharpFn(buffer)
          .rotate()
          .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
          .jpeg({ quality: 78, mozjpeg: true })
          .toBuffer();
        imgEntries.push([d.docType || 'Other Document', `data:image/jpeg;base64,${jpegBuf.toString('base64')}`]);
      } catch {
        // Skip corrupt/unreadable image without breaking mirror
      }
    }

    if (imgEntries.length === 0) {
      return { success: false, error: 'No valid image documents found in R2 to mirror (no empty folder created).' };
    }

    const pdfBuffer = await combineCarDocPdf(imgEntries, v.registration);
    if (!pdfBuffer || pdfBuffer.length === 0) {
      return { success: false, error: 'Combined PDF was empty — Drive upload cancelled.' };
    }
    if (pdfBuffer.length > MAX_DRIVE_FINAL_PDF_BYTES) {
      return {
        success: false,
        error: `Combined PDF is ${(pdfBuffer.length / (1024 * 1024)).toFixed(1)} MB (exceeds 12 MB Drive limit). Remove duplicate photos and retry.`,
      };
    }

    const yearHint = v.purchaseDate ? new Date(v.purchaseDate).getFullYear() : undefined;
    const folderParts = await resolveCarFolderParts({
      section: 'HARIRAM PEPAR',
      registration: v.registration,
      carLabel: `${v.make} ${v.model}`,
      yearHints: yearHint ? [yearHint] : [],
    });
    const last4 = v.registration.replace(/[^A-Z0-9]/gi, '').slice(-4).toUpperCase() || 'DOCS';
    const uploaded = await driveUploadVerified({
      folderParts,
      fileName: `${last4}.pdf`,
      buffer: pdfBuffer,
      replaceExisting: true,
    });

    await safeDbAudit({
      actor: session,
      action: 'DRIVE_MIRROR_DOCS',
      entity: 'Vehicle',
      entityId: v.id,
      detail: `Mirrored ${imgEntries.length} doc(s) (${Math.round(pdfBuffer.length / 1024)} KB) to ${uploaded.path}`,
    });

    return { success: true, path: uploaded.path, count: imgEntries.length };
  } catch (error) {
    logStructuredError({ action: 'mirrorVehicleDocsToGoogleDrive', error });
    return { success: false, error: toFriendlyErrorMessage(error, 'Google Drive mirror failed.') };
  }
}
