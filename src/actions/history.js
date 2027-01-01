'use server';

import prisma from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { parseRequestedMode } from '@/lib/paymentParser';
import { getIstMonthBounds, getIstDayBounds } from '@/lib/monthHelper';

export async function getAllExpenses(year, month) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') return { success: false, error: 'Unauthorized' };

    const { startDate, endDate } = getIstMonthBounds(year, month);
    const startIso = startDate.toISOString();
    const endIso = endDate.toISOString();

    // Run all 3 independent history queries in parallel (3x faster!)
    const [allExpenses, allAccounts, rawTx] = await Promise.all([
      prisma.expense.findMany({
        where: { date: { gte: startIso, lte: endIso } },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        include: { vehicle: true, submittedBy: true }
      }),
      prisma.account.findMany({
        select: { id: true, name: true, type: true }
      }),
      prisma.transaction.findMany({
        where: {
          category: { in: ['VEHICLE_PURCHASE', 'INTERNAL_TRANSFER', 'UPAD_WITHDRAWAL', 'UPAD_REPAYMENT', 'GENERAL'] },
          OR: [
            { type: 'DEBIT' },
            { type: 'CREDIT', category: 'VEHICLE_PURCHASE' },
            { type: 'DEBIT', category: 'VEHICLE_SALE', description: { startsWith: 'Sale Return Refund:' } }
          ],
          date: { gte: startIso, lte: endIso }
        },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        include: { account: true }
      }),
    ]);

    const accountsMap = new Map(allAccounts.map((a) => [a.id, a]));
    const expensesRaw = allExpenses.filter(exp => exp.expenseType !== 'INCOME');

    const expenses = expensesRaw.map(exp => {
      let finalAmount = Number(exp.amount);

      const paymentAccount = accountsMap.get(exp.requestedAccountId);
      let paymentSource = exp.requestedMode || 'PENDING';
      let isStaffAdvance = false;
      let accountType = paymentAccount ? paymentAccount.type : null;

      // Handle JSON requestedMode (split payments or single JSON payments)
      const parsedMode = parseRequestedMode(exp.requestedMode);
      if (parsedMode.isSplit) {
        // Check if ALL payments in the split are non-CASH and non-BANK
        // We consider the overall expense to be 'UGHRANI' (liability) if NONE of the payments hit cash/bank.
        const allAccountsForTx = parsedMode.payments.map(p => accountsMap.get(p.accountId));
        const hasCashOrBank = allAccountsForTx.some(a => a && (a.type === 'CASH' || a.type === 'BANK'));
        
        // If it doesn't touch Cash/Bank, it's essentially an Ughrani/Liability booking
        if (!hasCashOrBank) {
           accountType = 'VENDOR'; // Force to a liability type so it gets excluded
        } else {
           accountType = 'CASH'; // Force to CASH so it gets included
        }
      }

      if (paymentAccount) {
        if (exp.requestedMode === 'UGHRANI') {
          paymentSource = paymentAccount.name;
        } else if (paymentAccount.type === 'STAFF') {
          paymentSource = `${paymentAccount.name}'s Advance`;
          isStaffAdvance = true;
        }
      }

      const processed = {
        ...exp,
        amount: finalAmount,
        paymentSource,
        isStaffAdvance,
        accountType,
        rawCategory: 'EXPENSE'
      };
      if (exp.vehicle) {
        processed.vehicle = {
          ...exp.vehicle,
          legacyExpenses: Number(exp.vehicle.legacyExpenses || 0),
          purchasePrice: Number(exp.vehicle.purchasePrice),
          purchasePendingBalance: Number(exp.vehicle.purchasePendingBalance),
          salePrice: exp.vehicle.salePrice ? Number(exp.vehicle.salePrice) : null,
          salePendingBalance: Number(exp.vehicle.salePendingBalance || 0),
          profit: exp.vehicle.profit ? Number(exp.vehicle.profit) : null,
        };
      }
      return processed;
    });

    const filteredRawTx = rawTx.filter(tx => {
      if (tx.category === 'UPAD_WITHDRAWAL' || tx.category === 'UPAD_REPAYMENT') {
        if (tx.account && (tx.account.type === 'CASH' || tx.account.type === 'BANK')) {
          return false;
        }
      }
      if (tx.category === 'GENERAL') {
        // Only show GENERAL debits from Cash/Bank (like Paid Profit Share)
        if (!tx.account || (tx.account.type !== 'CASH' && tx.account.type !== 'BANK')) {
          return false;
        }
      }
      return true;
    });

    const additionalExpenses = filteredRawTx
      .map(tx => {
        let finalAmount = Number(tx.amount);
        
        let paymentSource = tx.transactionMode || 'UNKNOWN';
        let recipient = null;

        if (tx.category === 'VEHICLE_PURCHASE') {
          paymentSource = tx.account ? tx.account.name : paymentSource;
          // Recipient is usually null or extracted from description if needed, null is fine
        } else if (tx.category === 'INTERNAL_TRANSFER') {
          paymentSource = tx.account ? tx.account.name : paymentSource;
          recipient = tx.referenceId || null;
        } else if (tx.category === 'UPAD_WITHDRAWAL' || tx.category === 'UPAD_REPAYMENT') {
          // tx.account is the upad account here
          recipient = tx.account ? tx.account.name : null;
        } else {
          recipient = tx.account ? tx.account.name : null;
        }

        const desc = (tx.description || '').toLowerCase();
        const isPartnerSettlement = desc.includes('settlement') || desc.includes('partner capital') || desc.includes('profit share') || desc.includes('pending investment');

        let expenseType = 'OFFICE_EXPENSE';
        if (isPartnerSettlement) {
          expenseType = 'PARTNER_SETTLEMENT';
        } else if (tx.category === 'VEHICLE_PURCHASE' || tx.category === 'VEHICLE_SALE' || (tx.category === 'GENERAL' && tx.referenceId)) {
          expenseType = 'CAR_EXPENSE';
        } else if (tx.category === 'INTERNAL_TRANSFER' || tx.category === 'UPAD_WITHDRAWAL' || tx.category === 'UPAD_REPAYMENT') {
          expenseType = 'ADVANCE';
        }

        return {
          id: tx.id,
          amount: finalAmount,
          date: tx.date,
          createdAt: tx.createdAt,
          description: tx.description,
          expenseType,
          status: 'APPROVED',
          vehicle: null,
          submittedBy: null,
          transferDetails: (tx.category === 'INTERNAL_TRANSFER' && tx.referenceId && !tx.referenceId.match(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)) ? tx.referenceId : null,
          paymentSource,
          recipient,
          isRawTx: true,
          isTransfer: tx.category === 'INTERNAL_TRANSFER',
          accountType: tx.account ? tx.account.type : null,
          rawCategory: tx.category
        };
      });

    const filteredAdditional = additionalExpenses.filter(tx => {
      if (tx.description.startsWith('Auto-Entry: Pending Receivable') || tx.description.startsWith('Auto-Entry: Advance Received')) {
        return false;
      }
      return true;
    });

    const combined = [...expenses, ...filteredAdditional]
      .sort((a, b) => {
        const aIsOpening = a.description === 'Opening Balance' || a.description === 'Capital Introduced / Opening Balance';
        const bIsOpening = b.description === 'Opening Balance' || b.description === 'Capital Introduced / Opening Balance';
        
        if (aIsOpening && !bIsOpening) return 1;
        if (!aIsOpening && bIsOpening) return -1;
        
        const dayA = getIstDayBounds(a.date).dateString;
        const dayB = getIstDayBounds(b.date).dateString;
        if (dayA !== dayB) return dayB.localeCompare(dayA);
        
        return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
      });

    return { success: true, expenses: combined };
  } catch (error) {
    console.error('Failed to load all expenses:', error);
    return { success: false, error: 'Failed to load historical expenses.' };
  }
}

export async function getAllIncome(year, month) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') return { success: false, error: 'Unauthorized' };

    const { startDate, endDate } = getIstMonthBounds(year, month);

    const transactionsRaw = await prisma.transaction.findMany({
      where: {
        type: 'CREDIT', // Only money coming in
        date: {
          gte: startDate.toISOString(),
          lte: endDate.toISOString()
        },
        NOT: [
          // CAPITAL_INJECTION and Opening Balance are intentionally NOT filtered here so they show up in the Ledger list. 
          // They are excluded from the Total Income sum in history/page.js instead.
          { description: { startsWith: 'Auto-Entry: Partnership Investment' } },
          { description: { startsWith: 'Auto-Entry: Partnership Capital Investment' } },
          { description: { startsWith: 'Auto-Entry: Paid Pending Investment Share' } },
          { description: { startsWith: 'Auto-Entry: Profit Share' } },
          { description: { startsWith: 'Auto-Entry: Profit Earned' } },
          { description: { startsWith: 'Auto-Entry: Pending Receivable' } },
          { description: { startsWith: 'Auto-Entry: Advance Received' } },
          { description: { startsWith: 'Auto-Entry: Agent Car Payment Settled' } },
          { category: 'EXPENSE' },
          { category: 'UPAD_REPAYMENT' }, // Exclude vendor payments from income
          { category: 'VEHICLE_PURCHASE' } // Exclude all vehicle purchases from income
        ]
      },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      include: {
        account: true
      }
    });

    const tokenRefIds = Array.from(
      new Set(
        transactionsRaw
          .filter((t) => t.description?.startsWith('Token Received:') && t.referenceId)
          .map((t) => t.referenceId)
      )
    );
    const tokenStatusRows =
      tokenRefIds.length > 0
        ? await prisma.vehicleToken.findMany({
            where: { id: { in: tokenRefIds } },
            select: { id: true, status: true },
          })
        : [];
    const tokenStatusMap = new Map(tokenStatusRows.map((tk) => [tk.id, tk.status]));

    const income = transactionsRaw.map(t => {
      let finalAmount = Number(t.amount);

      // For transactions logged directly on Firm Cash/Bank, the recipient is the description's subject
      // For INTERNAL_TRANSFER, the recipient is the account it went into
      const recipient = t.category === 'INTERNAL_TRANSFER' 
        ? (t.account ? t.account.name : null) 
        : null;

      return {
        ...t,
        amount: finalAmount,
        paymentSource: t.account && (t.account.type === 'CASH' || t.account.type === 'BANK') ? t.account.name : (t.transactionMode || 'UNKNOWN'),
        recipient,
        isRawTx: true,
        isTransfer: t.category === 'INTERNAL_TRANSFER',
        transferDetails: (t.category === 'INTERNAL_TRANSFER' && t.referenceId && !t.referenceId.match(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)) ? t.referenceId : null,
        accountType: t.account ? t.account.type : null,
        rawCategory: t.category,
        isForfeitedToken: t.description?.startsWith('Token Received:') 
                          ? (tokenStatusMap.get(t.referenceId) === 'FORFEITED') 
                          : false,
        account: t.account ? {
          ...t.account,
          openingBalance: Number(t.account.openingBalance),
          profitShare: Number(t.account.profitShare || 0)
        } : null
      };
    });

    income.sort((a, b) => {
      const aIsOpening = a.description === 'Opening Balance' || a.description === 'Capital Introduced / Opening Balance';
      const bIsOpening = b.description === 'Opening Balance' || b.description === 'Capital Introduced / Opening Balance';
      
      if (aIsOpening && !bIsOpening) return 1;
      if (!aIsOpening && bIsOpening) return -1;
      
      const dayA = getIstDayBounds(a.date).dateString;
      const dayB = getIstDayBounds(b.date).dateString;
      if (dayA !== dayB) return dayB.localeCompare(dayA);
      
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });

    return { success: true, income };
  } catch (error) {
    console.error('Failed to load all income:', error);
    return { success: false, error: 'Failed to load historical income.' };
  }
}
