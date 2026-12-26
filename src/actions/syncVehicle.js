import prisma from '@/lib/prisma';
import { calculateVehicleFinancials } from '@/lib/vehicleAccounting';
import { allocateShares, math } from '@/lib/math';

export async function syncVehicleState(tx, vehicleId) {
  // 1. Fetch vehicle with expenses, partnerships, and tokens
  const vehicle = await tx.vehicle.findUnique({
    where: { id: vehicleId },
    include: {
      expenses: { where: { status: 'APPROVED' } },
      partnerships: { include: { partnerAccount: true } },
      tokens: true
    }
  });

  if (!vehicle) return;

  // 2. Fetch all transactions linked to this vehicle natively
  let txs = await tx.transaction.findMany({
    where: { referenceId: vehicleId },
    include: { account: true }
  });

  // Also fetch orphan Profit Share transactions that missed referenceId
  // Repeat buy-back guard: ONLY match by registration when this registration has a single Vehicle row
  const sameRegCount = vehicle.registration
    ? await tx.vehicle.count({
        where: { registration: { equals: vehicle.registration, mode: 'insensitive' } },
      })
    : 0;
  const orphanTxs =
    !vehicle.registration || sameRegCount === 1
      ? await tx.transaction.findMany({
          where: {
            referenceId: null,
            AND: [
              { description: { contains: `for ${vehicle.make} ${vehicle.model}` } },
              ...(vehicle.registration ? [{ description: { contains: vehicle.registration } }] : []),
            ],
          },
          include: { account: true },
        })
      : [];

  for (const orphan of orphanTxs) {
    const isShare = orphan.description.startsWith('Auto-Entry: Profit Share') || orphan.description.startsWith('Auto-Entry: Loss Share');
    if (isShare) {
      // Fix the orphan transaction by adding referenceId for the future
      await tx.transaction.update({
        where: { id: orphan.id },
        data: { referenceId: vehicleId }
      });
      txs.push(orphan);
    }
  }

  // 3. Recalculate Balances and Profit using vehicleAccounting domain service
  const financials = calculateVehicleFinancials(vehicle, txs);
  const { purchasePrice, purchasePendingBalance, salePrice, salePendingBalance, profit } = financials;

  // 5. Update Partner Profit Shares dynamically with exact remainder allocation!
  if (profit !== null && vehicle.partnerships && vehicle.partnerships.length > 0) {
    const defaultShares = allocateShares(
      profit,
      vehicle.partnerships.map((p) => ({ percentage: p.profitSharePercentage || 0 }))
    );
    for (let idx = 0; idx < vehicle.partnerships.length; idx++) {
      const partnership = vehicle.partnerships[idx];
      const defaultProfitShare = defaultShares[idx];

      // Find payouts made to this partner on this vehicle
      const partnerName = partnership.partnerAccount?.name;
      const partnerPayouts = txs.filter(t => 
        t.category === 'GENERAL' && t.type === 'DEBIT' &&
        (t.description.includes('Settlement') || t.description.includes('Paid Settlement') || t.description.includes('Paid Full Settlement')) &&
        (partnerName ? t.description.includes(partnerName) : true)
      );

      const isFullSettled = partnerPayouts.length > 0;
      let profitShare = defaultProfitShare;
      if (isFullSettled && partnerPayouts.length > 0) {
        const totalPaid = math.sum(partnerPayouts.map(t => t.amount || 0));
        const capitalInvested = math.round(partnership.paidAmount || partnership.investmentAmount || 0);
        if (totalPaid > capitalInvested && !partnership.isInvestmentPaid) {
          profitShare = Math.max(0, math.sub(totalPaid, capitalInvested));
        } else {
          profitShare = totalPaid;
        }
      }

      // Find the specific Profit Share transaction for this partner
      const shareTx = txs.find(t => 
        t.accountId === partnership.partnerAccountId &&
        (t.description.includes('Profit Share') || t.description.includes('Loss Share') || t.description.includes('Settled Profit Share'))
      );

      const shareDesc = isFullSettled
        ? `Auto-Entry: Settled Profit Share for ${vehicle.make} ${vehicle.model} (${vehicle.registration || 'Unregistered'})`
        : `Auto-Entry: Profit Share (${partnership.profitSharePercentage}%) for ${vehicle.make} ${vehicle.model} (${vehicle.registration || 'Unregistered'})`;

      if (shareTx) {
        if (profitShare > 0) {
          await tx.transaction.update({
            where: { id: shareTx.id },
            data: {
              type: 'CREDIT',
              amount: profitShare,
              description: shareDesc
            }
          });
        } else if (profitShare < 0) {
          await tx.transaction.update({
            where: { id: shareTx.id },
            data: {
              type: 'DEBIT',
              amount: Math.abs(profitShare),
              description: `Auto-Entry: Loss Share (${partnership.profitSharePercentage}%) for ${vehicle.make} ${vehicle.model} (${vehicle.registration || 'Unregistered'})`
            }
          });
        } else {
          // If profit is 0, just zero it out
          await tx.transaction.update({
            where: { id: shareTx.id },
            data: {
              amount: 0,
              type: 'CREDIT',
              description: `Auto-Entry: Settled Profit Share (₹0) for ${vehicle.make} ${vehicle.model}`
            }
          });
        }
      } else {
        // If it doesn't exist but should, create it
        if (profitShare !== 0 || isFullSettled) {
           await tx.transaction.create({
              data: {
                date: vehicle.saleDate || new Date(),
                transactionMode: 'CASH',
                type: profitShare >= 0 ? 'CREDIT' : 'DEBIT',
                amount: Math.abs(profitShare),
                accountId: partnership.partnerAccountId,
                category: 'GENERAL',
                referenceId: vehicleId,
                description: shareDesc
              }
           });
        }
      }
    }
  }

  // 6. Save the perfectly synchronized state
  let dataToUpdate = {
    salePrice: salePrice > 0 ? salePrice : (vehicle.status === 'SOLD' ? 0 : null),
    salePendingBalance: salePendingBalance >= 0 ? salePendingBalance : 0,
    profit: profit
  };

  // Only sync purchase data from transactions if it's NOT a legacy vehicle
  // Legacy vehicles hold their purchase values statically since their past transactions aren't logged
  if (!vehicle.isLegacy) {
    dataToUpdate.purchasePrice = purchasePrice > 0 ? purchasePrice : vehicle.purchasePrice;
    dataToUpdate.purchasePendingBalance = purchasePendingBalance >= 0 ? purchasePendingBalance : 0;
    
    // Absolute Financial Defense: Pending Balance can NEVER exceed Purchase Price
    if (dataToUpdate.purchasePendingBalance > dataToUpdate.purchasePrice) {
       dataToUpdate.purchasePendingBalance = dataToUpdate.purchasePrice;
    }
  }

  // Absolute Financial Defense: Sale Pending Balance can NEVER exceed Sale Price
  if (dataToUpdate.salePendingBalance > dataToUpdate.salePrice) {
      dataToUpdate.salePendingBalance = dataToUpdate.salePrice;
  }

  await tx.vehicle.update({
    where: { id: vehicleId },
    data: dataToUpdate
  });
}
