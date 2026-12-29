'use server';

import prisma from '@/lib/prisma';
import crypto from 'crypto';
import { syncVehicleState } from './syncVehicle';
import { revalidatePath } from 'next/cache';
import { checkSufficientBalance } from '@/lib/balanceCheck';
import { getSession } from '@/lib/session';
import { parseRequestedMode } from '@/lib/paymentParser';
import { toDecimal, math } from '@/lib/math';
import { assertDayNotLocked } from '@/lib/dailyClosing';

function processExpense(exp) {
  const processed = {
    ...exp,
    amount: Number(exp.amount),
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
}

export async function getRecentExpenses(dateString = null) {
  try {
    const session = await getSession();
    if (!session || !session.userId) {
      return { success: false, error: 'Unauthorized', expenses: [] };
    }
    const isAdmin = session.role === 'ADMIN';

    let dateFilter = {};
    if (dateString) {
      dateFilter = { 
        gte: new Date(dateString + 'T00:00:00'),
        lte: new Date(dateString + 'T23:59:59') 
      };
    }

    const expenses = await prisma.expense.findMany({
      where: {
        ...(isAdmin ? { status: { not: 'REJECTED' } } : { submittedById: session?.userId || 'missing-id' }),
        ...(dateString ? { date: dateFilter } : {})
      },
      take: 100,
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      include: {
        vehicle: true
      }
    });

    // Also fetch raw transactions for Car Purchases and Transfers so they show up here (Admin only)
    let rawTx = [];
    if (isAdmin) {
      const expenseIds = expenses.map(e => e.id);
      rawTx = await prisma.transaction.findMany({
        where: {
          ...(expenseIds.length > 0 ? { referenceId: { notIn: expenseIds } } : {}),
          NOT: [
            { category: 'CAPITAL_INJECTION' },
            { description: { in: ['Opening Balance', 'Capital Introduced / Opening Balance'] } },
            { description: { startsWith: 'Auto-Entry: Partnership Investment' } },
            { description: { startsWith: 'Auto-Entry: Partnership Capital Investment' } },
            { description: { startsWith: 'Auto-Entry: Profit Share' } },
            { description: { startsWith: 'Auto-Entry: Profit Earned' } },
            { description: { startsWith: 'Auto-Entry: Received Full Settlement' } },
            { description: { startsWith: 'Auto-Entry: Agent Car Payment Settled' } },
            { description: { startsWith: 'Auto-Entry: Paid Pending Investment Share' } },
            { description: { startsWith: 'Income Received:' } },
            { description: { startsWith: 'Pending Income Baki:' } },
            { description: { startsWith: 'Auto-Entry (Office):' } },
            { description: { startsWith: 'Auto-Entry (Car Repair):' } },
            { description: { startsWith: 'Auto-Entry:' } },
            { category: 'EXPENSE' } // Expenses are pulled from the Expense table below
          ],
          ...(dateString ? { date: dateFilter } : {})
        },
        take: 100,
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        include: { account: true }
      });
    }

    const allAccounts = await prisma.account.findMany({
      select: { id: true, name: true, type: true }
    });

    const filteredRawTx = rawTx.filter(tx => {
      if (tx.category === 'UPAD_WITHDRAWAL' || tx.category === 'UPAD_REPAYMENT') {
        if (tx.account && (tx.account.type === 'CASH' || tx.account.type === 'BANK')) {
          return false;
        }
      }
      return true;
    });

    // Populate vehicle and customer details for raw transactions linked to tokens or vehicles
    const rawRefIds = filteredRawTx.filter(t => t.referenceId).map(t => t.referenceId);
    let tokenMap = new Map();
    let vehicleMap = new Map();

    if (rawRefIds.length > 0) {
      try {
        const [linkedTokens, linkedVehicles] = await Promise.all([
          prisma.vehicleToken.findMany({
            where: { id: { in: rawRefIds } },
            include: { vehicle: true }
          }),
          prisma.vehicle.findMany({
            where: { id: { in: rawRefIds } }
          })
        ]);
        tokenMap = new Map(linkedTokens.map(tok => [tok.id, tok]));
        vehicleMap = new Map(linkedVehicles.map(veh => [veh.id, veh]));
      } catch (e) {
        console.error('Failed to prefetch raw transaction entities:', e);
      }
    }

    const additionalExpenses = filteredRawTx.map(tx => {
      let finalAmount = Number(tx.amount);
      let paymentSource = tx.transactionMode || 'UNKNOWN';
      
      let expType = 'OFFICE_EXPENSE';
      if (tx.type === 'CREDIT') expType = 'INCOME';
      else if (tx.category === 'VEHICLE_PURCHASE' || tx.category === 'GENERAL') expType = 'CAR_EXPENSE';
      else if (tx.category === 'INTERNAL_TRANSFER' || tx.category === 'UPAD_WITHDRAWAL' || tx.category === 'UPAD_REPAYMENT') expType = 'ADVANCE';

      const tok = tx.referenceId ? tokenMap.get(tx.referenceId) : null;
      const veh = tx.referenceId ? vehicleMap.get(tx.referenceId) : null;
      const linkedVeh = tok?.vehicle || veh || null;

      return {
        id: tx.id,
        amount: finalAmount,
        date: tx.date,
        description: tx.description,
        expenseType: expType,
        status: 'APPROVED',
        vehicle: linkedVeh ? {
          id: linkedVeh.id,
          make: linkedVeh.make,
          model: linkedVeh.model,
          registration: linkedVeh.registration
        } : null,
        customerName: tok?.customerName || null,
        customerMobile: tok?.customerMobile || null,
        isToken: Boolean(tok),
        tokenId: tok?.id || null,
        referenceId: tx.referenceId,
        transferDetails: (tx.category === 'INTERNAL_TRANSFER' && tx.referenceId && !tx.referenceId.match(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)) ? tx.referenceId : null,
        paymentSource,
        recipient: tx.account ? tx.account.name : null,
        accountId: tx.accountId,
        isRawTx: true,
        isTransfer: tx.category === 'INTERNAL_TRANSFER',
        createdAt: tx.createdAt
      };
    });

    const formattedExpenses = expenses.map(exp => {
      let finalAmount = Number(exp.amount);

      const paymentAccount = allAccounts.find(a => a.id === exp.requestedAccountId);
      let paymentSource = exp.requestedMode || 'PENDING';
      
      if (paymentAccount) {
        if (exp.requestedMode === 'UGHRANI') {
          paymentSource = paymentAccount.name;
        } else if (paymentAccount.type === 'STAFF') {
          paymentSource = `${paymentAccount.name}'s Advance`;
        }
      }

      return {
        id: exp.id,
        amount: finalAmount,
        date: exp.date,
        description: exp.description,
        expenseType: exp.expenseType,
        status: exp.status,
        paymentSource,
        accountId: exp.requestedAccountId,
        requestedMode: exp.requestedMode,
        vehicle: exp.vehicle ? {
          make: exp.vehicle.make,
          model: exp.vehicle.model,
          registration: exp.vehicle.registration
        } : null,
        createdAt: exp.createdAt
      };
    });

    // Note: We already filtered out FIRM_CASH double entries for UPAD transactions above.
    const filteredAdditional = additionalExpenses.filter(tx => {
      return true;
    });

    let combined = [...formattedExpenses, ...filteredAdditional];

    // Merge Pending Receivable/Advance into Sold entries and remove them as standalone rows
    const pendingEntries = combined.filter(c => c.description?.includes('Pending Receivable from sale of') || c.description?.includes('Advance Received from sale of'));
    const finalCombined = [];

    const usedPendingIds = new Set();

    for (const item of combined) {
      if (item.description?.startsWith('Auto-Entry: Sold ') && item.description?.includes('- Payment 1')) {
        // Extract vehicle name (everything between "Sold " and " - Payment")
        const vehicleMatch = item.description.match(/Sold (.*?) - Payment/);
        if (vehicleMatch) {
          const vehicleName = vehicleMatch[1];
          // Find matching pending entry on the same date
          const pending = pendingEntries.find(p => p.description.includes(vehicleName) && new Date(p.date).getTime() === new Date(item.date).getTime());
          if (pending) {
            item.transferDetails = `${pending.paymentSource}: ₹${pending.amount.toLocaleString('en-IN')}`;
            usedPendingIds.add(pending.id);
          }
        }
      }
      
      if (!item.description?.includes('Pending Receivable from sale of') && !item.description?.includes('Advance Received from sale of')) {
        finalCombined.push(item);
      } else if (!usedPendingIds.has(item.id)) {
        // If it wasn't merged for some reason, we still exclude it so it doesn't clutter the UI
        // since the user explicitly said "this entry not require separetly"
      }
    }

    finalCombined.sort((a, b) => {
      const dateA = new Date(a.date);
      const dateB = new Date(b.date);
      dateA.setHours(0, 0, 0, 0);
      dateB.setHours(0, 0, 0, 0);
      const dateDiff = dateB.getTime() - dateA.getTime();
      
      if (dateDiff !== 0) return dateDiff;
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });

    return { success: true, expenses: finalCombined };
  } catch (error) {
    console.error('Failed to load expenses:', error);
    return { success: false, error: 'Failed to load expenses.' };
  }
}

export async function addExpense(formData) {
  try {
    const session = await getSession();
    if (!session) return { success: false, error: 'Unauthorized' };
    
    const userId = session.userId || session.id;
    if (!userId) return { success: false, error: 'Invalid session cookie. Please log out and log back in.' };

    const dbUser = await prisma.user.findUnique({ where: { id: userId } });
    if (!dbUser) return { success: false, error: 'User no longer exists. Please log out and log back in.' };
    
    const isStaff = session.role === 'STAFF';

    const expenseType = formData.get('expenseType'); // 'CAR_EXPENSE' or 'OFFICE_EXPENSE'
    if (isStaff && expenseType === 'INCOME') {
      return { success: false, error: 'Unauthorized: Staff cannot submit Income entries.' };
    }
    const description = formData.get('description');
    const amount = math.round(toDecimal(formData.get('amount')));
    if (amount <= 0) {
      return { success: false, error: 'Amount must be a valid positive number.' };
    }
    const date = new Date(formData.get('date') || Date.now());
    await assertDayNotLocked(formData.get('date') || date);
    
    const vehicleId = formData.get('vehicleId'); // Optional, only if CAR_EXPENSE
    const customerName = formData.get('customerName') || null;
    const customerMobile = formData.get('customerMobile') || null;
    
    const paymentModes = formData.getAll('paymentModes');
    const paymentAccountIds = formData.getAll('paymentAccountIds');
    const paymentAmounts = formData.getAll('paymentAmounts');
    const receivableAccountId = formData.get('receivableAccountId');

    let paymentDataStr = null;
    const payments = [];
    let totalPaid = 0;
    
    if (isStaff && expenseType !== 'INCOME') {
      let requestedCash = 0;
      let requestedBank = 0;

      for (let i = 0; i < paymentModes.length; i++) {
        const amt = math.round(toDecimal(paymentAmounts[i]));
        if (paymentModes[i] && amt > 0) {
          if (paymentModes[i] === 'CASH') {
            payments.push({ mode: 'CASH', accountId: dbUser.accountId, amount: amt });
            requestedCash = math.add(requestedCash, amt);
            totalPaid = math.add(totalPaid, amt);
          } else if (paymentModes[i] === 'BANK') {
            payments.push({ mode: 'BANK', accountId: dbUser.accountId, amount: amt });
            requestedBank = math.add(requestedBank, amt);
            totalPaid = math.add(totalPaid, amt);
          } else if (paymentModes[i] === 'UGHRANI' && paymentAccountIds[i]) {
            payments.push({ mode: 'UGHRANI', accountId: paymentAccountIds[i], amount: amt });
            totalPaid = math.add(totalPaid, amt);
          }
        }
      }

      if (requestedCash > 0 || requestedBank > 0) {
        const account = await prisma.account.findUnique({
          where: { id: dbUser.accountId },
          include: { transactions: true }
        });
        if (!account) return { success: false, error: 'Staff account not found' };

        let cashBalance = Number(account.openingBalance || 0);
        let bankBalance = 0;

        account.transactions.forEach(t => {
          if (t.category !== 'SALARY') {
            if (t.transactionMode === 'CASH') {
              if (t.type === 'CREDIT') cashBalance += Number(t.amount);
              else if (t.type === 'DEBIT') cashBalance -= Number(t.amount);
            } else if (t.transactionMode === 'BANK') {
              if (t.type === 'CREDIT') bankBalance += Number(t.amount);
              else if (t.type === 'DEBIT') bankBalance -= Number(t.amount);
            }
          }
        });

        const availableCash = cashBalance < 0 ? Math.abs(cashBalance) : 0;
        const availableBank = bankBalance < 0 ? Math.abs(bankBalance) : 0;

        if (requestedCash > availableCash) {
          return { success: false, error: `not available balance. Your available CASH Upad is only ₹${availableCash.toLocaleString('en-IN')}.` };
        }
        if (requestedBank > availableBank) {
          return { success: false, error: `not available balance. Your available BANK Upad is only ₹${availableBank.toLocaleString('en-IN')}.` };
        }
      }
    } else {
      for (let i = 0; i < paymentModes.length; i++) {
        const amt = math.round(toDecimal(paymentAmounts[i]));
        if (paymentModes[i] && paymentAccountIds[i] && amt > 0) {
          payments.push({
            mode: paymentModes[i],
            accountId: paymentAccountIds[i],
            amount: amt
          });
          totalPaid = math.add(totalPaid, amt);
        }
      }
    }

    if (expenseType === 'INCOME') {
      if (totalPaid > amount) {
        return { success: false, error: 'Your payment amount cannot be greater than your income amount.' };
      }
      paymentDataStr = JSON.stringify({
        payments,
        receivableAccountId,
        pendingBalance: math.sub(amount, totalPaid)
      });
    } else {
      if (math.round(totalPaid) !== math.round(amount) && payments.length > 0) {
        return { success: false, error: 'For expenses, your payment allocations must exactly match the total expense amount.' };
      }
      paymentDataStr = JSON.stringify({
        payments
      });
    }

    const status = isStaff ? 'PENDING' : 'APPROVED';

    await prisma.$transaction(async (tx) => {
      // 1. Create the Expense Record
      const expense = await tx.expense.create({
        data: {
          expenseType,
          description,
          amount,
          date,
          vehicleId: vehicleId ? vehicleId : null,
          customerName,
          customerMobile,
          status,
          requestedAccountId: null,
          requestedMode: paymentDataStr,
          submittedById: userId
        }
      });

      // 2. Auto-Deduct/Add from Rojmel (ONLY if Admin directly adds it, or if no approval needed)
      if (paymentDataStr && !isStaff) {
        const data = parseRequestedMode(paymentDataStr);
          
          if (expenseType === 'INCOME') {
            for (const p of data.payments) {
              await tx.transaction.create({
                data: {
                  date,
                  transactionMode: p.mode,
                  type: 'CREDIT',
                  amount: p.amount,
                  accountId: p.accountId,
                  category: 'GENERAL',
                  referenceId: expense.id,
                  description: `Income Received: ${description}`
                }
              });
            }
            if (data.pendingBalance > 0 && data.receivableAccountId) {
              await tx.transaction.create({
                data: {
                  date,
                  transactionMode: 'CASH',
                  type: 'DEBIT',
                  amount: data.pendingBalance,
                  accountId: data.receivableAccountId,
                  category: 'GENERAL',
                  referenceId: expense.id,
                  description: `Pending Income Baki: ${description}`
                }
              });
            }
          } else {
            // EXPENSE Mode processing
            let vehicleSuffix = '';
            if (vehicleId) {
              const v = await tx.vehicle.findUnique({ where: { id: vehicleId } });
              if (v) {
                vehicleSuffix = ` - ${v.make} ${v.model} (${v.registration || 'Unregistered'})`;
              }
            }
            for (const p of data.payments) {
              if (p.mode !== 'UGHRANI') {
                await checkSufficientBalance(tx, p.accountId, p.amount);
              }
              await tx.transaction.create({
                data: {
                  date,
                  transactionMode: p.mode === 'UGHRANI' ? 'CASH' : p.mode,
                  type: p.mode === 'UGHRANI' ? 'CREDIT' : 'DEBIT',
                  amount: p.amount,
                  accountId: p.accountId,
                  category: 'EXPENSE',
                  referenceId: expense.id,
                  description: `Auto-Entry (${expenseType === 'CAR_EXPENSE' ? 'Car Repair' : 'Office'}): ${description}${vehicleSuffix}`
                }
              });
            }
          }
        }

        if (vehicleId && status === 'APPROVED') {
          await syncVehicleState(tx, vehicleId);
        }
    }, { maxWait: 15000, timeout: 30000 });

    revalidatePath('/expenses');
    revalidatePath('/history');
    revalidatePath('/');
    revalidatePath('/profit');
    revalidatePath('/dashboard');
    revalidatePath('/inventory');
    revalidatePath('/rojmel');
    return { success: true };
  } catch (error) {
    console.error('Failed to add expense:', error);
    return { success: false, error: error.message || 'Failed to add expense.' };
  }
}

export async function getPendingExpenses() {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') return { success: false, expenses: [] };

    const expenses = await prisma.expense.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'asc' },
      include: {
        vehicle: true,
        submittedBy: true
      }
    });

    return { success: true, expenses: expenses.map(processExpense) };
  } catch (error) {
    console.error('Failed to load pending expenses:', error);
    return { success: false, error: 'Failed to load pending expenses.' };
  }
}

export async function approveExpense(formData) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') return { success: false, error: 'Unauthorized' };
    
    const expenseId = formData.get('expenseId');
    
    await prisma.$transaction(async (tx) => {
      const expense = await tx.expense.findUnique({ 
        where: { id: expenseId },
        include: { vehicle: true }
      });
      if (!expense || expense.status !== 'PENDING') throw new Error('Invalid expense or already processed.');
      await assertDayNotLocked(expense.date, tx);

      const vehicleSuffix = expense.vehicle ? ` - ${expense.vehicle.make} ${expense.vehicle.model} (${expense.vehicle.registration || 'Unregistered'})` : '';

      await tx.expense.update({
        where: { id: expenseId },
        data: { status: 'APPROVED' }
      });

      const parsedMode = parseRequestedMode(expense.requestedMode);
      if (parsedMode.isSplit) {
        const data = parsedMode;
        
        if (expense.expenseType === 'INCOME') {
          for (const p of data.payments) {
            await tx.transaction.create({
              data: {
                date: expense.date,
                transactionMode: p.mode,
                type: 'CREDIT',
                amount: p.amount,
                accountId: p.accountId,
                category: 'GENERAL',
                referenceId: expense.id,
                description: `Income Received: ${expense.description}${vehicleSuffix}`
              }
            });
          }
          if (data.pendingBalance > 0 && data.receivableAccountId) {
            await tx.transaction.create({
              data: {
                date: expense.date,
                transactionMode: 'CASH',
                type: 'DEBIT',
                amount: data.pendingBalance,
                accountId: data.receivableAccountId,
                category: 'GENERAL',
                referenceId: expense.id,
                description: `Pending Income Baki: ${expense.description}${vehicleSuffix}`
              }
            });
          }
        } else {
          // EXPENSE Mode processing
          for (const p of data.payments) {
            let isStaffAccount = false;
            if (p.accountId) {
              const acc = await tx.account.findUnique({ where: { id: p.accountId } });
              isStaffAccount = acc?.type === 'STAFF';
            }

            if (p.mode !== 'UGHRANI' && !isStaffAccount) {
              await checkSufficientBalance(tx, p.accountId, p.amount);
            }
            
            // If UGHRANI (vendor), we CREDIT them (meaning we owe them more).
            // If STAFF (using their Upad), we CREDIT them (meaning their Upad balance drops, they owe us less).
            // Otherwise (Firm Cash/Bank), we DEBIT them (money leaves the firm).
            const isCredit = p.mode === 'UGHRANI' || isStaffAccount;

            await tx.transaction.create({
              data: {
                date: expense.date,
                transactionMode: p.mode === 'UGHRANI' ? 'CASH' : p.mode,
                type: isCredit ? 'CREDIT' : 'DEBIT',
                amount: p.amount,
                accountId: p.accountId,
                category: 'EXPENSE',
                referenceId: expense.id,
                description: `Auto-Entry (${expense.expenseType === 'CAR_EXPENSE' ? 'Car Repair' : 'Office'}): ${expense.description}${vehicleSuffix}`
              }
            });
          }
        }
      } else if (expense.requestedAccountId && expense.requestedMode) {
        // Legacy fallback for old expenses
        if (expense.requestedMode !== 'UGHRANI') {
          await checkSufficientBalance(tx, expense.requestedAccountId, expense.amount);
        }
        await tx.transaction.create({
          data: {
            date: expense.date,
            transactionMode: expense.requestedMode === 'UGHRANI' ? 'CASH' : expense.requestedMode,
            type: expense.requestedMode === 'UGHRANI' ? 'CREDIT' : 'DEBIT',
            amount: expense.amount,
            accountId: expense.requestedAccountId,
            category: 'EXPENSE',
            referenceId: expense.id,
            description: `Auto-Entry (${expense.expenseType === 'CAR_EXPENSE' ? 'Car Repair' : 'Office'}): ${expense.description}${vehicleSuffix}`
          }
        });
      }

      if (expense.vehicleId) {
        await syncVehicleState(tx, expense.vehicleId);
      }
    }, { maxWait: 15000, timeout: 30000 });

    revalidatePath('/expenses');
    revalidatePath('/history');
    revalidatePath('/');
    revalidatePath('/profit');
    revalidatePath('/dashboard');
    revalidatePath('/rojmel');
    revalidatePath('/inventory');
    return { success: true };
  } catch (error) {
    console.error('Failed to approve expense:', error);
    return { success: false, error: error.message || 'Failed to approve expense.' };
  }
}

export async function rejectExpense(formData) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') return { success: false, error: 'Unauthorized' };
    
    const expenseId = formData.get('expenseId');
    
    await prisma.$transaction(async (tx) => {
      const exp = await tx.expense.update({
        where: { id: expenseId },
        data: { status: 'REJECTED' }
      });
      if (exp.vehicleId) {
        await syncVehicleState(tx, exp.vehicleId);
      }
    }, { maxWait: 15000, timeout: 30000 });

    revalidatePath('/expenses');
    revalidatePath('/history');
    revalidatePath('/');
    revalidatePath('/profit');
    revalidatePath('/dashboard');
    return { success: true };
  } catch (error) {
    console.error('Failed to reject expense:', error);
    return { success: false, error: 'Failed to reject expense.' };
  }
}

export async function addTransfer(formData) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') return { success: false, error: 'Unauthorized' };

    const amount = math.round(toDecimal(formData.get('amount')));
    const date = new Date(formData.get('date') || Date.now());
    await assertDayNotLocked(formData.get('date') || date);
    const description = formData.get('description');
    
    const fromAccountId = formData.get('fromAccountId');
    const toAccountId = formData.get('toAccountId');

    if (!fromAccountId || !toAccountId || isNaN(amount) || amount <= 0) {
      return { success: false, error: 'Invalid transfer details' };
    }
    if (fromAccountId === toAccountId) {
      return { success: false, error: 'Cannot transfer to the same account' };
    }
    
    const fromAcc = await prisma.account.findUnique({ where: { id: fromAccountId } });
    const toAcc = await prisma.account.findUnique({ where: { id: toAccountId } });
    if (!fromAcc || !toAcc) {
      return { success: false, error: 'Source or destination account was not found.' };
    }
    const batchId = `TRANSFER_${crypto.randomUUID()}`;
    
    await prisma.$transaction(async (tx) => {
      // 1. DEBIT from the source account (Money OUT)
      await checkSufficientBalance(tx, fromAccountId, amount);
      
      await tx.transaction.create({
        data: {
          date,
          transactionMode: fromAcc.type === 'BANK' ? 'BANK' : 'CASH', 
          type: 'DEBIT',
          amount,
          accountId: fromAccountId,
          category: 'INTERNAL_TRANSFER',
          referenceId: batchId,
          description: `Transfer Out: ${description}`
        }
      });

      // 2. CREDIT to the destination account (Money IN)
      await tx.transaction.create({
        data: {
          date,
          transactionMode: toAcc.type === 'BANK' ? 'BANK' : 'CASH',
          type: 'CREDIT',
          amount,
          accountId: toAccountId,
          category: 'INTERNAL_TRANSFER',
          referenceId: batchId,
          description: `Transfer In: ${description}`
        }
      });
    }, { maxWait: 15000, timeout: 30000 });

    revalidatePath('/expenses');
    revalidatePath('/history');
    revalidatePath('/');
    revalidatePath('/profit');
    revalidatePath('/dashboard');
    revalidatePath('/accounts');
    revalidatePath('/rojmel');
    revalidatePath('/inventory');
    revalidatePath('/export');
    return { success: true };
  } catch (error) {
    console.error('Failed to add transfer:', error);
    return { success: false, error: error.message || 'Failed to complete transfer.' };
  }
}

export async function deleteExpense(expenseId, isRawTx = false) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') return { success: false, error: 'Unauthorized' };

    await prisma.$transaction(async (tx) => {
      // Smart Auto-detection: confirm if expenseId belongs to a raw Transaction or an Expense entity
      let isRaw = isRawTx;
      if (!isRaw) {
        const expCheck = await tx.expense.findUnique({ where: { id: expenseId } });
        if (!expCheck) {
          const txCheck = await tx.transaction.findUnique({ where: { id: expenseId } });
          if (txCheck) isRaw = true;
        }
      } else {
        const txCheck = await tx.transaction.findUnique({ where: { id: expenseId } });
        if (!txCheck) {
          const expCheck = await tx.expense.findUnique({ where: { id: expenseId } });
          if (expCheck) isRaw = false;
        }
      }

      if (isRaw) {
        const txToDelete = await tx.transaction.findUnique({ where: { id: expenseId } });
        if (!txToDelete) return;
        await assertDayNotLocked(txToDelete.date, tx);

        // 1. Truly Symmetric INTERNAL_TRANSFER Deletion (handles both DEBIT and CREDIT views)
        if (txToDelete.category === 'INTERNAL_TRANSFER') {
          const oppositeType = txToDelete.type === 'DEBIT' ? 'CREDIT' : 'DEBIT';
          let pairedLeg = null;

          if (txToDelete.referenceId && !txToDelete.referenceId.includes('→')) {
            pairedLeg = await tx.transaction.findFirst({
              where: {
                referenceId: txToDelete.referenceId,
                id: { not: txToDelete.id },
                category: 'INTERNAL_TRANSFER'
              }
            });
          }

          if (!pairedLeg) {
            const timeWindowStart = new Date(new Date(txToDelete.createdAt).getTime() - 15 * 60 * 1000);
            const timeWindowEnd = new Date(new Date(txToDelete.createdAt).getTime() + 15 * 60 * 1000);
            pairedLeg = await tx.transaction.findFirst({
              where: {
                type: oppositeType,
                category: 'INTERNAL_TRANSFER',
                amount: txToDelete.amount,
                id: { not: txToDelete.id },
                createdAt: { gte: timeWindowStart, lte: timeWindowEnd }
              }
            });
          }

          if (!pairedLeg) {
            pairedLeg = await tx.transaction.findFirst({
              where: {
                type: oppositeType,
                category: 'INTERNAL_TRANSFER',
                amount: txToDelete.amount,
                date: txToDelete.date,
                id: { not: txToDelete.id }
              }
            });
          }

          if (pairedLeg) {
            await tx.transaction.delete({ where: { id: pairedLeg.id } });
          }
          await tx.transaction.delete({ where: { id: expenseId } });
          return;
        }

        // 2. Symmetric UPAD / SALARY / REPAYMENT Deletion
        if (txToDelete.category === 'UPAD_WITHDRAWAL' || txToDelete.category === 'UPAD_REPAYMENT' || txToDelete.category === 'SALARY') {
          let pairedLeg = null;
          if (txToDelete.referenceId) {
            pairedLeg = await tx.transaction.findFirst({
              where: {
                referenceId: txToDelete.referenceId,
                id: { not: txToDelete.id }
              }
            });
          }

          const oppositeUpadType = txToDelete.type === 'DEBIT' ? 'CREDIT' : 'DEBIT';
          if (!pairedLeg) {
            const timeWindowStart = new Date(new Date(txToDelete.createdAt).getTime() - 15 * 60 * 1000);
            const timeWindowEnd = new Date(new Date(txToDelete.createdAt).getTime() + 15 * 60 * 1000);
            pairedLeg = await tx.transaction.findFirst({
              where: {
                type: oppositeUpadType,
                category: txToDelete.category,
                amount: txToDelete.amount,
                id: { not: txToDelete.id },
                createdAt: { gte: timeWindowStart, lte: timeWindowEnd }
              }
            });
          }

          if (!pairedLeg) {
            pairedLeg = await tx.transaction.findFirst({
              where: {
                type: oppositeUpadType,
                category: txToDelete.category,
                amount: txToDelete.amount,
                date: txToDelete.date,
                id: { not: txToDelete.id }
              }
            });
          }

          if (pairedLeg) {
            await tx.transaction.delete({ where: { id: pairedLeg.id } });
          }
          await tx.transaction.delete({ where: { id: expenseId } });
          return;
        }

        // 3. Reversal logic for dynamically linked entities
        if (txToDelete.referenceId) {
          // Check if referenceId is a linked Expense
          const linkedExpense = await tx.expense.findUnique({
            where: { id: txToDelete.referenceId }
          });
          if (linkedExpense) {
            await tx.transaction.deleteMany({ where: { referenceId: linkedExpense.id } });
            await tx.expense.delete({ where: { id: linkedExpense.id } });
            if (linkedExpense.vehicleId) {
              await syncVehicleState(tx, linkedExpense.vehicleId);
            }
            return;
          }

          // Check if referenceId is a linked VehicleToken
          const linkedToken = await tx.vehicleToken.findUnique({
            where: { id: txToDelete.referenceId },
            include: { vehicle: true }
          });
          if (linkedToken) {
            await tx.expense.deleteMany({
              where: {
                expenseType: 'INCOME',
                vehicleId: linkedToken.vehicleId,
                amount: linkedToken.amount,
                customerName: linkedToken.customerName,
                description: { contains: 'Forfeited' }
              }
            });
            await tx.vehicleToken.delete({ where: { id: linkedToken.id } });
            await tx.transaction.deleteMany({ where: { referenceId: linkedToken.id } });
            await syncVehicleState(tx, linkedToken.vehicleId);
            return;
          }

          // Check if referenceId is a linked Vehicle
          const vehicle = await tx.vehicle.findUnique({ where: { id: txToDelete.referenceId } });
          if (vehicle) {
            const descLower = (txToDelete.description || '').toLowerCase();

            // 3a. VEHICLE_SALE settlements & loan agent transfers
            if (txToDelete.category === 'VEHICLE_SALE') {
              const isSettlement = 
                descLower.includes('payment settled') ||
                descLower.includes('received pending payment') ||
                descLower.includes('payment received for pending') ||
                descLower.includes('payment received from') ||
                descLower.includes('transferred to loan agent') ||
                descLower.includes('payment received via loan agent') ||
                descLower.includes('payment received via financier') ||
                descLower.includes('loan agent');

              if (isSettlement) {
                const timeWindowStart = new Date(new Date(txToDelete.createdAt).getTime() - 15 * 60 * 1000);
                const timeWindowEnd = new Date(new Date(txToDelete.createdAt).getTime() + 15 * 60 * 1000);

                let pairedLeg = await tx.transaction.findFirst({
                  where: {
                    referenceId: vehicle.id,
                    amount: txToDelete.amount,
                    category: 'VEHICLE_SALE',
                    id: { not: txToDelete.id },
                    createdAt: { gte: timeWindowStart, lte: timeWindowEnd }
                  }
                });

                if (!pairedLeg) {
                  pairedLeg = await tx.transaction.findFirst({
                    where: {
                      referenceId: vehicle.id,
                      amount: txToDelete.amount,
                      category: 'VEHICLE_SALE',
                      id: { not: txToDelete.id },
                      date: txToDelete.date
                    }
                  });
                }

                if (pairedLeg) {
                  await tx.transaction.delete({ where: { id: pairedLeg.id } });
                }

                // Restore pending balance on the vehicle
                await tx.vehicle.update({
                  where: { id: vehicle.id },
                  data: {
                    salePendingBalance: {
                      increment: txToDelete.amount
                    }
                  }
                });
              }

              await tx.transaction.delete({ where: { id: expenseId } });
              await syncVehicleState(tx, vehicle.id);
              return;
            }

            // 3b. VEHICLE_PURCHASE Paid Pending Udhari payments
            if (txToDelete.category === 'VEHICLE_PURCHASE') {
              const isUdhariPayment =
                descLower.includes('paid pending udhari') ||
                descLower.includes('received payment for udhari');

              if (isUdhariPayment) {
                const timeWindowStart = new Date(new Date(txToDelete.createdAt).getTime() - 15 * 60 * 1000);
                const timeWindowEnd = new Date(new Date(txToDelete.createdAt).getTime() + 15 * 60 * 1000);

                let pairedLeg = await tx.transaction.findFirst({
                  where: {
                    referenceId: vehicle.id,
                    amount: txToDelete.amount,
                    category: 'VEHICLE_PURCHASE',
                    id: { not: txToDelete.id },
                    createdAt: { gte: timeWindowStart, lte: timeWindowEnd }
                  }
                });

                if (!pairedLeg) {
                  pairedLeg = await tx.transaction.findFirst({
                    where: {
                      referenceId: vehicle.id,
                      amount: txToDelete.amount,
                      category: 'VEHICLE_PURCHASE',
                      id: { not: txToDelete.id },
                      date: txToDelete.date
                    }
                  });
                }

                if (pairedLeg) {
                  await tx.transaction.delete({ where: { id: pairedLeg.id } });
                }

                // Restore purchase pending balance on the vehicle
                await tx.vehicle.update({
                  where: { id: vehicle.id },
                  data: {
                    purchasePendingBalance: {
                      increment: txToDelete.amount
                    }
                  }
                });
              }

              await tx.transaction.delete({ where: { id: expenseId } });
              await syncVehicleState(tx, vehicle.id);
              return;
            }

            // 3c. Partner Investment Delete (3 legs)
            const possibleLegs = await tx.transaction.findMany({
              where: { 
                referenceId: vehicle.id, 
                amount: txToDelete.amount,
                date: txToDelete.date
              }
            });
            const leg1 = possibleLegs.find(t => t.category === 'GENERAL' && (t.description.includes('Partnership Investment') || t.description.includes('Paid Pending Investment Share')));
            const leg2 = possibleLegs.find(t => t.category === 'GENERAL' && (t.description.includes('Income: Received from') || t.description.includes('Received Pending Capital')));
            const leg3 = possibleLegs.find(t => t.category === 'VEHICLE_PURCHASE' && (t.description.includes('from Partner Capital') || (t.description.includes('Purchased car') && t.description.includes('Payment'))));

            if (leg1 && leg2 && leg3 && (txToDelete.id === leg1.id || txToDelete.id === leg2.id || txToDelete.id === leg3.id)) {
              await tx.transaction.deleteMany({
                where: { id: { in: [leg1.id, leg2.id, leg3.id] } }
              });

              const partnership = await tx.partnership.findFirst({
                where: { vehicleId: vehicle.id, partnerAccountId: leg1.accountId }
              });
              if (partnership) {
                const newPaidAmount = Math.max(0, Number(partnership.paidAmount) - Number(txToDelete.amount));
                const isInitial = leg1.description.includes('Partnership Investment');
                const newInvestmentAmount = isInitial ? Math.max(0, Number(partnership.investmentAmount) - Number(txToDelete.amount)) : partnership.investmentAmount;
                
                await tx.partnership.update({
                  where: { id: partnership.id },
                  data: {
                    paidAmount: newPaidAmount,
                    investmentAmount: newInvestmentAmount,
                    isInvestmentPaid: newPaidAmount >= newInvestmentAmount
                  }
                });
              }
            } else {
              // 3d. Partner Settlement Payout Delete
              if (txToDelete.category === 'GENERAL' && (txToDelete.description.includes('Paid Full Settlement') || txToDelete.description.includes('Paid Settlement'))) {
                const partnerLedgerDebit = await tx.transaction.findFirst({
                  where: {
                    category: 'GENERAL',
                    type: 'DEBIT',
                    amount: txToDelete.amount,
                    referenceId: txToDelete.referenceId,
                    OR: [
                      { description: { contains: 'Received Full Settlement' } },
                      { description: { contains: 'Received Settlement' } }
                    ]
                  }
                });
                if (partnerLedgerDebit) {
                  await tx.transaction.delete({ where: { id: partnerLedgerDebit.id } });
                }
              }

              // 3e. Token Delete fallback
              if (txToDelete.category === 'GENERAL' && txToDelete.description.startsWith('Token Received:') && txToDelete.referenceId) {
                try {
                  await tx.vehicleToken.delete({ where: { id: txToDelete.referenceId } });
                  await tx.transaction.deleteMany({ where: { referenceId: txToDelete.referenceId } });
                } catch(e) {
                  // Ignored if already deleted
                }
              }

              await tx.transaction.delete({ where: { id: expenseId } });
            }

            await syncVehicleState(tx, vehicle.id);
            return;
          }
        }

        // Reset account openingBalance if user deletes the initial Opening Balance CAPITAL_INJECTION
        if (txToDelete.category === 'CAPITAL_INJECTION' && txToDelete.description === 'Opening Balance') {
          await tx.account.update({
            where: { id: txToDelete.accountId },
            data: { openingBalance: 0 }
          });
        }

        // Generic raw transaction fallback delete
        await tx.transaction.delete({ where: { id: expenseId } });
      } else {
        // Standard expense deletion
        const expToDelete = await tx.expense.findUnique({ where: { id: expenseId } });
        if (expToDelete) await assertDayNotLocked(expToDelete.date, tx);
        await tx.transaction.deleteMany({
          where: { referenceId: expenseId }
        });
        await tx.expense.delete({
          where: { id: expenseId }
        });
        
        if (expToDelete && expToDelete.vehicleId) {
          await syncVehicleState(tx, expToDelete.vehicleId);
        }
      }
    }, { maxWait: 15000, timeout: 30000 });

    revalidatePath('/expenses');
    revalidatePath('/history');
    revalidatePath('/');
    revalidatePath('/profit');
    revalidatePath('/dashboard');
    revalidatePath('/accounts');
    revalidatePath('/rojmel');
    revalidatePath('/inventory');
    revalidatePath('/export');
    return { success: true };
  } catch (error) {
    console.error('Failed to delete expense:', error);
    return { success: false, error: error.message || 'Failed to delete expense.' };
  }
}

export async function updateExpense(expenseId, data, isRawTx = false) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') return { success: false, error: 'Unauthorized' };

    const parsedAmt = math.round(toDecimal(data?.amount));
    if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) {
      return { success: false, error: 'Amount must be a valid positive number.' };
    }
    const parsedDate = new Date(data?.date);
    if (!data?.date || Number.isNaN(parsedDate.getTime())) {
      return { success: false, error: 'Invalid date provided.' };
    }
    await assertDayNotLocked(data.date);

    await prisma.$transaction(async (tx) => {
      // Smart Auto-detection: confirm if expenseId belongs to a raw Transaction or an Expense entity
      let isRaw = isRawTx;
      if (!isRaw) {
        const expCheck = await tx.expense.findUnique({ where: { id: expenseId } });
        if (!expCheck) {
          const txCheck = await tx.transaction.findUnique({ where: { id: expenseId } });
          if (txCheck) isRaw = true;
        }
      } else {
        const txCheck = await tx.transaction.findUnique({ where: { id: expenseId } });
        if (!txCheck) {
          const expCheck = await tx.expense.findUnique({ where: { id: expenseId } });
          if (expCheck) isRaw = false;
        }
      }

      if (isRaw) {
        const txToUpdate = await tx.transaction.findUnique({ where: { id: expenseId } });
        if (!txToUpdate) return;
        await assertDayNotLocked(txToUpdate.date, tx);

        // 1. Truly Symmetric INTERNAL_TRANSFER Update (handles both DEBIT and CREDIT views)
        if (txToUpdate.category === 'INTERNAL_TRANSFER') {
          const newAmount = Math.round(parseFloat(String(data.amount || '0').replace(/,/g, '')) * 100) / 100;
          const newDate = new Date(data.date);
          const cleanDesc = (data.description || txToUpdate.description || '')
            .replace(/^Transfer (Out|In):\s*/i, '')
            .trim();

          const isDebit = txToUpdate.type === 'DEBIT';
          const oppositeType = isDebit ? 'CREDIT' : 'DEBIT';

          let pairedLeg = null;
          if (txToUpdate.referenceId && !txToUpdate.referenceId.includes('→')) {
            pairedLeg = await tx.transaction.findFirst({
              where: {
                referenceId: txToUpdate.referenceId,
                id: { not: txToUpdate.id },
                category: 'INTERNAL_TRANSFER'
              }
            });
          }

          if (!pairedLeg) {
            const timeWindowStart = new Date(new Date(txToUpdate.createdAt).getTime() - 15 * 60 * 1000);
            const timeWindowEnd = new Date(new Date(txToUpdate.createdAt).getTime() + 15 * 60 * 1000);
            pairedLeg = await tx.transaction.findFirst({
              where: {
                type: oppositeType,
                category: 'INTERNAL_TRANSFER',
                amount: txToUpdate.amount,
                id: { not: txToUpdate.id },
                createdAt: { gte: timeWindowStart, lte: timeWindowEnd }
              }
            });
          }

          if (!pairedLeg) {
            pairedLeg = await tx.transaction.findFirst({
              where: {
                type: oppositeType,
                category: 'INTERNAL_TRANSFER',
                amount: txToUpdate.amount,
                date: txToUpdate.date,
                id: { not: txToUpdate.id }
              }
            });
          }

          // Balance check on the paying DEBIT leg
          const debitAccountId = isDebit ? (data.accountId || txToUpdate.accountId) : (pairedLeg ? pairedLeg.accountId : null);
          if (debitAccountId) {
            await checkSufficientBalance(tx, debitAccountId, newAmount, isDebit ? txToUpdate.id : (pairedLeg ? pairedLeg.id : undefined));
          }

          // Update current leg
          const currentUpdateData = {
            amount: newAmount,
            date: newDate,
            description: isDebit ? `Transfer Out: ${cleanDesc}` : `Transfer In: ${cleanDesc}`
          };
          if (data.accountId && data.accountId !== txToUpdate.accountId) {
            const newAcc = await tx.account.findUnique({ where: { id: data.accountId } });
            if (newAcc) {
              currentUpdateData.accountId = data.accountId;
              currentUpdateData.transactionMode = newAcc.type === 'BANK' ? 'BANK' : 'CASH';
            }
          }
          await tx.transaction.update({
            where: { id: txToUpdate.id },
            data: currentUpdateData
          });

          // Update paired leg
          if (pairedLeg) {
            await tx.transaction.update({
              where: { id: pairedLeg.id },
              data: {
                amount: newAmount,
                date: newDate,
                description: pairedLeg.type === 'DEBIT' ? `Transfer Out: ${cleanDesc}` : `Transfer In: ${cleanDesc}`
              }
            });
          }
          return;
        }

        // 2. Token Transaction Handling
        let token = null;
        if (txToUpdate.referenceId) {
          token = await tx.vehicleToken.findUnique({
            where: { id: txToUpdate.referenceId },
            include: { vehicle: true }
          });
        }

        if (token) {
          if (token.status === 'APPLIED') {
            throw new Error('Cannot edit this token because the vehicle has already been sold. Please adjust the vehicle\'s pending balance directly if needed.');
          }

          const newAmount = Math.round(parseFloat(String(data.amount || '0').replace(/,/g, '')) * 100) / 100;
          
          let newAccountId = token.paymentAccountId;
          let newPaymentMode = token.paymentMode;
          if (data.accountId && data.accountId !== txToUpdate.accountId) {
            const newAcc = await tx.account.findUnique({ where: { id: data.accountId }});
            if (newAcc) {
              newAccountId = data.accountId;
              newPaymentMode = newAcc.type === 'BANK' ? 'BANK' : 'CASH';
            }
          }

          // Support transferring token to a different vehicle
          let targetVehicleId = token.vehicleId;
          let targetVehicle = token.vehicle;
          if (data.vehicleId && data.vehicleId !== token.vehicleId) {
            const veh = await tx.vehicle.findUnique({ where: { id: data.vehicleId } });
            if (veh) {
              targetVehicleId = data.vehicleId;
              targetVehicle = veh;
            }
          }

          const newCustomerName = data.customerName?.toString().trim() || token.customerName;
          const newCustomerMobile = data.customerMobile !== undefined ? data.customerMobile?.toString().trim() || null : token.customerMobile;

          // Sync the VehicleToken
          await tx.vehicleToken.update({
            where: { id: token.id },
            data: {
              vehicleId: targetVehicleId,
              customerName: newCustomerName,
              customerMobile: newCustomerMobile,
              amount: newAmount,
              date: new Date(data.date),
              paymentAccountId: newAccountId,
              paymentMode: newPaymentMode
            }
          });

          data.description = `Token Received: ${newCustomerName} for ${targetVehicle.make} ${targetVehicle.model} (${targetVehicle.registration || 'UNREG'})`;

          // If FORFEITED, sync corresponding firm INCOME Expense
          if (token.status === 'FORFEITED') {
            const expenseMatches = await tx.expense.findMany({
              where: { expenseType: 'INCOME' }
            });
            const targetExpense = expenseMatches.find(e => 
              e.description.includes(token.customerName) &&
              e.description.includes('Forfeited')
            );
            if (targetExpense) {
              await tx.expense.update({
                where: { id: targetExpense.id },
                data: {
                  amount: newAmount,
                  date: new Date(data.date),
                  description: `Forfeited Token Income: ${newCustomerName} (Ref: ${targetVehicle.make} ${targetVehicle.registration || 'UNREG'})`,
                  customerName: newCustomerName,
                  customerMobile: newCustomerMobile,
                  requestedAccountId: newAccountId,
                  requestedMode: newPaymentMode
                }
              });
            }
          }

          if (targetVehicleId !== token.vehicleId) {
            await syncVehicleState(tx, token.vehicleId);
            await syncVehicleState(tx, targetVehicleId);
          }
        }

        // Standard raw transaction update data
        const updateData = {
          amount: Math.round(parseFloat(String(data.amount || '0').replace(/,/g, '')) * 100) / 100,
          date: new Date(data.date),
          description: data.description
        };
        if (txToUpdate.type === 'DEBIT') {
          const checkAccountId = data.accountId || txToUpdate.accountId;
          if (checkAccountId) {
            await checkSufficientBalance(tx, checkAccountId, updateData.amount, txToUpdate.id);
          }
        }
        if (data.accountId && data.accountId !== txToUpdate.accountId) {
          const newAcc = await tx.account.findUnique({ where: { id: data.accountId }});
          if (newAcc) {
            updateData.accountId = data.accountId;
            updateData.transactionMode = newAcc.type === 'BANK' ? 'BANK' : 'CASH';
          }
        }
        
        // 3. VEHICLE_PURCHASE: Handle initial vehicle purchase vs udhari payment
        if (txToUpdate.category === 'VEHICLE_PURCHASE' && txToUpdate.referenceId && !txToUpdate.description.includes('Partner')) {
          const diff = updateData.amount - txToUpdate.amount;
          const oldDate = new Date(txToUpdate.date);
          const newDate = updateData.date;
          const dateChanged = oldDate.toISOString().slice(0, 10) !== newDate.toISOString().slice(0, 10);

          const vehicle = await tx.vehicle.findUnique({ where: { id: txToUpdate.referenceId }});
          if (vehicle) {
            const isUdhariPayment =
              txToUpdate.description.includes('Paid Pending Udhari') ||
              txToUpdate.description.includes('Received Payment for Udhari');

            if (isUdhariPayment) {
              // 1. Sync paired udhari transaction
              const timeWindowStart = new Date(new Date(txToUpdate.createdAt).getTime() - 15 * 60 * 1000);
              const timeWindowEnd = new Date(new Date(txToUpdate.createdAt).getTime() + 15 * 60 * 1000);
              let pairedLeg = await tx.transaction.findFirst({
                where: {
                  referenceId: vehicle.id,
                  amount: txToUpdate.amount,
                  category: 'VEHICLE_PURCHASE',
                  id: { not: txToUpdate.id },
                  createdAt: { gte: timeWindowStart, lte: timeWindowEnd }
                }
              });
              if (!pairedLeg) {
                pairedLeg = await tx.transaction.findFirst({
                  where: {
                    referenceId: vehicle.id,
                    amount: txToUpdate.amount,
                    category: 'VEHICLE_PURCHASE',
                    id: { not: txToUpdate.id },
                    date: txToUpdate.date
                  }
                });
              }
              if (pairedLeg) {
                await tx.transaction.update({
                  where: { id: pairedLeg.id },
                  data: {
                    amount: updateData.amount,
                    date: updateData.date
                  }
                });
              }

              // 2. Adjust pending balance (guard against overpaying beyond remaining pending)
              if (diff !== 0) {
                if (diff > Number(vehicle.purchasePendingBalance || 0) + 1) {
                  throw new Error(`Updated payment exceeds remaining udhari balance (Max extra: ₹${Number(vehicle.purchasePendingBalance || 0).toLocaleString('en-IN')}).`);
                }
                await tx.vehicle.update({
                  where: { id: vehicle.id },
                  data: {
                    purchasePendingBalance: {
                      decrement: diff
                    }
                  }
                });
              }
            } else {
              // Direct firm vehicle purchase
              const vehicleUpdateData = {};
              if (diff !== 0) {
                vehicleUpdateData.purchasePrice = Number(vehicle.purchasePrice) + diff;
              }
              if (dateChanged) {
                vehicleUpdateData.purchaseDate = newDate;
              }
              if (Object.keys(vehicleUpdateData).length > 0) {
                await tx.vehicle.update({
                  where: { id: vehicle.id },
                  data: vehicleUpdateData
                });
              }
            }
          }
        }
        
        // 4. VEHICLE_SALE: Handle initial vehicle sale vs settlement payment
        if (txToUpdate.category === 'VEHICLE_SALE' && txToUpdate.referenceId) {
          const diff = updateData.amount - txToUpdate.amount;
          const oldDate = new Date(txToUpdate.date);
          const newDate = updateData.date;
          const dateChanged = oldDate.toISOString().slice(0, 10) !== newDate.toISOString().slice(0, 10);

          const vehicle = await tx.vehicle.findUnique({ where: { id: txToUpdate.referenceId }});
          if (vehicle) {
            const descLower = (txToUpdate.description || '').toLowerCase();
            const isSettlement = 
              descLower.includes('payment settled') ||
              descLower.includes('received pending payment') ||
              descLower.includes('payment received for pending') ||
              descLower.includes('payment received from') ||
              descLower.includes('transferred to loan agent') ||
              descLower.includes('payment received via loan agent') ||
              descLower.includes('payment received via financier') ||
              descLower.includes('loan agent');

            if (isSettlement) {
              // 1. Sync paired settlement transaction
              const timeWindowStart = new Date(new Date(txToUpdate.createdAt).getTime() - 15 * 60 * 1000);
              const timeWindowEnd = new Date(new Date(txToUpdate.createdAt).getTime() + 15 * 60 * 1000);
              let pairedLeg = await tx.transaction.findFirst({
                where: {
                  referenceId: vehicle.id,
                  amount: txToUpdate.amount,
                  category: 'VEHICLE_SALE',
                  id: { not: txToUpdate.id },
                  createdAt: { gte: timeWindowStart, lte: timeWindowEnd }
                }
              });
              if (!pairedLeg) {
                pairedLeg = await tx.transaction.findFirst({
                  where: {
                    referenceId: vehicle.id,
                    amount: txToUpdate.amount,
                    category: 'VEHICLE_SALE',
                    id: { not: txToUpdate.id },
                    date: txToUpdate.date
                  }
                });
              }
              if (pairedLeg) {
                await tx.transaction.update({
                  where: { id: pairedLeg.id },
                  data: {
                    amount: updateData.amount,
                    date: updateData.date
                  }
                });
              }

              // 2. Adjust pending balance (guard against exceeding remaining receivable)
              if (diff !== 0) {
                if (diff > Number(vehicle.salePendingBalance || 0) + 1) {
                  throw new Error(`Updated settlement exceeds remaining pending receivable (Max extra: ₹${Number(vehicle.salePendingBalance || 0).toLocaleString('en-IN')}).`);
                }
                await tx.vehicle.update({
                  where: { id: vehicle.id },
                  data: {
                    salePendingBalance: {
                      decrement: diff
                    }
                  }
                });
              }
            } else {
              // Direct vehicle sale entry
              const vehicleUpdateData = {};
              const vehicleSaleDateStr = vehicle.saleDate ? new Date(vehicle.saleDate).toISOString().slice(0, 10) : '';
              const newDateStr = newDate.toISOString().slice(0, 10);
              const shouldSyncSaleDate = dateChanged || (vehicleSaleDateStr !== newDateStr);

              if (shouldSyncSaleDate) {
                vehicleUpdateData.saleDate = newDate;
              }
              if (diff !== 0 && txToUpdate.description.includes('Auto-Entry: Sold')) {
                vehicleUpdateData.salePrice = (Number(vehicle.salePrice) || 0) + diff;
                vehicleUpdateData.profit = (Number(vehicle.profit) || 0) + diff;
              }

              if (Object.keys(vehicleUpdateData).length > 0) {
                await tx.vehicle.update({
                  where: { id: vehicle.id },
                  data: vehicleUpdateData
                });
              }

              // Cascade date change to all sibling sale transactions and partner shares
              if (shouldSyncSaleDate) {
                await tx.transaction.updateMany({
                  where: {
                    referenceId: vehicle.id,
                    category: 'VEHICLE_SALE',
                    id: { not: txToUpdate.id }
                  },
                  data: { date: newDate }
                });

                await tx.transaction.updateMany({
                  where: {
                    referenceId: vehicle.id,
                    category: 'GENERAL',
                    OR: [
                      { description: { startsWith: 'Auto-Entry: Profit Share' } },
                      { description: { startsWith: 'Auto-Entry: Loss Share' } }
                    ]
                  },
                  data: { date: newDate }
                });
              }
            }
          }
        }

        // 5. Smart Cascade for Settlement Payout Edits
        if (txToUpdate.category === 'GENERAL' && (txToUpdate.description.includes('Paid Full Settlement') || txToUpdate.description.includes('Paid Settlement'))) {
          const partnerLedgerDebit = await tx.transaction.findFirst({
            where: {
              category: 'GENERAL',
              type: 'DEBIT',
              amount: txToUpdate.amount,
              referenceId: txToUpdate.referenceId,
              OR: [
                { description: { contains: 'Received Full Settlement' } },
                { description: { contains: 'Received Settlement' } }
              ]
            }
          });

          if (partnerLedgerDebit) {
            await tx.transaction.update({
              where: { id: partnerLedgerDebit.id },
              data: { amount: updateData.amount, date: updateData.date }
            });
          }
        }
        
        // 6. Smart Cascade for UPAD / SALARY
        if (txToUpdate.category === 'UPAD_WITHDRAWAL' || txToUpdate.category === 'UPAD_REPAYMENT' || txToUpdate.category === 'SALARY') {
          let partnerLeg = null;
          if (txToUpdate.referenceId) {
            partnerLeg = await tx.transaction.findFirst({
              where: {
                referenceId: txToUpdate.referenceId,
                id: { not: txToUpdate.id }
              }
            });
          }
          if (!partnerLeg) {
            const timeWindowStart = new Date(new Date(txToUpdate.createdAt).getTime() - 15 * 60 * 1000);
            const timeWindowEnd = new Date(new Date(txToUpdate.createdAt).getTime() + 15 * 60 * 1000);
            partnerLeg = await tx.transaction.findFirst({
              where: {
                category: txToUpdate.category,
                amount: txToUpdate.amount,
                id: { not: txToUpdate.id },
                createdAt: { gte: timeWindowStart, lte: timeWindowEnd }
              }
            });
          }
          if (!partnerLeg) {
            partnerLeg = await tx.transaction.findFirst({
              where: {
                category: txToUpdate.category,
                amount: txToUpdate.amount,
                date: txToUpdate.date,
                id: { not: txToUpdate.id }
              }
            });
          }
          if (partnerLeg) {
            await tx.transaction.update({
              where: { id: partnerLeg.id },
              data: { amount: updateData.amount, date: updateData.date }
            });
          }
        }
        
        let isPartnerInvestment = false;
        let partnerLegs = [];
        
        if (txToUpdate.referenceId) {
          const extractPaymentSuffix = (desc) => {
            const match = desc.match(/- Payment (\d+)$/);
            return match ? match[0] : '';
          };
          const suffix = extractPaymentSuffix(txToUpdate.description);
          
          const possibleLegs = await tx.transaction.findMany({
            where: { 
              referenceId: txToUpdate.referenceId, 
              amount: txToUpdate.amount,
              description: { contains: suffix }
            }
          });
          
          const leg1 = possibleLegs.find(t => t.category === 'GENERAL' && (t.description.includes('Partnership Capital Investment') || t.description.includes('Paid Pending Investment Share') || t.description.includes('Partnership Investment')));
          const leg2 = possibleLegs.find(t => t.category === 'GENERAL' && (t.description.includes('Income: Received from') || t.description.includes('Received Pending Capital')));
          const leg3 = possibleLegs.find(t => t.category === 'VEHICLE_PURCHASE' && (t.description.includes('from Partner Capital') || (t.description.includes('Purchased car') && t.description.includes('Payment'))));
          
          if (leg1 && leg2 && leg3 && (txToUpdate.id === leg1.id || txToUpdate.id === leg2.id || txToUpdate.id === leg3.id)) {
            isPartnerInvestment = true;
            partnerLegs = [leg1, leg2, leg3];
          }
        }

        if (isPartnerInvestment) {
          for (const leg of partnerLegs) {
            await tx.transaction.update({
              where: { id: leg.id },
              data: { amount: updateData.amount, date: updateData.date }
            });
          }
          
          await tx.transaction.update({
            where: { id: expenseId },
            data: updateData
          });
          
          const leg1 = partnerLegs.find(t => t.category === 'GENERAL' && (t.description.includes('Partnership Capital Investment') || t.description.includes('Partnership Investment') || t.description.includes('Paid Pending Investment Share')));
          const partnership = await tx.partnership.findFirst({
            where: { vehicleId: txToUpdate.referenceId, partnerAccountId: leg1.accountId }
          });
          
          if (partnership) {
            const diff = Number(updateData.amount) - Number(txToUpdate.amount);
            const isInitial = leg1.description.includes('Partnership Investment');
            const newPaid = Number(partnership.paidAmount) + diff;
            const newInvestment = isInitial ? Number(partnership.investmentAmount) + diff : partnership.investmentAmount;
            
            await tx.partnership.update({
              where: { id: partnership.id },
              data: {
                paidAmount: newPaid,
                investmentAmount: newInvestment,
                isInvestmentPaid: newPaid >= newInvestment
              }
            });
          }
        } else {
          await tx.transaction.update({
            where: { id: expenseId },
            data: updateData
          });
        }
          
        if (txToUpdate.referenceId) {
          await syncVehicleState(tx, txToUpdate.referenceId);
        }
      } else {
        // Standard expense update
        const expToUpdate = await tx.expense.findUnique({ where: { id: expenseId }});
        if (!expToUpdate) throw new Error('Expense record not found.');
        await assertDayNotLocked(expToUpdate.date, tx);

        if (expToUpdate.description && expToUpdate.description.startsWith('Forfeited Token Income:')) {
          const tokens = await tx.vehicleToken.findMany({
             where: { status: 'FORFEITED' },
             include: { vehicle: true }
          });
          const matchedToken = tokens.find(t => 
            t.customerName &&
            expToUpdate.description.includes(t.customerName) &&
            expToUpdate.description.includes(`(Ref: ${t.vehicle?.make || ''} ${t.vehicle?.registration || 'UNREG'})`)
          );

          if (matchedToken) {
            const newAmount = Math.round(parseFloat(String(data.amount || '0').replace(/,/g, '')) * 100) / 100;
            const newCustomerName = data.customerName || matchedToken.customerName;
            
            // 1. Update the VehicleToken
            await tx.vehicleToken.update({
               where: { id: matchedToken.id },
               data: { 
                 amount: newAmount, 
                 customerName: newCustomerName,
                 customerMobile: data.customerMobile || matchedToken.customerMobile
               }
            });

            // 2. Update the Expense record
            const updateData = {
              amount: newAmount,
              date: new Date(data.date),
              description: `Forfeited Token Income: ${newCustomerName} (Ref: ${matchedToken.vehicle.make} ${matchedToken.vehicle.registration})`,
              customerName: newCustomerName,
              customerMobile: data.customerMobile || null
            };

            if (data.accountId && data.accountId !== expToUpdate.requestedAccountId) {
              const newAcc = await tx.account.findUnique({ where: { id: data.accountId }});
              if (newAcc) {
                updateData.requestedAccountId = data.accountId;
                updateData.requestedMode = newAcc.type === 'BANK' ? 'BANK' : 'CASH';
              }
            }

            await tx.expense.update({
              where: { id: expenseId },
              data: updateData
            });

            // 3. Update the Transaction linked to the Token
            const tokenTxs = await tx.transaction.findMany({ where: { referenceId: matchedToken.id } });
            if (tokenTxs.length === 1) {
              const txUpdateData = {
                amount: newAmount,
                date: new Date(data.date),
                description: `Token Received: ${newCustomerName} for ${matchedToken.vehicle.make} ${matchedToken.vehicle.model} (${matchedToken.vehicle.registration || 'UNREG'})`
              };
              if (data.accountId) {
                const newTokAcc = await tx.account.findUnique({ where: { id: data.accountId } });
                if (newTokAcc) {
                  txUpdateData.accountId = data.accountId;
                  txUpdateData.transactionMode = newTokAcc.type === 'BANK' ? 'BANK' : 'CASH';
                }
              }
              await tx.transaction.update({
                where: { id: tokenTxs[0].id },
                data: txUpdateData
              });
            }
            return; // Finished token sync
          }
        }

        const updateData = {
          amount: Math.round(parseFloat(String(data.amount || '0').replace(/,/g, '')) * 100) / 100,
          date: new Date(data.date),
          description: data.description,
          vehicleId: data.vehicleId || null,
          customerName: data.customerName || null,
          customerMobile: data.customerMobile || null
        };
        if (data.accountId) {
          const newAcc = await tx.account.findUnique({ where: { id: data.accountId }});
          if (newAcc) {
            let modeStr = newAcc.type === 'BANK' ? 'BANK' : newAcc.type === 'UGHRANI' ? 'UGHRANI' : 'CASH';
            
            // Check if existing requestedMode is a JSON string
            const parsedMode = parseRequestedMode(expToUpdate.requestedMode);
            if (parsedMode.isSplit && parsedMode.payments.length === 1) {
              const updatedPayments = [{
                ...parsedMode.payments[0],
                accountId: data.accountId,
                mode: modeStr,
                amount: updateData.amount
              }];
              updateData.requestedMode = JSON.stringify({
                payments: updatedPayments,
                pendingBalance: parsedMode.pendingBalance
              });
            } else if (!parsedMode.isSplit) {
              updateData.requestedAccountId = data.accountId;
              updateData.requestedMode = modeStr;
            }
          }
        }
        await tx.expense.update({
          where: { id: expenseId },
          data: updateData
        });
        
        if (expToUpdate.vehicleId) {
          await syncVehicleState(tx, expToUpdate.vehicleId);
        }
        if (updateData.vehicleId && updateData.vehicleId !== expToUpdate.vehicleId) {
          await syncVehicleState(tx, updateData.vehicleId);
        }
        
        // Sync VehicleToken if this is a forfeited token income
        if (expToUpdate.description && expToUpdate.description.startsWith('Auto-Forfeited Token Income:')) {
          const match = expToUpdate.description.match(/Auto-Forfeited Token Income: (.*?) \(Ref:/);
          if (match) {
            const customerName = match[1];
            // Find the forfeited token that matches the vehicle and customer
            const tokenToUpdate = await tx.vehicleToken.findFirst({
              where: { 
                vehicleId: expToUpdate.vehicleId, 
                customerName: customerName,
                status: 'FORFEITED' 
              }
            });
            if (tokenToUpdate) {
               await tx.vehicleToken.update({
                 where: { id: tokenToUpdate.id },
                 data: { amount: updateData.amount }
               });
            }
          }
        }
        
        const txs = await tx.transaction.findMany({ where: { referenceId: expenseId } });
        const updatedVehicle = updateData.vehicleId ? await tx.vehicle.findUnique({ where: { id: updateData.vehicleId } }) : null;
        const vehicleSuffix = updatedVehicle ? ` - ${updatedVehicle.make} ${updatedVehicle.model} (${updatedVehicle.registration || 'Unregistered'})` : '';
        const carPrefix = expToUpdate.expenseType === 'CAR_EXPENSE' ? 'Car Repair' : 'Office';
        const cleanBaseDesc = (data.description || '').replace(/^Auto-Entry\s*(\([^)]*\))?:\s*/, '').replace(/\s*-\s*[A-Z0-9\s]+(\([A-Z0-9\s]+\))?$/, '');
        const newTxDesc = expToUpdate.expenseType === 'INCOME'
          ? `Income Received: ${data.description}`
          : `Auto-Entry (${carPrefix}): ${cleanBaseDesc}${vehicleSuffix}`;

        if (txs.length === 1) {
          const txUpdateData = {
            amount: Math.round(parseFloat(String(data.amount || '0').replace(/,/g, '')) * 100) / 100,
            date: new Date(data.date),
            description: newTxDesc
          };
          const parsedMode = parseRequestedMode(updateData.requestedMode);
          if (!parsedMode.isSplit && updateData.requestedMode) {
            if (updateData.requestedAccountId) txUpdateData.accountId = updateData.requestedAccountId;
            txUpdateData.transactionMode = updateData.requestedMode;
          } else if (parsedMode.isSplit) {
            if (parsedMode.payments.length === 1) {
              txUpdateData.accountId = parsedMode.payments[0].accountId;
              txUpdateData.transactionMode = parsedMode.payments[0].mode === 'UGHRANI' ? 'CASH' : parsedMode.payments[0].mode;
              if (expToUpdate.expenseType !== 'INCOME') {
                txUpdateData.type = parsedMode.payments[0].mode === 'UGHRANI' ? 'CREDIT' : 'DEBIT';
              }
            }
          }
          if (txs[0].type === 'DEBIT' && txUpdateData.type !== 'CREDIT') {
             await checkSufficientBalance(tx, txUpdateData.accountId || txs[0].accountId, txUpdateData.amount, txs[0].id);
          }
          await tx.transaction.update({
            where: { id: txs[0].id },
            data: txUpdateData
          });
        } else if (txs.length > 1) {
          const oldTotal = txs.reduce((sum, t) => sum + Number(t.amount || 0), 0);
          const newTotal = updateData.amount;
          const ratio = (oldTotal > 0 && newTotal > 0 && oldTotal !== newTotal) ? (newTotal / oldTotal) : 1;

          let allocated = 0;
          for (let idx = 0; idx < txs.length; idx++) {
            const t = txs[idx];
            const newLegAmt = (ratio !== 1)
              ? (idx === txs.length - 1
                  ? Math.max(0, Math.round((newTotal - allocated) * 100) / 100)
                  : Math.round((Number(t.amount) * ratio) * 100) / 100)
              : Number(t.amount);
            allocated += newLegAmt;

            if (t.type === 'DEBIT') {
              await checkSufficientBalance(tx, t.accountId, newLegAmt, t.id);
            }

            await tx.transaction.update({
              where: { id: t.id },
              data: { 
                date: new Date(data.date),
                description: newTxDesc,
                amount: newLegAmt
              }
            });
          }
        }
      }
    }, { maxWait: 15000, timeout: 30000 });

    revalidatePath('/expenses');
    revalidatePath('/history');
    revalidatePath('/');
    revalidatePath('/profit');
    revalidatePath('/dashboard');
    revalidatePath('/accounts');
    revalidatePath('/rojmel');
    revalidatePath('/inventory');
    revalidatePath('/export');
    return { success: true };
  } catch (error) {
    console.error('Failed to update expense:', error);
    return { success: false, error: error.message || 'Failed to update expense.' };
  }
}

export async function attachVehicleToExpense(expenseId, vehicleId) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') return { success: false, error: 'Unauthorized' };

    await prisma.$transaction(async (tx) => {
      const exp = await tx.expense.findUnique({ where: { id: expenseId } });
      if (!exp) throw new Error('Expense record not found');

      const oldVehicleId = exp.vehicleId;
      const targetVehicleId = vehicleId || null;

      const vehicle = targetVehicleId ? await tx.vehicle.findUnique({ where: { id: targetVehicleId } }) : null;
      const vehicleSuffix = vehicle ? ` - ${vehicle.make} ${vehicle.model} (${vehicle.registration || 'Unregistered'})` : '';

      // Update Expense (preserve INCOME; revert CAR_EXPENSE to OFFICE_EXPENSE when detached)
      const nextExpenseType = targetVehicleId
        ? (exp.expenseType === 'INCOME' ? 'INCOME' : 'CAR_EXPENSE')
        : (exp.expenseType === 'CAR_EXPENSE' ? 'OFFICE_EXPENSE' : exp.expenseType);

      await tx.expense.update({
        where: { id: expenseId },
        data: { 
          vehicleId: targetVehicleId,
          expenseType: nextExpenseType
        }
      });

      // Sync vehicle Khata repair totals
      if (oldVehicleId) await syncVehicleState(tx, oldVehicleId);
      if (targetVehicleId && targetVehicleId !== oldVehicleId) await syncVehicleState(tx, targetVehicleId);

      // Update linked Transaction(s)
      const txs = await tx.transaction.findMany({ where: { referenceId: expenseId } });
      const carPrefix = targetVehicleId ? 'Car Repair' : (exp.expenseType === 'CAR_EXPENSE' ? 'Car Repair' : 'Office');
      const cleanBaseDesc = (exp.description || '').replace(/^Auto-Entry\s*(\([^)]*\))?:\s*/, '').replace(/\s*-\s*[A-Z0-9\s]+(\([A-Z0-9\s]+\))?$/, '');
      const newTxDesc = `Auto-Entry (${carPrefix}): ${cleanBaseDesc}${vehicleSuffix}`;

      for (const t of txs) {
        await tx.transaction.update({
          where: { id: t.id },
          data: { description: newTxDesc }
        });
      }
    }, { maxWait: 15000, timeout: 30000 });

    revalidatePath('/expenses');
    revalidatePath('/export');
    revalidatePath('/history');
    revalidatePath('/inventory');
    revalidatePath('/profit');
    return { success: true };
  } catch (error) {
    console.error('Failed to attach vehicle to expense:', error);
    return { success: false, error: error.message || 'Failed to attach vehicle' };
  }
}

