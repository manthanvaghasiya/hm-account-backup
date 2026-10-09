'use server';

import prisma from '@/lib/prisma';
import { getSession } from '@/lib/session';

export async function getPendingCarReceivables() {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      return { success: false, error: 'Unauthorized' };
    }

    const soldVehicles = await prisma.vehicle.findMany({
      where: {
        status: 'SOLD'
      },
      include: {
        receivableAccount: {
          select: { id: true, name: true, type: true }
        }
      },
      orderBy: [
        { salePendingBalance: 'desc' },
        { saleDate: 'desc' }
      ]
    });

    const vehicleIds = soldVehicles.map(v => v.id);

    // Fetch all sale collection transactions for these vehicles
    const collections = await prisma.transaction.findMany({
      where: {
        referenceId: { in: vehicleIds },
        category: 'VEHICLE_SALE',
        type: 'CREDIT'
      },
      include: {
        account: { select: { id: true, name: true, type: true } }
      },
      orderBy: { date: 'desc' }
    });

    // Group collections by vehicleId
    const collectionsByVehicle = {};
    for (const tx of collections) {
      if (!tx.referenceId) continue;
      if (!collectionsByVehicle[tx.referenceId]) {
        collectionsByVehicle[tx.referenceId] = [];
      }
      collectionsByVehicle[tx.referenceId].push({
        id: tx.id,
        amount: Number(tx.amount),
        date: tx.date,
        createdAt: tx.createdAt,
        accountName: tx.account?.name || tx.transactionMode,
        mode: tx.transactionMode,
        description: tx.description
      });
    }

    const vehicles = soldVehicles.map(v => {
      const salePrice = Number(v.salePrice || 0);
      const pendingBalance = Number(v.salePendingBalance || 0);
      const receivedAmount = Math.max(0, salePrice - pendingBalance);
      const vehicleCollections = collectionsByVehicle[v.id] || [];

      return {
        id: v.id,
        make: v.make,
        model: v.model,
        registration: v.registration,
        salePrice,
        saleDate: v.saleDate,
        salePendingBalance: pendingBalance,
        receivedAmount,
        customerName: v.customerName,
        customerMobile: v.customerMobile,
        receivableAccount: v.receivableAccount,
        collections: vehicleCollections,
        isFullyPaid: pendingBalance <= 0
      };
    });

    // Fetch cash and bank accounts
    const accountsRaw = await prisma.account.findMany({
      where: {
        type: { in: ['CASH', 'BANK'] }
      },
      orderBy: { type: 'asc' }
    });

    const accounts = accountsRaw.map(acc => ({
      id: acc.id,
      name: acc.name,
      type: acc.type,
      currentBalance: Number(acc.currentBalance || 0)
    }));

    return {
      success: true,
      vehicles,
      accounts
    };
  } catch (error) {
    console.error('Failed to get pending car receivables:', error);
    return { success: false, error: 'Failed to fetch receivables data' };
  }
}
