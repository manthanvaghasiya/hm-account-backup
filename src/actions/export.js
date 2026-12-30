'use server';

import prisma from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { math } from '@/lib/math';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const IST_OFFSET = '+05:30';

/**
 * Parses YYYY-MM-DD into explicit IST start/end UTC Date boundaries
 * so midnight IST transactions never drift across month/day buckets.
 */
function parseIstDateRange(startDateStr, endDateStr) {
  if (!startDateStr || !endDateStr) return null;
  if (!DATE_RE.test(startDateStr) || !DATE_RE.test(endDateStr)) {
    throw new Error('Invalid date format. Expected YYYY-MM-DD.');
  }
  const gte = new Date(`${startDateStr}T00:00:00.000${IST_OFFSET}`);
  const lte = new Date(`${endDateStr}T23:59:59.999${IST_OFFSET}`);
  if (Number.isNaN(gte.getTime()) || Number.isNaN(lte.getTime())) {
    throw new Error('Invalid calendar date.');
  }
  if (gte > lte) {
    throw new Error('Start date cannot be after end date.');
  }
  return { gte, lte };
}

function groupBy(items, keyFn) {
  const map = new Map();
  for (const item of items) {
    const key = keyFn(item);
    if (!key) continue;
    let bucket = map.get(key);
    if (!bucket) {
      bucket = [];
      map.set(key, bucket);
    }
    bucket.push(item);
  }
  return map;
}

export async function getExportData(startDateStr, endDateStr) {
  const session = await getSession();
  if (!session || session.role !== 'ADMIN') {
    return { success: false, error: 'Unauthorized' };
  }

  try {
    const dateFilter = parseIstDateRange(startDateStr, endDateStr);

    const [transactionsRaw, allVehiclesRaw, accounts, expenses, agreementsRaw, messageLogsRaw] = await Promise.all([
      prisma.transaction.findMany({
        where: dateFilter ? { date: dateFilter } : undefined,
        include: { account: true },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        take: 5000,
      }),
      prisma.vehicle.findMany({
        include: {
          expenses: { where: { status: 'APPROVED' } },
          tokens: true,
          partnerships: { include: { partnerAccount: true } },
          payableAccount: true,
          receivableAccount: true
        },
        orderBy: { createdAt: 'desc' },
        take: 2000,
      }),
      prisma.account.findMany({ orderBy: { type: 'asc' } }),
      prisma.expense.findMany({
        where: {
          status: 'APPROVED',
          ...(dateFilter ? { date: dateFilter } : {})
        },
        include: { vehicle: true, submittedBy: true },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        take: 5000,
      }),
      prisma.vehicleAgreement.findMany({
        where: dateFilter ? { createdAt: dateFilter } : undefined,
        select: {
          id: true,
          vehicleId: true,
          agreementType: true,
          partyType: true,
          signerName: true,
          status: true,
          esignProvider: true,
          signedAt: true,
          createdAt: true,
          vehicle: {
            select: {
              make: true,
              model: true,
              registration: true
            }
          }
        },
        orderBy: { createdAt: 'desc' },
        take: 500
      }),
      prisma.messageLog.findMany({
        where: dateFilter ? { createdAt: dateFilter } : undefined,
        select: {
          id: true,
          channel: true,
          eventType: true,
          recipientMobile: true,
          referenceId: true,
          provider: true,
          status: true,
          createdAt: true
        },
        orderBy: { createdAt: 'desc' },
        take: 500
      })
    ]);

    const allVehicleIds = allVehiclesRaw.map(v => v.id);
    const [saleTxs, purchaseTxs, profitPayouts, partnerTxs, allVehicleAgreements] = allVehicleIds.length
      ? await Promise.all([
          prisma.transaction.findMany({
            where: { referenceId: { in: allVehicleIds }, category: 'VEHICLE_SALE' },
            include: { account: true }
          }),
          prisma.transaction.findMany({
            where: { referenceId: { in: allVehicleIds }, category: 'VEHICLE_PURCHASE' },
            include: { account: true }
          }),
          prisma.transaction.findMany({
            where: {
              referenceId: { in: allVehicleIds },
              category: 'GENERAL',
              type: 'DEBIT',
              account: { type: { in: ['BANK', 'CASH'] } },
              OR: [
                { description: { contains: 'Paid Full Settlement' } },
                { description: { contains: 'Paid Settlement' } },
                { description: { contains: 'Settlement' } }
              ]
            },
            include: { account: true },
            orderBy: { date: 'asc' }
          }),
          prisma.transaction.findMany({
            where: {
              referenceId: { in: allVehicleIds },
              category: 'GENERAL',
              type: 'CREDIT',
              OR: [
                { description: { contains: 'Income: Received from' } },
                { description: { contains: 'Received Pending Capital from' } }
              ]
            },
            include: { account: true }
          }),
          prisma.vehicleAgreement.findMany({
            where: { vehicleId: { in: allVehicleIds } },
            select: {
              vehicleId: true,
              agreementType: true,
              partyType: true,
              status: true,
              createdAt: true
            },
            orderBy: { createdAt: 'desc' }
          })
        ])
      : [[], [], [], [], []];

    const saleMap = groupBy(saleTxs, t => t.referenceId);
    const purchaseMap = groupBy(purchaseTxs, t => t.referenceId);
    const payoutMap = groupBy(profitPayouts, t => t.referenceId);
    const partnerMap = groupBy(partnerTxs, t => t.referenceId);
    const agreementStatusMap = new Map();
    for (const agr of allVehicleAgreements) {
      if (!agreementStatusMap.has(agr.vehicleId)) {
        agreementStatusMap.set(agr.vehicleId, agr);
      }
    }

    const vehicleMap = new Map();
    const allVehicles = allVehiclesRaw.map(v => {
      const vPayouts = payoutMap.get(v.id) || [];
      const legacyExp = math.round(v.legacyExpenses || 0);
      const standardExpenses = math.sum((v.expenses || []).map(exp => exp.amount || 0));
      const totalExpenses = math.add(standardExpenses, legacyExp);
      const purchasePrice = math.round(v.purchasePrice || 0);
      const salePrice = v.salePrice != null ? math.round(v.salePrice) : null;
      const totalCost = math.add(purchasePrice, totalExpenses);

      let partnerProfitShare = 0;
      for (const p of v.partnerships || []) {
        const pPayouts = vPayouts.filter(t =>
          p.partnerAccount?.name
            ? (t.description?.includes(p.partnerAccount.name) || v.partnerships.length === 1)
            : true
        );
        const cap = math.round(v.isLegacy ? p.investmentAmount : (p.paidAmount || p.investmentAmount || 0));
        if (pPayouts.length > 0) {
          const actualPaid = math.sum(pPayouts.map(t => t.amount || 0));
          partnerProfitShare = math.add(partnerProfitShare, actualPaid > cap ? Math.max(0, math.sub(actualPaid, cap)) : actualPaid);
        } else {
          const gross = salePrice != null ? math.sub(salePrice, purchasePrice) : 0;
          partnerProfitShare = math.add(partnerProfitShare, math.div(math.mul(gross, p.profitSharePercentage || 0), 100));
        }
      }

      const grossProfit = v.status === 'SOLD' && salePrice != null ? math.sub(salePrice, purchasePrice) : null;
      const firmNetProfit = grossProfit != null ? math.sub(grossProfit, partnerProfitShare) : null;

      const latestAgr = agreementStatusMap.get(v.id) || null;
      const exportPartyType =
        (v.status === 'SOLD' ? v.salePartyType : v.purchasePartyType) ||
        latestAgr?.partyType ||
        'CUSTOMER';

      const normalized = {
        ...v,
        legacyExpenses: legacyExp,
        purchasePrice,
        purchasePendingBalance: Number(v.purchasePendingBalance || 0),
        salePrice,
        salePendingBalance: Number(v.salePendingBalance || 0),
        profit: v.profit != null ? Number(v.profit) : null,
        grossProfit,
        partnerProfitShare,
        firmNetProfit,
        totalExpenses,
        totalCost,
        partyType: exportPartyType,
        latestAgreementStatus: latestAgr?.status || 'NONE',
        saleTransactions: saleMap.get(v.id) || [],
        purchaseTransactions: purchaseMap.get(v.id) || [],
        profitPayouts: vPayouts,
        partnerTransactions: partnerMap.get(v.id) || []
      };
      vehicleMap.set(v.id, normalized);
      return normalized;
    });

    const refIds = Array.from(new Set(transactionsRaw.map(t => t.referenceId).filter(Boolean)));
    const [linkedExpenses, linkedTokens] = refIds.length
      ? await Promise.all([
          prisma.expense.findMany({ where: { id: { in: refIds } }, select: { id: true, expenseType: true, vehicleId: true } }),
          prisma.vehicleToken.findMany({ where: { id: { in: refIds } }, select: { id: true, vehicleId: true } })
        ])
      : [[], []];

    const expenseMap = new Map(linkedExpenses.map(e => [e.id, e]));
    const tokenMap = new Map(linkedTokens.map(t => [t.id, t]));

    const txVehicleIdsInRange = new Set();
    const txByAccountMap = groupBy(transactionsRaw, t => t.accountId);

    const transactions = transactionsRaw.map(t => {
      let v = t.referenceId ? vehicleMap.get(t.referenceId) || null : null;
      let linkedExpenseId = null;
      let linkedExpenseType = null;

      if (t.referenceId && expenseMap.has(t.referenceId)) {
        const exp = expenseMap.get(t.referenceId);
        linkedExpenseId = exp.id;
        linkedExpenseType = exp.expenseType;
        if (!v && exp.vehicleId) v = vehicleMap.get(exp.vehicleId) || null;
      }

      if (!v && t.referenceId && tokenMap.has(t.referenceId)) {
        const tok = tokenMap.get(t.referenceId);
        if (tok.vehicleId) v = vehicleMap.get(tok.vehicleId) || null;
      }

      const descLower = (t.description || '').toLowerCase();
      const isOfficeDesc = descLower.includes('(office)') || descLower.includes('office');
      if (!v && descLower && !isOfficeDesc && linkedExpenseType !== 'OFFICE_EXPENSE') {
        v = allVehicles.find(veh => {
          if (!veh.registration) return false;
          const regLower = veh.registration.toLowerCase();
          const regClean = regLower.replace(/[^a-z0-9]/g, '');
          return descLower.includes(regLower) || (regClean.length > 4 && descLower.includes(regClean));
        }) || null;
      }

      const isCarRepair = Boolean(linkedExpenseType === 'CAR_EXPENSE' || descLower.includes('car repair'));
      const isOffice = Boolean(linkedExpenseType === 'OFFICE_EXPENSE' || isOfficeDesc);
      if (!isOffice && v?.id) txVehicleIdsInRange.add(v.id);

      return {
        ...t,
        amount: Number(t.amount || 0),
        expenseId: linkedExpenseId,
        expenseType: linkedExpenseType,
        isCarRepairExpense: isCarRepair,
        isOfficeExpense: isOffice,
        vehicle: isOffice || !v ? null : {
          id: v.id,
          make: v.make,
          model: v.model,
          registration: v.registration || 'Unregistered',
          status: v.status,
          purchasePrice: v.purchasePrice,
          salePrice: v.salePrice,
          profit: v.profit,
          grossProfit: v.grossProfit,
          firmNetProfit: v.firmNetProfit,
          customerName: v.customerName || null,
          customerMobile: v.customerMobile || null
        }
      };
    });

    const vehiclesInRange = allVehicles.filter(v => {
      if (!dateFilter) return true;
      const pDate = v.purchaseDate ? new Date(v.purchaseDate) : null;
      const sDate = v.saleDate ? new Date(v.saleDate) : null;
      const hasPurchaseInRange = pDate && pDate >= dateFilter.gte && pDate <= dateFilter.lte;
      const hasSaleInRange = sDate && sDate >= dateFilter.gte && sDate <= dateFilter.lte;
      return Boolean(hasPurchaseInRange || hasSaleInRange || txVehicleIdsInRange.has(v.id));
    });

    const accountsWithActivity = accounts.map(acc => {
      const accTxs = txByAccountMap.get(acc.id) || [];
      let periodCredit = 0;
      let periodDebit = 0;
      for (const t of accTxs) {
        const amt = math.round(t.amount || 0);
        if (t.type === 'CREDIT') periodCredit = math.add(periodCredit, amt);
        else if (t.type === 'DEBIT') periodDebit = math.add(periodDebit, amt);
      }
      return {
        ...acc,
        openingBalance: math.round(acc.openingBalance || 0),
        profitShare: Number(acc.profitShare || 0),
        periodCredit,
        periodDebit,
        periodNet: math.sub(periodCredit, periodDebit),
        txCount: accTxs.length
      };
    });

    const safeAgreements = (agreementsRaw || []).map(a => ({
      id: a.id,
      vehicleId: a.vehicleId,
      vehicleReg: a.vehicle?.registration || 'Unregistered',
      vehicleLabel: a.vehicle ? `${a.vehicle.make} ${a.vehicle.model}` : 'Vehicle',
      agreementType: a.agreementType,
      partyType: a.partyType || 'CUSTOMER',
      signerName: a.signerName || '-',
      status: a.status,
      esignProvider: a.esignProvider || '-',
      signedAt: a.signedAt ? a.signedAt.toISOString() : null,
      createdAt: a.createdAt ? a.createdAt.toISOString() : null
    }));

    const maskMobile = (m) => {
      const digits = String(m || '').replace(/[^\d]/g, '');
      if (!digits) return '-';
      const last4 = digits.slice(-4);
      return `XXXXXX${last4}`;
    };

    const safeMessageLogs = (messageLogsRaw || []).map(l => ({
      id: l.id,
      channel: l.channel,
      eventType: l.eventType,
      recipientMasked: maskMobile(l.recipientMobile),
      referenceId: l.referenceId || '-',
      provider: l.provider || '-',
      status: l.status,
      createdAt: l.createdAt ? l.createdAt.toISOString() : null
    }));

    return {
      success: true,
      data: JSON.parse(JSON.stringify({
        transactions,
        vehicles: vehiclesInRange,
        allVehicles,
        accounts: accountsWithActivity,
        expenses,
        agreements: safeAgreements,
        messageLogs: safeMessageLogs,
        dateRange: dateFilter ? { gte: dateFilter.gte.toISOString(), lte: dateFilter.lte.toISOString() } : null
      }))
    };
  } catch (error) {
    console.error('Export error:', error);
    return { success: false, error: error.message };
  }
}
