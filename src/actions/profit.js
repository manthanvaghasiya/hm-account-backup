'use server';

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { getAllExpenses, getAllIncome } from './history';
import { checkSufficientBalance } from '@/lib/balanceCheck';
import { requireAdmin } from '@/lib/authGuard';
import { syncVehicleState } from './syncVehicle';
import { getIstMonthBounds } from '@/lib/monthHelper';
import { math, toDecimal } from '@/lib/math';

export async function getMonthlyProfitData(year, monthIndex) {
  try {
    await requireAdmin();
    // Generate exact IST (Asia/Kolkata) month bounds regardless of server UTC timezone
    const bounds = getIstMonthBounds(year, monthIndex);
    const startDate = bounds.startDate;
    const endDate = bounds.endDate;
    year = bounds.year;
    monthIndex = bounds.month;

    // Run all 6 independent monthly queries in parallel (cuts remote DB wait ~5x!)
    const startIso = startDate.toISOString();
    const endIso = endDate.toISOString();
    const [
      soldVehicles,
      officeExpenses,
      inStockVehicles,
      ledgerExpRes,
      ledgerIncRes,
      allAccounts,
    ] = await Promise.all([
      prisma.vehicle.findMany({
        where: {
          status: 'SOLD',
          saleDate: { gte: startIso, lte: endIso }
        },
        include: {
          partnerships: { include: { partnerAccount: true } },
          expenses: true
        },
        orderBy: { saleDate: 'desc' }
      }),
      prisma.expense.findMany({
        where: {
          expenseType: 'OFFICE_EXPENSE',
          date: { gte: startIso, lte: endIso }
        },
        select: { id: true, description: true, amount: true, date: true },
        orderBy: { date: 'desc' }
      }),
      prisma.vehicle.findMany({
        where: { status: 'IN_STOCK' },
        select: {
          purchasePrice: true,
          purchasePendingBalance: true,
          partnerships: { select: { investmentAmount: true } }
        }
      }),
      getAllExpenses(year, monthIndex),
      getAllIncome(year, monthIndex),
      prisma.account.findMany({
        select: { id: true, name: true, type: true }
      }),
    ]);

    const inStockCount = inStockVehicles.length;
    const inStockValue = inStockVehicles.reduce((sum, v) => {
      const partnerInvestment = math.sum(v.partnerships?.map((p) => p.investmentAmount || 0) || []);
      const firmPending = math.round(v.purchasePendingBalance || 0);
      return math.add(sum, Math.max(0, math.sub(math.sub(v.purchasePrice || 0, partnerInvestment), firmPending)));
    }, 0);

    // 5. Process calculations (skip payout query when 0 vehicles sold this month)
    const soldVehicleIds = soldVehicles.map(v => v.id);
    const allProfitPayouts = soldVehicleIds.length > 0
      ? await prisma.transaction.findMany({
          where: {
            referenceId: { in: soldVehicleIds },
            category: 'GENERAL',
            type: 'DEBIT',
            account: { type: { in: ['BANK', 'CASH'] } },
            OR: [
              { description: { contains: 'Paid Full Settlement' } },
              { description: { contains: 'Paid Settlement' } },
              { description: { contains: 'Settlement' } }
            ]
          },
          select: { referenceId: true, description: true, amount: true }
        })
      : [];

    let totalGrossProfit = 0;
    let totalPartnerDeductions = 0;

    const processedVehicles = soldVehicles.map(v => {
      // carProfit is the Net Profit for this specific car (Sale - Cost - Repairs)
      const carProfit = Number(v.profit || 0);
      
      // We calculate the Gross Profit (Sale - Purchase) for Ledger / UI purposes
      const carGrossProfit = math.sub(v.salePrice || 0, v.purchasePrice || 0);
      totalGrossProfit = math.add(totalGrossProfit, carGrossProfit);

      // Calculate Partner Share for this car (based on actual settled profit if full settlement exists, else standard formula)
      let carPartnerShare = 0;
      if (v.partnerships && v.partnerships.length > 0) {
        v.partnerships.forEach(p => {
          const partnerPayouts = (allProfitPayouts || []).filter(t => 
            t.referenceId === v.id && 
            (p.partnerAccount?.name ? (t.description.includes(p.partnerAccount.name) || v.partnerships.length === 1) : true)
          );
          const isSettled = partnerPayouts.length > 0;

          let share = 0;
          if (isSettled) {
            const actualPaid = math.sum(partnerPayouts.map(t => t.amount || 0));
            const capitalInvested = math.round(p.paidAmount || p.investmentAmount || 0);
            if (actualPaid > capitalInvested) {
              share = Math.max(0, math.sub(actualPaid, capitalInvested));
            } else {
              share = actualPaid;
            }
          } else {
            share = math.div(math.mul(carGrossProfit, p.profitSharePercentage || 0), 100);
          }

          if (share > 0) {
            carPartnerShare = math.add(carPartnerShare, share);
          }
        });
      }
      totalPartnerDeductions = math.add(totalPartnerDeductions, carPartnerShare);

      return {
        ...v,
        purchasePrice: Number(v.purchasePrice),
        salePrice: Number(v.salePrice),
        purchasePendingBalance: Number(v.purchasePendingBalance),
        salePendingBalance: Number(v.salePendingBalance || 0),
        legacyExpenses: Number(v.legacyExpenses || 0),
        profit: carProfit,
        partnerShare: carPartnerShare,
        netOurProfit: carGrossProfit - carPartnerShare,
        expenses: v.expenses?.map(e => ({
          ...e,
          amount: Number(e.amount)
        })) || [],
        partnerships: v.partnerships?.map(p => ({
          ...p,
          investmentAmount: Number(p.investmentAmount),
          profitSharePercentage: Number(p.profitSharePercentage),
          paidAmount: Number(p.paidAmount || 0),
          partnerAccount: p.partnerAccount ? {
            ...p.partnerAccount,
            openingBalance: Number(p.partnerAccount.openingBalance),
            profitShare: Number(p.partnerAccount.profitShare || 0)
          } : undefined
        })) || []
      };
    });

    const processedOfficeExpenses = officeExpenses.map(exp => ({
      id: exp.id,
      description: exp.description,
      amount: Number(exp.amount),
      date: exp.date
    }));

    const ledgerExpenses = ledgerExpRes?.expenses;
    const ledgerIncome = ledgerIncRes?.income;

    // Pure Cash-Basis Calculations for Dashboard
    let totalOfficeExpenseAmount = 0;
    let totalCarExpenseAmount = 0;
    let totalAdvanceAmount = 0;

    const { calculateCashBasisExpense, calculateCashBasisIncome } = require('@/lib/cashBasis');

    const totalLedgerExpenses = ledgerExpenses?.reduce((sum, exp) => {
      const cashBasisAmount = calculateCashBasisExpense(exp, allAccounts);
      if (cashBasisAmount <= 0) return sum;

      const isAdvance = (exp.rawCategory === 'UPAD_WITHDRAWAL' || exp.rawCategory === 'UPAD_REPAYMENT' || exp.rawCategory === 'SALARY');
      
      if (isAdvance) {
        totalAdvanceAmount = math.add(totalAdvanceAmount, cashBasisAmount);
      } else if (exp.expenseType === 'OFFICE_EXPENSE') {
        totalOfficeExpenseAmount = math.add(totalOfficeExpenseAmount, cashBasisAmount);
      } else if (exp.expenseType === 'CAR_EXPENSE') {
        totalCarExpenseAmount = math.add(totalCarExpenseAmount, cashBasisAmount);
      } else if (exp.expenseType === 'PARTNER_SETTLEMENT') {
        // Exclude partner capital/profit settlement from firm operational expenses
      } else {
        totalOfficeExpenseAmount = math.add(totalOfficeExpenseAmount, cashBasisAmount); // Fallback
      }

      return math.add(sum, cashBasisAmount);
    }, 0) || 0;

    // Firm Car Profit (Gross Profit minus Partner Deductions) for Overview card
    const netCarProfit = math.sub(totalGrossProfit, totalPartnerDeductions);
    const netProfit = math.sub(math.sub(math.sub(netCarProfit, totalOfficeExpenseAmount), totalCarExpenseAmount), totalAdvanceAmount);

    const rawOperatingIncome = ledgerIncome?.reduce((sum, inc) => math.add(sum, calculateCashBasisIncome(inc, allAccounts)), 0) || 0;
    
    const totalLedgerIncome = math.add(rawOperatingIncome, Math.max(0, netCarProfit));

    // Founders distribution uses the exact same cash-basis operating income (excluding UPAD_WITHDRAWAL,
    // UPAD_REPAYMENT, SALARY, CAPITAL_INJECTION, transfers, tokens, and internal auto-entries) plus firm net car profit minus expenses.
    const founderNetProfit = math.sub(math.add(rawOperatingIncome, netCarProfit), totalLedgerExpenses);

    return {
      success: true,
      data: {
        totalGrossProfit,
        totalPartnerDeductions,
        netCarProfit: totalGrossProfit - totalPartnerDeductions,
        totalOfficeExpenseAmount,
        totalCarExpenseAmount,
        totalAdvanceAmount,
        netProfit,
        inStockCount,
        inStockValue,
        soldCount: soldVehicles.length,
        totalLedgerIncome,
        totalLedgerExpenses,
        founderNetProfit,
        vehicles: processedVehicles,
        officeExpenses: processedOfficeExpenses
      }
    };
  } catch (error) {
    console.error('Failed to get monthly profit data:', error);
    return { success: false, error: 'Failed to calculate profit data.' };
  }
}

export async function getPendingPayables() {
  try {
    await requireAdmin();
    const [pendingVehicles, pendingReceivablesVehicles, accountsRaw] = await Promise.all([
      prisma.vehicle.findMany({
        where: { purchasePendingBalance: { gt: 0 } },
        select: {
          id: true,
          make: true,
          model: true,
          registration: true,
          purchaseDate: true,
          purchasePendingBalance: true,
          payableAccountId: true,
          payableAccount: { select: { name: true, type: true } }
        },
        orderBy: { purchaseDate: 'desc' }
      }),
      prisma.vehicle.findMany({
        where: { salePendingBalance: { gt: 0 }, status: 'SOLD' },
        select: {
          id: true,
          make: true,
          model: true,
          registration: true,
          saleDate: true,
          salePendingBalance: true,
          receivableAccountId: true,
          receivableAccount: { select: { name: true, type: true } }
        },
        orderBy: { saleDate: 'desc' }
      }),
      prisma.account.findMany({
        where: { type: { in: ['CASH', 'BANK'] } },
        orderBy: { name: 'asc' }
      })
    ]);

    // Serialize
    const payables = pendingVehicles.map(v => ({
      id: v.id,
      make: v.make,
      model: v.model,
      registration: v.registration,
      purchaseDate: v.purchaseDate,
      pendingBalance: Number(v.purchasePendingBalance),
      payableAccountId: v.payableAccountId,
      payableAccountName: v.payableAccount?.name || 'Unknown Account',
      payableAccountType: v.payableAccount?.type || 'UNKNOWN'
    }));

    const receivables = pendingReceivablesVehicles.map(v => ({
      id: v.id,
      make: v.make,
      model: v.model,
      registration: v.registration,
      saleDate: v.saleDate,
      pendingBalance: Number(v.salePendingBalance),
      receivableAccountId: v.receivableAccountId,
      receivableAccountName: v.receivableAccount?.name || 'Unknown Agent/Buyer',
      receivableAccountType: v.receivableAccount?.type || 'UNKNOWN'
    }));

    const accounts = accountsRaw.map(acc => ({
      ...acc,
      openingBalance: Number(acc.openingBalance),
      profitShare: Number(acc.profitShare || 0)
    }));

    return { success: true, payables, receivables, accounts };
  } catch (error) {
    console.error('Failed to get pending payables:', error);
    return { success: false, error: 'Failed to load pending payables.' };
  }
}

export async function payPendingBalance(formData) {
  try {
    await requireAdmin();
    const vehicleId = formData.get('vehicleId');
    const amount = toDecimal(formData.get('amount')).toNumber();
    const mode = formData.get('mode'); // 'CASH' or 'BANK'
    const paymentAccountId = formData.get('paymentAccountId');
    const paymentType = formData.get('paymentType') || 'PAYABLE';

    const rawDate = formData.get('date');
    const paymentDate = rawDate ? new Date(rawDate) : new Date();
    const customNote = formData.get('description');

    if (!vehicleId || !Number.isFinite(amount) || amount <= 0 || !mode || !paymentAccountId || Number.isNaN(paymentDate.getTime())) {
      return { success: false, error: 'Invalid payment details.' };
    }

    await prisma.$transaction(async (tx) => {
      try {
        await tx.$queryRaw`SELECT id FROM "Vehicle" WHERE id = ${vehicleId} FOR UPDATE`;
      } catch {}
      const vehicle = await tx.vehicle.findUnique({
        where: { id: vehicleId }
      });

      let directCustomerAccount = null;
      if (!vehicle) {
        directCustomerAccount = await tx.account.findUnique({
          where: { id: vehicleId }
        });
        if (!directCustomerAccount) {
          throw new Error('Vehicle or Account not found');
        }
      }
      
      if (paymentType === 'RECEIVABLE') {
        let currentPending = Number(vehicle?.salePendingBalance || 0);
        const targetAccountId = vehicle?.receivableAccountId || (directCustomerAccount ? directCustomerAccount.id : null);
        if (targetAccountId) {
          const recAccTxs = await tx.transaction.findMany({
            where: { accountId: targetAccountId },
            select: { type: true, amount: true }
          });
          let customerBalance = 0;
          for (const t of recAccTxs) {
            customerBalance += (t.type === 'DEBIT' ? Number(t.amount) : -Number(t.amount));
          }
          if (customerBalance > 0) {
            currentPending = Math.max(currentPending, customerBalance);
          }
        }

        if (amount > currentPending + 1.0) {
          throw new Error(`Payment amount (₹${amount.toLocaleString('en-IN')}) cannot exceed pending balance (₹${Math.round(currentPending).toLocaleString('en-IN')})`);
        }

        if (directCustomerAccount) {
          const customerDisplayName = directCustomerAccount.name.replace(/\s*\(Customer\)/i, '').trim();
          if (mode === 'AGENT') {
            const agentAcc = await tx.account.findUnique({ where: { id: paymentAccountId } });
            if (!agentAcc || !['DSA_AGENT', 'FINANCIER'].includes(agentAcc.type)) {
              throw new Error('Please select a valid Loan Agent or Financier account.');
            }
            await tx.transaction.create({
              data: {
                date: paymentDate,
                transactionMode: 'BANK',
                type: 'CREDIT',
                amount: amount,
                accountId: directCustomerAccount.id,
                category: 'VEHICLE_SALE',
                description: customNote 
                  ? (customNote.toLowerCase().includes('loan agent') ? customNote : `Transferred to Loan Agent (${agentAcc.name}): ${customNote}`)
                  : `Transferred to Loan Agent (${agentAcc.name}) for customer ${customerDisplayName}`
              }
            });
            await tx.transaction.create({
              data: {
                date: paymentDate,
                transactionMode: 'BANK',
                type: 'CREDIT',
                amount: amount,
                accountId: agentAcc.id,
                category: 'VEHICLE_SALE',
                description: `Payment Received via Loan Agent (${agentAcc.name}) for customer ${customerDisplayName}`
              }
            });
          } else {
            await tx.transaction.create({
              data: {
                date: paymentDate,
                transactionMode: mode,
                type: 'CREDIT',
                amount: amount,
                accountId: paymentAccountId,
                category: 'VEHICLE_SALE',
                description: customNote || `Received Pending Payment from Customer ${customerDisplayName}`
              }
            });
            await tx.transaction.create({
              data: {
                date: paymentDate,
                transactionMode: mode,
                type: 'CREDIT',
                amount: amount,
                accountId: directCustomerAccount.id,
                category: 'VEHICLE_SALE',
                description: `Payment Received from Customer ${customerDisplayName}`
              }
            });
          }
          return;
        }

        if (mode === 'AGENT') {
          // Transfer pending balance from Customer to Loan Agent
          const agentAcc = await tx.account.findUnique({
            where: { id: paymentAccountId }
          });
          if (!agentAcc || !['DSA_AGENT', 'FINANCIER'].includes(agentAcc.type)) {
            throw new Error('Please select a valid Loan Agent or Financier account.');
          }

          const customerAccount = vehicle.receivableAccountId
            ? await tx.account.findUnique({ where: { id: vehicle.receivableAccountId } })
            : null;
          const customerDisplayName = vehicle.customerName || customerAccount?.name?.replace(/\s*\(Customer\)/i, '') || 'Customer';

          // 1. Credit the customer ledger to balance out their pending receivable
          if (vehicle.receivableAccountId) {
            await tx.transaction.create({
              data: {
                date: paymentDate,
                transactionMode: 'BANK',
                type: 'CREDIT',
                amount: amount,
                accountId: vehicle.receivableAccountId,
                category: 'VEHICLE_SALE',
                referenceId: vehicleId,
                description: customNote 
                  ? (customNote.toLowerCase().includes('loan agent') ? customNote : `Transferred to Loan Agent (${agentAcc.name}): ${customNote}`)
                  : `Transferred to Loan Agent (${agentAcc.name}) for ${vehicle.make} ${vehicle.model} (${vehicle.registration || 'Unregistered'})`
              }
            });
          }

          // 2. CREDIT the Loan Agent account (Loan Agent gave/paid money for this car loan: + amount)
          await tx.transaction.create({
            data: {
              date: paymentDate,
              transactionMode: 'BANK',
              type: 'CREDIT',
              amount: amount,
              accountId: agentAcc.id,
              category: 'VEHICLE_SALE',
              referenceId: vehicleId,
              description: `Payment Received via Loan Agent (${agentAcc.name}) for ${vehicle.make} ${vehicle.model} (${vehicle.registration || 'Unregistered'}) [Customer: ${customerDisplayName}]`
            }
          });

          // 3. Clear the pending balance on the vehicle (the loan agent has paid the car's bill)
          await tx.vehicle.update({
            where: { id: vehicleId },
            data: {
              salePendingBalance: {
                decrement: amount
              }
            }
          });

          await syncVehicleState(tx, vehicleId);
        } else {
          // Add to our cash/bank (CREDIT because we are receiving money)
          await tx.transaction.create({
            data: {
              date: paymentDate,
              transactionMode: mode,
              type: 'CREDIT', 
              amount: amount,
              accountId: paymentAccountId,
              category: 'VEHICLE_SALE',
              referenceId: vehicleId,
              description: customNote 
                ? (customNote.toLowerCase().includes('pending') ? customNote : `Received Pending Payment: ${customNote}`)
                : `Received Pending Payment for ${vehicle.make} ${vehicle.model} (${vehicle.registration || 'Unregistered'})`
            }
          });

          // If the vehicle was linked to a receivable account (e.g. agent or customer), settle that ledger
          if (vehicle.receivableAccountId) {
            const recAcc = await tx.account.findUnique({
              where: { id: vehicle.receivableAccountId },
              select: { id: true, type: true }
            });
            const isLoanAgent = recAcc && ['DSA_AGENT', 'FINANCIER'].includes(recAcc.type);

            await tx.transaction.create({
              data: {
                date: paymentDate,
                transactionMode: mode,
                type: isLoanAgent ? 'DEBIT' : 'CREDIT',
                amount: amount,
                accountId: vehicle.receivableAccountId,
                category: 'VEHICLE_SALE',
                referenceId: vehicleId,
                description: isLoanAgent
                  ? `Auto-Entry: Loan Disbursement Received from ${vehicle.make} ${vehicle.model} (${vehicle.registration || 'Unregistered'})`
                  : `Payment Received for Pending Sale of ${vehicle.make} ${vehicle.model}`
              }
            });
          }

          // Reduce the pending sale balance on the vehicle
          await tx.vehicle.update({
            where: { id: vehicleId },
            data: {
              salePendingBalance: {
                decrement: amount
              }
            }
          });

          await syncVehicleState(tx, vehicleId);
        }
      } else {
        let currentPending = Number(vehicle.purchasePendingBalance || 0);
        if (vehicle.payableAccountId) {
          const payAccTxs = await tx.transaction.findMany({
            where: { accountId: vehicle.payableAccountId },
            select: { type: true, amount: true }
          });
          let vendorBalance = 0;
          for (const t of payAccTxs) {
            vendorBalance += (t.type === 'CREDIT' ? Number(t.amount) : -Number(t.amount));
          }
          if (vendorBalance > 0) {
            currentPending = Math.max(currentPending, vendorBalance);
          }
        }

        if (amount > currentPending + 1.0) {
          throw new Error(`Payment amount (₹${amount.toLocaleString('en-IN')}) cannot exceed pending balance (₹${Math.round(currentPending).toLocaleString('en-IN')})`);
        }

        await checkSufficientBalance(tx, paymentAccountId, amount);

        // Deduct from our cash/bank (DEBIT to the payment account because we are spending money)
        await tx.transaction.create({
          data: {
            date: paymentDate,
            transactionMode: mode,
            type: 'DEBIT', 
            amount: amount,
            accountId: paymentAccountId, 
            category: 'VEHICLE_PURCHASE',
            referenceId: vehicleId,
            description: customNote 
              ? (customNote.toLowerCase().includes('udhari') ? customNote : `Auto-Entry: Paid Pending Udhari: ${customNote}`)
              : `Auto-Entry: Paid Pending Udhari for ${vehicle.make} ${vehicle.model} (${vehicle.registration || 'Unregistered'})`
          }
        });

        // If the vehicle was linked to a payable Vendor account, debit that vendor account (We owe them less)
        if (vehicle.payableAccountId) {
          await tx.transaction.create({
            data: {
              date: paymentDate,
              transactionMode: mode,
              type: 'DEBIT',
              amount: amount,
              accountId: vehicle.payableAccountId,
              category: 'VEHICLE_PURCHASE',
              referenceId: vehicleId,
              description: `Auto-Entry: Received Payment for Udhari on ${vehicle.make} ${vehicle.model}`
            }
          });
        }

        // Reduce the pending purchase balance on the vehicle
        await tx.vehicle.update({
          where: { id: vehicleId },
          data: {
            purchasePendingBalance: {
              decrement: amount
            }
          }
        });

        await syncVehicleState(tx, vehicleId);
      }
    });

    revalidatePath('/profit');
    revalidatePath('/inventory');
    revalidatePath('/accounts');
    revalidatePath('/rojmel');
    revalidatePath('/history');

    return { success: true };
  } catch (error) {
    console.error('Failed to process pending balance:', error);
    return { success: false, error: error.message || 'Failed to process payment.' };
  }
}

export async function getFoundersData(year, monthIndex) {
  try {
    await requireAdmin();
    const founders = await prisma.account.findMany({
      where: { type: 'PARTNER' },
      select: { id: true, name: true, profitShare: true }
    });
    
    let dateFilter = {};
    if (year !== undefined && monthIndex !== undefined) {
      const { startDate: gte, endDate: lte } = getIstMonthBounds(year, monthIndex);
      dateFilter = { gte: gte.toISOString(), lte: lte.toISOString() };
    }

    const founderIds = founders.map(f => f.id);
    const allFounderTxs = founderIds.length > 0
      ? await prisma.transaction.findMany({
          where: {
            accountId: { in: founderIds },
            ...(year !== undefined ? { date: dateFilter } : {})
          },
          select: { id: true, accountId: true, date: true, type: true, amount: true, transactionMode: true, description: true },
          orderBy: { date: 'desc' }
        })
      : [];

    const txsByAccount = new Map();
    for (const t of allFounderTxs) {
      const bucket = txsByAccount.get(t.accountId);
      if (bucket) bucket.push(t);
      else txsByAccount.set(t.accountId, [t]);
    }

    const result = [];
    for (const acc of founders) {
      const txs = txsByAccount.get(acc.id) || [];
      
      let monthDebits = 0;
      let monthCredits = 0;
      txs.forEach(t => {
        if (t.type === 'DEBIT') monthDebits += Number(t.amount);
        else if (t.type === 'CREDIT' && !t.description.startsWith('Auto-Entry: Profit Earned')) monthCredits += Number(t.amount); // Exclude auto-profit so it represents actual capital deposited
      });
      
      // Filter recent UPAR transactions (DEBIT)
      const recentUpar = txs
        .filter(t => t.type === 'DEBIT')
        .slice(0, 5)
        .map(t => ({
          id: t.id,
          date: t.date,
          amount: Number(t.amount),
          mode: t.transactionMode,
          description: t.description || 'Upad'
        }));
      
      // Auto-heal legacy founder percentages
      let finalProfitShare = Number(acc.profitShare || 0);
      const lowerName = acc.name.toLowerCase();
      if ((lowerName === 'bhaudip' || lowerName === 'bhavdip') && finalProfitShare === 0) {
        await prisma.account.update({ where: { id: acc.id }, data: { profitShare: 90 } });
        finalProfitShare = 90;
      } else if (lowerName === 'afeel' && finalProfitShare === 0) {
        await prisma.account.update({ where: { id: acc.id }, data: { profitShare: 10 } });
        finalProfitShare = 10;
      }

      if (finalProfitShare > 0) {
        result.push({
          id: acc.id,
          name: acc.name,
          profitShare: finalProfitShare,
          upadTaken: monthDebits,
          capitalDeposited: monthCredits,
          recentUpar
        });
      }
    }

    return { success: true, founders: result };
  } catch (error) {
    console.error('Error fetching founders data:', error);
    return { success: false, error: error.message };
  }
}
