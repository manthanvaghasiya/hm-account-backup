// Non-blocking automatic Google Drive sync for vehicle documents (RC, Aadhaar,
// PAN, Insurance, NOC, TTO — both images AND standalone PDFs).
// Uses Next.js `after()` so saving a vehicle / uploading docs returns instantly
// while the Drive upload finishes reliably in the same serverless lifecycle.

import { after } from 'next/server';
import prisma from './prisma.js';
import { driveConfigured } from './googleDrive.js';
import { archiveVehicleDocsToDrive } from './driveArchive.js';
import { logAuditEvent, logStructuredError } from './auditLog.js';

const inFlightVehicleSyncs = new Set();

async function runAutoMirrorVehicleDocs(vehicleId, actorName = 'system-auto') {
  if (!vehicleId || !driveConfigured()) return;
  if (inFlightVehicleSyncs.has(vehicleId)) return;
  inFlightVehicleSyncs.add(vehicleId);
  try {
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
    if (!v || !v.registration) return;

    const tokenDocs = (v.tokens || []).flatMap((t) =>
      Array.isArray(t?.uploadedDocs) ? t.uploadedDocs : []
    );
    const allCount =
      (Array.isArray(v.uploadedDocs) ? v.uploadedDocs.length : 0) + tokenDocs.length;
    if (allCount === 0) return;

    const res = await archiveVehicleDocsToDrive({ vehicle: v, tokenDocs });
    if (!res.ok) {
      if (!res.skipped) {
        const errMsg = res.error || 'Drive mirror failed';
        logStructuredError({ action: 'autoDriveSync.vehicleDocs', error: new Error(errMsg) });
        await prisma.auditLog
          .create({
            data: {
              actor: String(actorName || 'system-auto').slice(0, 80),
              action: 'DRIVE_MIRROR_FAILED',
              entity: 'Vehicle',
              entityId: v.id,
              detail: String(errMsg).slice(0, 400),
            },
          })
          .catch(() => {});
      }
      return;
    }

    logAuditEvent({
      event: 'DRIVE_MIRROR_DOCS',
      target: `Vehicle:${v.id}`,
      outcome: res.partial ? 'PARTIAL' : 'SUCCESS',
      meta: { count: res.count, imageCount: res.imageCount, pdfCount: res.pdfCount, path: res.path, year: res.year },
    });

    await prisma.auditLog
      .create({
        data: {
          actor: String(actorName || 'system-auto').slice(0, 80),
          action: res.partial ? 'DRIVE_MIRROR_PARTIAL' : 'DRIVE_MIRROR_DOCS',
          entity: 'Vehicle',
          entityId: v.id,
          detail: `Auto-mirrored ${res.count} doc(s) (${res.imageCount} img, ${res.pdfCount} pdf)${res.fingerprint ? ` [${res.fingerprint}]` : ''} to ${res.path}`,
        },
      })
      .catch(() => {});
  } catch (err) {
    logStructuredError({ action: 'autoDriveSync.vehicleDocs', error: err });
  } finally {
    inFlightVehicleSyncs.delete(vehicleId);
  }
}

/**
 * Schedules a non-blocking background Google Drive upload of all documents for
 * `vehicleId` right after the HTTP response returns. Safe to call everywhere.
 */
export function scheduleAutoDriveDocsMirror(vehicleId, actorName = 'system-auto') {
  if (!vehicleId || !driveConfigured()) return;
  try {
    after(() => runAutoMirrorVehicleDocs(vehicleId, actorName));
  } catch {
    // Fallback outside Next.js request context (e.g. standalone scripts)
    void runAutoMirrorVehicleDocs(vehicleId, actorName);
  }
}
