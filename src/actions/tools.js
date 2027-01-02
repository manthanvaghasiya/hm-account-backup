'use server';

import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/authGuard';
import { revalidatePath } from 'next/cache';
import { logAuditEvent, logStructuredError, toFriendlyErrorMessage } from '@/lib/auditLog';
import { getIstDayBounds } from '@/lib/monthHelper';
import { sendAutoDealNotification, resolveWhatsAppTemplateName } from '@/lib/messaging';
import { driveConfigured } from '@/lib/googleDrive';
import { resolveDealDriveYear } from '@/lib/driveCarFolder';
import {
  archiveAgreementToDrive,
  archiveVehicleDocsToDrive,
  computeDocsFingerprint,
} from '@/lib/driveArchive';
import { getFileBufferFromR2, isSafeDocumentKey } from '@/lib/r2Storage';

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
 * Mirrors ALL of a vehicle's uploaded R2 documents (images as compressed A4 PDF
 * + standalone PDFs!) into `HARIRAM DATA/<vehicleYear>/HARIRAM PEPAR/<CAR NAME REG>/`.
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
      select: {
        id: true,
        make: true,
        model: true,
        registration: true,
        uploadedDocs: true,
        purchaseDate: true,
        createdAt: true,
        tokens: { select: { uploadedDocs: true } },
      },
    });
    if (!v) return { success: false, error: 'Vehicle not found.' };
    if (!v.registration) return { success: false, error: 'Vehicle registration is required for Google Drive folder naming.' };

    const tokenDocs = (v.tokens || []).flatMap((t) => (Array.isArray(t?.uploadedDocs) ? t.uploadedDocs : []));
    const res = await archiveVehicleDocsToDrive({ vehicle: v, tokenDocs });
    if (!res.ok) {
      return { success: false, error: res.error || 'Google Drive mirror failed.' };
    }

    await safeDbAudit({
      actor: session,
      action: 'DRIVE_MIRROR_DOCS',
      entity: 'Vehicle',
      entityId: v.id,
      detail: `Mirrored ${res.count} doc(s) (${res.imageCount} img, ${res.pdfCount} pdf) [${res.fingerprint}] to ${res.path}`,
    });

    return {
      success: true,
      path: res.path,
      count: res.count,
      imageCount: res.imageCount,
      pdfCount: res.pdfCount,
      year: res.year,
    };
  } catch (error) {
    logStructuredError({ action: 'mirrorVehicleDocsToGoogleDrive', error });
    return { success: false, error: toFriendlyErrorMessage(error, 'Google Drive mirror failed.') };
  }
}

async function computeDriveSyncCandidates({ yearFilter = 'ALL' } = {}) {
  const filterYear = yearFilter === 'ALL' ? null : Number(yearFilter);
  const [agreements, vehicles, mirrorLogs] = await Promise.all([
    prisma.vehicleAgreement.findMany({
      where: {
        OR: [
          { status: { in: ['COMPLETED', 'OFFLINE_SIGNED'] } },
          { partyType: 'DEALER', unsignedPdfKey: { not: null } },
        ],
      },
      include: { vehicle: true },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.vehicle.findMany({
      select: {
        id: true,
        make: true,
        model: true,
        registration: true,
        uploadedDocs: true,
        purchaseDate: true,
        createdAt: true,
        tokens: { select: { uploadedDocs: true } },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.auditLog
      .findMany({
        where: { action: 'DRIVE_MIRROR_DOCS', entity: 'Vehicle' },
        orderBy: { createdAt: 'desc' },
        select: { entityId: true, detail: true },
      })
      .catch(() => []),
  ]);

  // Latest synced fingerprint per vehicle id
  const syncedFingerprintByVehicle = new Map();
  for (const log of mirrorLogs) {
    if (!log.entityId || syncedFingerprintByVehicle.has(log.entityId)) continue;
    const m = String(log.detail || '').match(/\[([a-f0-9]{12})\]/);
    syncedFingerprintByVehicle.set(log.entityId, m ? m[1] : 'legacy');
  }

  const byYear = {};
  const bumpYear = (yr, key) => {
    const k = String(yr);
    if (!byYear[k]) byYear[k] = { agrSynced: 0, agrMissing: 0, docSynced: 0, docMissing: 0 };
    byYear[k][key] += 1;
  };

  const missingAgreements = [];
  for (const a of agreements) {
    if (!a.vehicle?.registration) continue;
    if (!a.signedPdfKey && !a.unsignedPdfKey) continue;
    const yr = resolveDealDriveYear(
      a.signedAt || a.auditTrail?.billBookDetails?.dealDate || a.createdAt
    );
    const hasPath = Boolean(a.auditTrail?.drivePath);
    bumpYear(yr, hasPath ? 'agrSynced' : 'agrMissing');
    if (!hasPath && (!filterYear || yr === filterYear)) {
      missingAgreements.push({ agreement: a, year: yr });
    }
  }

  const missingVehicles = [];
  for (const v of vehicles) {
    if (!v.registration) continue;
    const tokenDocs = (v.tokens || []).flatMap((t) => (Array.isArray(t?.uploadedDocs) ? t.uploadedDocs : []));
    const allDocs = [
      ...(Array.isArray(v.uploadedDocs) ? v.uploadedDocs : []),
      ...tokenDocs,
    ].filter((d) => d?.fileKey && isSafeDocumentKey(d.fileKey));
    if (allDocs.length === 0) continue;

    const yr = resolveDealDriveYear(v.purchaseDate || v.createdAt);
    const fp = computeDocsFingerprint(allDocs);
    const syncedFp = syncedFingerprintByVehicle.get(v.id);
    const isSynced = Boolean(syncedFp && (syncedFp === fp || (syncedFp === 'legacy' && false)));
    bumpYear(yr, isSynced ? 'docSynced' : 'docMissing');
    if (!isSynced && (!filterYear || yr === filterYear)) {
      missingVehicles.push({ vehicle: v, tokenDocs, year: yr, docCount: allDocs.length });
    }
  }

  return { byYear, missingAgreements, missingVehicles };
}

/**
 * Read-only audit: counts exact synced vs missing agreements & vehicle document packets
 * grouped by IST year folder (`2026/`, `2027/`, etc.).
 */
export async function getDriveArchiveStatus({ yearFilter = 'ALL' } = {}) {
  try {
    await requireAdmin();
    const { byYear, missingAgreements, missingVehicles } = await computeDriveSyncCandidates({ yearFilter });
    const years = Object.keys(byYear).sort((a, b) => Number(b) - Number(a));
    return {
      success: true,
      driveConfigured: driveConfigured(),
      byYear,
      years,
      missingAgreementsCount: missingAgreements.length,
      missingVehiclesCount: missingVehicles.length,
      missingAgreementSamples: missingAgreements.slice(0, 8).map((x) => ({
        id: x.agreement.id,
        type: x.agreement.agreementType,
        status: x.agreement.status,
        reg: x.agreement.vehicle?.registration || 'UNREG',
        year: x.year,
        error: x.agreement.auditTrail?.driveError || null,
      })),
      missingVehicleSamples: missingVehicles.slice(0, 8).map((x) => ({
        id: x.vehicle.id,
        reg: x.vehicle.registration,
        label: `${x.vehicle.make || ''} ${x.vehicle.model || ''}`.trim(),
        docCount: x.docCount,
        year: x.year,
      })),
    };
  } catch (error) {
    return { success: false, error: toFriendlyErrorMessage(error, 'Could not audit Google Drive archive status.') };
  }
}

/**
 * Safe batched 1-click backfill: uploads missing old & new agreements + vehicle docs
 * (BOTH images AND PDFs!) strictly into their IST year folders (`HARIRAM DATA/2026/`, `2027/`).
 */
export async function syncAllMissingToGoogleDrive({ yearFilter = 'ALL', maxItems = 10 } = {}) {
  try {
    const session = await requireAdmin();
    if (!driveConfigured()) {
      return { success: false, error: 'Google Drive is not configured on Render.' };
    }

    const limit = Math.max(1, Math.min(20, Number(maxItems) || 10));
    const { missingAgreements, missingVehicles } = await computeDriveSyncCandidates({ yearFilter });

    let syncedAgreements = 0;
    let syncedVehicles = 0;
    const errors = [];
    let processed = 0;

    for (const item of missingAgreements) {
      if (processed >= limit) break;
      processed += 1;
      const a = item.agreement;
      const sourceKey = a.signedPdfKey || a.unsignedPdfKey;
      if (!sourceKey || !isSafeDocumentKey(sourceKey)) continue;
      const prevTrail =
        a.auditTrail && typeof a.auditTrail === 'object' && !Array.isArray(a.auditTrail)
          ? a.auditTrail
          : {};
      try {
        const { buffer } = await getFileBufferFromR2(sourceKey);
        let auditPdfBuffer = null;
        if (prevTrail.auditTrailPdfKey && isSafeDocumentKey(prevTrail.auditTrailPdfKey)) {
          auditPdfBuffer = await getFileBufferFromR2(prevTrail.auditTrailPdfKey)
            .then((r) => r.buffer)
            .catch(() => null);
        }
        const extMatch = String(sourceKey).toLowerCase().match(/\.(pdf|jpg|jpeg|png|webp)$/);
        const fileExt = extMatch ? extMatch[1] : 'pdf';
        const variant =
          a.status === 'COMPLETED'
            ? 'SIGNED'
            : a.status === 'OFFLINE_SIGNED'
              ? 'WET-SIGNED'
              : a.partyType === 'DEALER'
                ? 'DEALER'
                : 'DRAFT';

        const driveRes = await archiveAgreementToDrive({
          agreement: a,
          pdfBuffer: buffer,
          auditPdfBuffer,
          fileExt,
          variant,
          yearOverride: item.year,
        });
        if (driveRes.ok) {
          await prisma.vehicleAgreement.update({
            where: { id: a.id },
            data: {
              auditTrail: {
                ...prevTrail,
                drivePath: driveRes.drivePath,
                driveYear: driveRes.year,
                ...(driveRes.driveAuditPath ? { driveAuditPath: driveRes.driveAuditPath } : {}),
                driveError: null,
              },
            },
          });
          syncedAgreements += 1;
        } else {
          await prisma.vehicleAgreement.update({
            where: { id: a.id },
            data: { auditTrail: { ...prevTrail, driveError: driveRes.error } },
          });
          errors.push(`${a.vehicle?.registration || a.id} (${a.agreementType}): ${driveRes.error}`);
        }
      } catch (err) {
        errors.push(`${a.vehicle?.registration || a.id} (${a.agreementType}): ${err?.message || 'Read/upload failed'}`);
      }
    }

    for (const item of missingVehicles) {
      if (processed >= limit) break;
      processed += 1;
      const v = item.vehicle;
      const res = await archiveVehicleDocsToDrive({
        vehicle: v,
        tokenDocs: item.tokenDocs,
        yearOverride: item.year,
      });
      if (res.ok) {
        syncedVehicles += 1;
        await safeDbAudit({
          actor: session,
          action: 'DRIVE_MIRROR_DOCS',
          entity: 'Vehicle',
          entityId: v.id,
          detail: `Mirrored ${res.count} doc(s) (${res.imageCount} img, ${res.pdfCount} pdf) [${res.fingerprint}] to ${res.path}`,
        });
      } else if (!res.skipped) {
        errors.push(`${v.registration} (Docs): ${res.error}`);
      }
    }

    const totalRemaining = Math.max(0, missingAgreements.length + missingVehicles.length - processed);
    revalidatePath('/tools');
    revalidatePath('/inventory');
    revalidatePath('/agreements');
    return {
      success: true,
      syncedAgreements,
      syncedVehicles,
      processed,
      remaining: totalRemaining,
      errors,
    };
  } catch (error) {
    logStructuredError({ action: 'syncAllMissingToGoogleDrive', error });
    return { success: false, error: toFriendlyErrorMessage(error, 'Batch Google Drive sync failed.') };
  }
}
