'use server';

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { requireAuth, requireAdmin } from '@/lib/authGuard';
import { getIstMonthBounds, getIstYearMonth } from '@/lib/monthHelper';
import { math, toDecimal } from '@/lib/math';
import { logAuditEvent } from '@/lib/auditLog';
import { assertDayNotLocked } from '@/lib/dailyClosing';

export async function getAccountsList() {
  try {
    await requireAdmin();
    const accounts = await prisma.account.findMany({
      orderBy: { createdAt: 'asc' },
    });
    
    const processedAccounts = accounts.map(acc => ({
      ...acc,
      phone: acc.phone || '',
      openingBalance: Number(acc.openingBalance),
      profitShare: Number(acc.profitShare || 0)
    }));

    return { success: true, accounts: processedAccounts };
  } catch (error) {
    console.error('Failed to load accounts:', error);
    return { success: false, error: error.message || 'Failed to load accounts.' };
  }
}

export async function updatePartners(partnersData) {
  try {
    await requireAdmin();
    await prisma.$transaction(async (tx) => {
      for (const partner of partnersData) {
        await tx.account.update({
          where: { id: partner.id },
          data: {
            name: partner.name,
            profitShare: parseFloat(partner.profitShare || 0)
          }
        });
      }
    });

    revalidatePath('/profit');
    revalidatePath('/accounts');
    return { success: true };
  } catch (error) {
    console.error('Failed to update partners:', error);
    return { success: false, error: error.message || 'Failed to update partners.' };
  }
}

export async function getAccountBalances(year, month) {
  try {
    await requireAdmin();
    const { year: curYear, month: curMonth } = getIstYearMonth();
    const { startDate: startOfMonth, endDate: endOfMonth } =
      year !== undefined && month !== undefined
        ? getIstMonthBounds(year, month)
        : getIstMonthBounds(curYear, curMonth);

    const accounts = await prisma.account.findMany({
      orderBy: { createdAt: 'asc' },
      include: {
        transactions: {
          where: {
            date: { lte: endOfMonth }
          },
          select: {
            amount: true,
            type: true,
            category: true,
            description: true,
            date: true,
            transactionMode: true
          }
        },
        partnerships: {
          select: {
            id: true,
            investmentAmount: true,
            profitSharePercentage: true,
            vehicle: {
              select: {
                id: true,
                make: true,
                model: true,
                registration: true,
                status: true,
                saleDate: true,
                purchaseDate: true,
                profit: true,
                purchasePrice: true
              }
            }
          },
          orderBy: { createdAt: 'desc' }
        }
      }
    });

    const processedAccounts = accounts.map(acc => {
      let openingBalance = 0;
      let currentBalance = 0;
      let totalPaid = 0; // Current month's incoming money
      let totalExpenses = 0; // Current month's outgoing money
      
      let salaryGiven = 0;
      let upadGiven = 0;
      let upadUsed = 0;
      
      let cashBalance = 0;
      let bankBalance = 0;
      
      acc.transactions.forEach(t => {
        const amt = toDecimal(t.amount).toNumber();
        const isOpeningInjection = (t.category === 'CAPITAL_INJECTION' || t.description === 'Opening Balance' || t.description === 'Capital Introduced / Opening Balance');

        if (acc.type === 'STAFF') {
          if (t.category === 'SALARY') {
            salaryGiven = math.add(salaryGiven, amt);
          } else if (t.category === 'UPAD_WITHDRAWAL') {
            upadGiven = math.add(upadGiven, amt);
          } else if (t.category === 'UPAD_REPAYMENT' || t.category === 'EXPENSE') {
            upadUsed = math.add(upadUsed, amt);
          }
        }

        // 1. Calculate Monthly Opening Balance 
        // (Includes all past transactions, PLUS any explicit "Opening Balance" injections made this month)
        if (t.date < startOfMonth || (isOpeningInjection && t.date <= endOfMonth)) {
          if (t.category !== 'SALARY') {
            openingBalance = t.type === 'CREDIT' ? math.add(openingBalance, amt) : math.sub(openingBalance, amt);
          }
        }

        // 2. Calculate Monthly In/Out (Operating flow THIS month)
        if (t.date >= startOfMonth && t.date <= endOfMonth && !isOpeningInjection) {
          if (t.category !== 'SALARY') {
            if (t.type === 'CREDIT') totalPaid = math.add(totalPaid, amt);
            else if (t.type === 'DEBIT') totalExpenses = math.add(totalExpenses, amt);
          }
        }

        // 3. Current Balance up to the end of the selected month
        if (t.date <= endOfMonth) {
          if (t.category !== 'SALARY') {
            if (t.type === 'CREDIT') {
              currentBalance = math.add(currentBalance, amt);
              if (t.transactionMode === 'CASH') cashBalance = math.add(cashBalance, amt);
              else if (t.transactionMode === 'BANK') bankBalance = math.add(bankBalance, amt);
            } else if (t.type === 'DEBIT') {
              currentBalance = math.sub(currentBalance, amt);
              if (t.transactionMode === 'CASH') cashBalance = math.sub(cashBalance, amt);
              else if (t.transactionMode === 'BANK') bankBalance = math.sub(bankBalance, amt);
            }
          }
        }
      });

      const pendingInvestments = acc.partnerships
        ?.filter(p => p.vehicle.status === 'IN_STOCK')
        .reduce((sum, p) => sum + Number(p.investmentAmount), 0) || 0;
      
      const partnerVehicles = acc.partnerships?.map(p => ({
        id: p.id,
        vehicleId: p.vehicle.id,
        make: p.vehicle.make,
        model: p.vehicle.model,
        registration: p.vehicle.registration,
        status: p.vehicle.status,
        saleDate: p.vehicle.saleDate,
        purchaseDate: p.vehicle.purchaseDate,
        profit: p.vehicle.profit ? Number(p.vehicle.profit) : 0,
        purchasePrice: Number(p.vehicle.purchasePrice),
        investmentAmount: Number(p.investmentAmount),
        profitSharePercentage: Number(p.profitSharePercentage || 0)
      })) || [];

      return {
        id: acc.id,
        name: acc.name,
        type: acc.type,
        phone: acc.phone || '',
        openingBalance: Number(acc.openingBalance || 0),
        profitShare: Number(acc.profitShare || 0),
        createdAt: acc.createdAt,
        updatedAt: acc.updatedAt,
        currentBalance,
        cashBalance,
        bankBalance,
        totalPaid,
        totalExpenses,
        salaryGiven,
        upadGiven,
        upadUsed,
        pendingInvestments,
        partnerVehicles
      };
    });

    return { success: true, accounts: processedAccounts };
  } catch (error) {
    console.error('Failed to load account balances:', error);
    return { success: false, error: 'Failed to load account balances.' };
  }
}

export async function createAccount(formData) {
  try {
    await requireAdmin();
    const name = formData.get('name')?.toString().trim();
    const type = formData.get('type')?.toString().trim();
    const openingBalance = parseFloat((formData.get('openingBalance') || '0').toString().replace(/,/g, ''));
    const profitShare = parseFloat((formData.get('profitShare') || '0').toString().replace(/,/g, ''));
    const phone = formData.get('phone')?.toString().trim() || null;

    if (!name || !type) return { success: false, error: 'Account name and type are required.' };
    if (!Number.isFinite(openingBalance)) return { success: false, error: 'Invalid opening balance.' };
    if (!Number.isFinite(profitShare) || profitShare < 0 || profitShare > 100) return { success: false, error: 'Profit share must be between 0 and 100.' };

    const openingDateStr = formData.get('openingDate');
    const openingDate = openingDateStr ? new Date(openingDateStr + 'T12:00:00Z') : new Date();
    if (Number.isNaN(openingDate.getTime())) return { success: false, error: 'Invalid opening date.' };

    // Enforce: only 1 CASH account allowed
    if (type === 'CASH') {
      const existingCash = await prisma.account.findFirst({ where: { type: 'CASH' } });
      if (existingCash) {
        return { success: false, error: 'Only one Cash account is allowed. A Cash account already exists.' };
      }
    }

    if (type === 'PARTNER' && profitShare > 0) {
      const allPartners = await prisma.account.findMany({ where: { type: 'PARTNER' } });
      const currentTotal = allPartners.reduce((sum, p) => sum + Number(p.profitShare || 0), 0);
      if (currentTotal + profitShare > 100) {
        throw new Error(`Cannot add partner. Total profit share would exceed 100% (Current total is ${currentTotal}%). Please edit existing partners first.`);
      }
    }

    await prisma.$transaction(async (tx) => {
      const account = await tx.account.create({
        data: {
          name,
          type,
          phone,
          openingBalance,
          profitShare,
          createdAt: openingDate
        }
      });

      if (openingBalance !== 0) {
        await tx.transaction.create({
          data: {
            date: openingDate,
            transactionMode: type === 'BANK' ? 'BANK' : 'CASH',
            type: openingBalance > 0 ? 'CREDIT' : 'DEBIT',
            amount: Math.abs(openingBalance),
            accountId: account.id,
            category: 'CAPITAL_INJECTION',
            description: 'Opening Balance'
          }
        });
      }
    });

    revalidatePath('/accounts');
    revalidatePath('/profit');
    revalidatePath('/rojmel');
    return { success: true };
  } catch (error) {
    console.error('Failed to create account:', error);
    return { success: false, error: error.message || 'Failed to create account.' };
  }
}

export async function editProfitShare(accountId, newProfitShare) {
  try {
    await requireAdmin();
    const parsedShare = Number(newProfitShare);
    if (!Number.isFinite(parsedShare) || parsedShare < 0 || parsedShare > 100) {
      throw new Error('Profit share percentage must be between 0 and 100.');
    }
    const account = await prisma.account.findUnique({ where: { id: accountId } });
    if (!account) throw new Error('Account not found');

    const allPartners = await prisma.account.findMany({ where: { type: 'PARTNER' } });
    const otherPartnersTotal = allPartners
      .filter(p => p.id !== accountId)
      .reduce((sum, p) => sum + Number(p.profitShare || 0), 0);

    if (otherPartnersTotal + newProfitShare > 100) {
      throw new Error(`Cannot update share to ${newProfitShare}%. It would cause the total to exceed 100% (Other partners use ${otherPartnersTotal}%).`);
    }

    await prisma.account.update({
      where: { id: accountId },
      data: { profitShare: newProfitShare }
    });

    revalidatePath('/accounts');
    revalidatePath('/profit');
    return { success: true };
  } catch (error) {
    console.error('Failed to edit profit share:', error);
    return { success: false, error: error.message || 'Failed to edit profit share.' };
  }
}

export async function injectCapital(formData) {
  try {
    await requireAdmin();
    const accountId = formData.get('accountId');
    const amount = parseFloat((formData.get('amount') || '0').toString().replace(/,/g, ''));
    const rawDate = formData.get('date');
    const date = rawDate ? new Date(rawDate) : new Date();

    if (!Number.isFinite(amount) || amount <= 0) throw new Error('Amount must be a positive number');
    if (Number.isNaN(date.getTime())) throw new Error('Invalid date provided');
    await assertDayNotLocked(rawDate || date);

    const account = await prisma.account.findUnique({ where: { id: accountId } });
    if (!account) throw new Error('Account not found');

    await prisma.$transaction(async (tx) => {
      const lockKey = `hm_cap_${accountId}_${amount}`;
      try {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
      } catch {}

      const recentDup = await tx.transaction.findFirst({
        where: {
          accountId,
          amount,
          category: 'CAPITAL_INJECTION',
          date,
          createdAt: { gte: new Date(Date.now() - 60_000) },
        },
        select: { id: true },
      });
      if (recentDup) {
        throw new Error('Duplicate entry blocked: this exact capital injection was just saved seconds ago.');
      }

      await tx.transaction.create({
        data: {
          date,
          transactionMode: account.type === 'BANK' ? 'BANK' : 'CASH',
          type: 'CREDIT',
          amount,
          accountId,
          category: 'CAPITAL_INJECTION',
          description: 'Capital Introduced / Opening Balance'
        }
      });
    });

    revalidatePath('/accounts');
    revalidatePath('/history');
    revalidatePath('/rojmel');
    return { success: true };
  } catch (error) {
    console.error('Failed to inject capital:', error);
    return { success: false, error: error.message || 'Failed to inject capital.' };
  }
}

export async function deleteAccount(formData) {
  try {
    const actor = await requireAdmin();
    const id = formData.get('id');
    
    // Check if account has transactions
    const count = await prisma.transaction.count({
      where: { accountId: id }
    });
    
    if (count > 0) {
      return { success: false, error: 'Cannot delete account because it has recorded transactions (Rojmel entries).' };
    }

    // Check if it's used in any partnerships
    const partnerCount = await prisma.partnership.count({
      where: { partnerAccountId: id }
    });

    if (partnerCount > 0) {
      return { success: false, error: 'Cannot delete account because it is linked to active partnerships on vehicles.' };
    }

    // Check if used in vehicles (payableAccountId or receivableAccountId)
    const vehicleCount = await prisma.vehicle.count({
      where: {
        OR: [
          { payableAccountId: id },
          { receivableAccountId: id }
        ]
      }
    });

    if (vehicleCount > 0) {
      return { success: false, error: 'Cannot delete account because it is linked to active vehicles (receivable or payable).' };
    }

    const [linkedUserCount, linkedTokenCount] = await Promise.all([
      prisma.user.count({ where: { accountId: id } }),
      prisma.vehicleToken.count({ where: { paymentAccountId: id } }),
    ]);

    if (linkedUserCount > 0) {
      return { success: false, error: 'Cannot delete account because it is linked to a staff user profile.' };
    }

    if (linkedTokenCount > 0) {
      return { success: false, error: 'Cannot delete account because it is referenced by booking token records.' };
    }

    await prisma.account.delete({
      where: { id }
    });
    logAuditEvent({ event: 'ACCOUNT_DELETE', actor, target: id });

    revalidatePath('/accounts');
    revalidatePath('/rojmel');
    revalidatePath('/inventory');
    revalidatePath('/dashboard');
    revalidatePath('/history');
    revalidatePath('/profit');
    return { success: true };
  } catch (error) {
    console.error('Failed to delete account:', error);
    return { success: false, error: error.message || 'Failed to delete account.' };
  }
}

export async function getAccountTransactions(accountId, year, month) {
  try {
    await requireAdmin();
    const [account, rawTransactions, ledgerAccounts] = await Promise.all([
      prisma.account.findUnique({
        where: { id: accountId },
        select: { id: true, name: true, phone: true, type: true, openingBalance: true }
      }),
      prisma.transaction.findMany({
        where: { accountId },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }]
      }),
      prisma.account.findMany({
        where: { type: { in: ['CASH', 'BANK', 'DSA_AGENT', 'FINANCIER'] } },
        select: { id: true, name: true, type: true, phone: true },
        orderBy: { name: 'asc' }
      })
    ]);

    const isMonthFiltered = (year !== undefined && month !== undefined && year !== null && month !== null && !isNaN(Number(year)) && !isNaN(Number(month)));
    let transactions = rawTransactions;
    let carriedForwardBalance = 0;
    let carryOverTx = null;

    if (isMonthFiltered) {
      const { startDate: startOfMonth, endDate: endOfMonth, year: parsedYear, month: parsedMonth } =
        getIstMonthBounds(year, month);

      // 1. Calculate opening carry-over balance before startOfMonth
      rawTransactions.forEach(t => {
        const amt = Number(t.amount);
        const isOpeningInjection = (t.category === 'CAPITAL_INJECTION' || t.description === 'Opening Balance' || t.description === 'Capital Introduced / Opening Balance');
        if (t.date < startOfMonth || (isOpeningInjection && t.date <= endOfMonth)) {
          if (t.category !== 'SALARY') {
            if (t.type === 'CREDIT') carriedForwardBalance += amt;
            else carriedForwardBalance -= amt;
          }
        }
      });

      // 2. Filter transactions to the selected month
      const monthTransactions = rawTransactions.filter(t => {
        const isOpeningInjection = (t.category === 'CAPITAL_INJECTION' || t.description === 'Opening Balance' || t.description === 'Capital Introduced / Opening Balance');
        return t.date >= startOfMonth && t.date <= endOfMonth && !isOpeningInjection;
      });

      // 3. Create synthetic Carry Over / Settlement entry if opening balance is not 0
      if (carriedForwardBalance !== 0) {
        const prevDate = new Date(parsedYear, parsedMonth - 1, 1);
        const prevMonthName = prevDate.toLocaleString('en-IN', { month: 'short', year: 'numeric' });
        
        carryOverTx = {
          id: `carryover-${parsedYear}-${parsedMonth}`,
          date: startOfMonth,
          transactionMode: 'CASH',
          type: carriedForwardBalance >= 0 ? 'CREDIT' : 'DEBIT',
          amount: Math.abs(carriedForwardBalance),
          category: 'CAPITAL_INJECTION',
          description: `Settlement / Brought Forward from ${prevMonthName}`,
          isCarryOver: true,
          referenceId: null
        };

        transactions = [...monthTransactions, carryOverTx];
      } else {
        transactions = monthTransactions;
      }
    }

    const partnerPartnerships = await prisma.partnership.findMany({
      where: { partnerAccountId: accountId },
      select: { vehicleId: true }
    });

    const allVehicleIds = [
      ...new Set([
        ...transactions.filter(t => t.referenceId).map(t => t.referenceId),
        ...partnerPartnerships.map(p => p.vehicleId)
      ])
    ];

    const rawCustomerVehicles = await prisma.vehicle.findMany({
      where: {
        OR: [
          { receivableAccountId: accountId },
          ...(allVehicleIds.length > 0 ? [{ id: { in: allVehicleIds } }] : [])
        ]
      },
      select: {
        id: true,
        make: true,
        model: true,
        registration: true,
        salePrice: true,
        salePendingBalance: true,
        customerName: true,
        customerMobile: true,
        saleDate: true,
        updatedAt: true
      }
    });

    const customerVehicles = rawCustomerVehicles.map(v => ({
      ...v,
      salePrice: Number(v.salePrice || 0),
      salePendingBalance: Number(v.salePendingBalance || 0)
    }));

    const vehicleMap = new Map(customerVehicles.map(v => [v.id, v]));

    let customerSummary = null;
    const isCustomerAccount = account?.name?.includes('(Customer)') || customerVehicles.some(v => v.receivableAccountId === accountId);
    
    if (isCustomerAccount && customerVehicles.length > 0) {
      const primaryV = customerVehicles.find(v => v.receivableAccountId === accountId) || customerVehicles[0];
      const salePrice = Number(primaryV.salePrice || 0);
      const pendingBalance = Number(primaryV.salePendingBalance || 0);
      const alreadyPaid = Math.max(0, salePrice - pendingBalance);

      customerSummary = {
        vehicleId: primaryV.id,
        vehicleTitle: `${primaryV.make} ${primaryV.model} (${primaryV.registration || 'UNREG'})`,
        salePrice,
        alreadyPaid,
        pendingBalance,
        paidPercentage: salePrice > 0 ? Math.min(100, Math.round((alreadyPaid / salePrice) * 100)) : 100,
        customerName: primaryV.customerName || account?.name,
        customerMobile: primaryV.customerMobile || account?.phone,
        saleDate: primaryV.saleDate,
        updatedAt: primaryV.updatedAt,
        isSettled: pendingBalance === 0
      };
    }

    const processed = transactions.map(t => {
      const v = t.referenceId ? vehicleMap.get(t.referenceId) : null;
      let dealBreakdown = null;
      const targetV = v || (isCustomerAccount && customerVehicles.length > 0 ? customerVehicles[0] : null);
      if (targetV && Number(targetV.salePrice || 0) > 0) {
        const sPrice = Number(targetV.salePrice || 0);
        const pBal = Number(targetV.salePendingBalance || 0);
        const aPaid = Math.max(0, sPrice - pBal);
        dealBreakdown = {
          salePrice: sPrice,
          pendingBalance: pBal,
          alreadyPaid: aPaid,
          paidPercentage: sPrice > 0 ? Math.min(100, Math.round((aPaid / sPrice) * 100)) : 100
        };
      }

      return {
        ...t,
        amount: Number(t.amount),
        dealBreakdown,
        vehicle: v ? {
          ...v,
          salePrice: Number(v.salePrice || 0),
          salePendingBalance: Number(v.salePendingBalance || 0)
        } : null
      };
    });

    const totalPaid = transactions.filter(t => t.type === 'CREDIT').reduce((s, t) => s + Number(t.amount), 0);
    const totalExpenses = transactions.filter(t => t.type === 'DEBIT').reduce((s, t) => s + Number(t.amount), 0);
    const liveBalance = totalPaid - totalExpenses;

    const enrichedAccount = account ? {
      ...account,
      openingBalance: Number(account.openingBalance || 0),
      profitShare: Number(account.profitShare || 0),
      currentBalance: liveBalance
    } : null;

    return { 
      success: true, 
      transactions: processed, 
      account: enrichedAccount, 
      customerSummary, 
      ledgerAccounts,
      monthInfo: {
        year: isMonthFiltered ? Number(year) : null,
        month: isMonthFiltered ? Number(month) : null,
        isMonthFiltered,
        allCount: rawTransactions.length
      }
    };
  } catch (error) {
    console.error('Failed to load transactions:', error);
    return { success: false, error: error.message || 'Failed to load transactions.' };
  }
}

export async function updateAccountPhone(accountId, phone) {
  try {
    await requireAdmin();
    const cleanPhone = phone ? phone.toString().trim() : null;
    await prisma.account.update({
      where: { id: accountId },
      data: { phone: cleanPhone }
    });
    revalidatePath('/accounts');
    return { success: true };
  } catch (error) {
    console.error('Failed to update account phone:', error);
    return { success: false, error: error.message || 'Failed to update phone.' };
  }
}

