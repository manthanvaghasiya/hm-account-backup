/**
 * Marks any un-signed DRAFT/FAILED/EXPIRED agreements as outdated when deal terms or doc checklists change.
 */
export async function markDraftAgreementsOutdated(
  db,
  { vehicleId, agreementType, tokenId = null, reason = 'Deal details updated' }
) {
  if (!vehicleId || !agreementType) return;

  const candidates = await db.vehicleAgreement.findMany({
    where: {
      vehicleId,
      agreementType,
      ...(tokenId ? { tokenId } : {}),
      status: { in: ['DRAFT', 'FAILED', 'EXPIRED'] },
    },
    select: { id: true, auditTrail: true },
  });

  const nowIso = new Date().toISOString();
  for (const agr of candidates) {
    const baseTrail =
      agr.auditTrail && typeof agr.auditTrail === 'object' && !Array.isArray(agr.auditTrail)
        ? agr.auditTrail
        : {};
    await db.vehicleAgreement.update({
      where: { id: agr.id },
      data: {
        auditTrail: {
          ...baseTrail,
          outdated: true,
          outdatedAt: nowIso,
          outdatedReason: reason,
        },
      },
    });
  }
}
