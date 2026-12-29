'use server';

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { checkSufficientBalance } from '@/lib/balanceCheck';
import { requireAdmin } from '@/lib/authGuard';
import { syncVehicleState } from './syncVehicle';
import { toDecimal, math } from '@/lib/math';
import { assertDayNotLocked } from '@/lib/dailyClosing';
import crypto from 'crypto';

export async function giveAdvance(formData) {
  try {
    await requireAdmin();
    const accountId = formData.get('accountId');
    const amount = math.round(toDecimal(formData.get('amount')));
    const dateStr = formData.get('date');
    const description = formData.get('description');
    const sourceAccountId = formData.get('sourceAccountId');
    const isSalary = formData.get('isSalary') === 'true';
    const agentBalanceType = formData.get('agentBalanceType');

    const txDate = dateStr ? new Date(dateStr) : new Date();
    if (!accountId || !sourceAccountId || !Number.isFinite(amount) || amount <= 0 || Number.isNaN(txDate.getTime())) {
      throw new Error('Invalid input');
    }
    await assertDayNotLocked(dateStr || txDate);

    // Get the source account to know if it's CASH or BANK
    const sourceAcc = await prisma.account.findUnique({ where: { id: sourceAccountId } });
    if (!sourceAcc) throw new Error('Source account not found');

    const targetAcc = await prisma.account.findUnique({ where: { id: accountId } });
    if (!targetAcc) throw new Error('Recipient account not found');

    const baseDescription1 = description ? description : (isSalary ? 'Salary Paid' : 'Advance (Upad) Given');
    const finalDescription1 = `${baseDescription1} - ${targetAcc.name}`;

    const baseDescription2 = isSalary ? `Salary Paid to Staff` : `Advance Given to Staff/Mechanic`;
    const finalDescription2 = description ? `${description} - ${targetAcc.name}` : `${baseDescription2} - ${targetAcc.name}`;

    await prisma.$transaction(async (tx) => {
      // Serialize identical submissions per recipient+source+amount to block 4G double/triple taps
      const lockKey = `hm_upad_${accountId}_${sourceAccountId}_${amount}_${isSalary ? 'SAL' : 'UPAD'}`;
      try {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
      } catch {}

      const recentDup = await tx.transaction.findFirst({
        where: {
          accountId,
          amount,
          category: isSalary ? 'SALARY' : 'UPAD_WITHDRAWAL',
          date: txDate,
          description: finalDescription1,
          createdAt: { gte: new Date(Date.now() - 60_000) },
        },
        select: { id: true },
      });
      if (recentDup) {
        throw new Error('Duplicate entry blocked: this exact advance/salary was just saved seconds ago.');
      }

      await checkSufficientBalance(tx, sourceAccountId, amount);
      
      const batchId = crypto.randomUUID();

      // 1. Target Account (STAFF / LOAN AGENT / VENDOR)
      // For Loan Agents (DSA_AGENT / FINANCIER), giving them money increases our receivable from them (+ CREDIT).
      // For Staff, Uchak, and Vendors, giving them advance creates a DEBIT.
      const isLoanAgent = targetAcc.type === 'DSA_AGENT' || targetAcc.type === 'FINANCIER';
      const targetTxType = isLoanAgent ? 'CREDIT' : 'DEBIT';

      await tx.transaction.create({
        data: {
          date: txDate,
          transactionMode: agentBalanceType || (sourceAcc.type === 'BANK' ? 'BANK' : 'CASH'),
          type: targetTxType,
          amount,
          accountId, // The STAFF / UPAD person
          category: isSalary ? 'SALARY' : 'UPAD_WITHDRAWAL',
          referenceId: batchId,
          description: finalDescription1
        }
      });

      // 2. DEBIT Source Account (Money goes OUT of our bank/cash, so balance goes DOWN)
      // Note: In this system, money leaving a CASH/BANK account is a DEBIT.
      await tx.transaction.create({
        data: {
          date: txDate,
          transactionMode: sourceAcc.type === 'BANK' ? 'BANK' : 'CASH',
          type: 'DEBIT', // Money leaving
          amount,
          accountId: sourceAccountId, // The Bank/Cash account
          category: isSalary ? 'SALARY' : 'UPAD_WITHDRAWAL',
          referenceId: batchId,
          description: finalDescription2
        }
      });
    });

    revalidatePath('/upad');
    revalidatePath('/accounts');
    revalidatePath('/history');
    revalidatePath('/rojmel');
    return { success: true };
  } catch (error) {
    console.error('Failed to give advance:', error);
    return { success: false, error: error.message || 'Failed to give advance.' };
  }
}

export async function settleBill(formData) {
  try {
    await requireAdmin();
    const accountId = formData.get('accountId');
    const amount = math.round(toDecimal(formData.get('amount')));
    const dateStr = formData.get('date');
    const description = formData.get('description');
    const sourceAccountId = formData.get('sourceAccountId');
    const agentBalanceType = formData.get('agentBalanceType');

    const txDate = dateStr ? new Date(dateStr) : new Date();
    if (!accountId || !sourceAccountId || !Number.isFinite(amount) || amount <= 0 || Number.isNaN(txDate.getTime())) {
      throw new Error('Invalid input');
    }
    await assertDayNotLocked(dateStr || txDate);

    // Get the source account to know if it's CASH or BANK
    const sourceAcc = await prisma.account.findUnique({ where: { id: sourceAccountId } });
    if (!sourceAcc) throw new Error('Source account not found');

    const vendorAcc = await prisma.account.findUnique({ where: { id: accountId } });
    if (!vendorAcc) throw new Error('Vendor account not found');

    const baseDescription = description ? description : 'Bill Settled / Paid to Vendor';
    const finalDescription = `${baseDescription} - ${vendorAcc.name}`;

    await prisma.$transaction(async (tx) => {
      const lockKey = `hm_settle_${accountId}_${sourceAccountId}_${amount}`;
      try {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
      } catch {}

      const recentDup = await tx.transaction.findFirst({
        where: {
          accountId,
          amount,
          date: txDate,
          description: finalDescription,
          createdAt: { gte: new Date(Date.now() - 60_000) },
        },
        select: { id: true },
      });
      if (recentDup) {
        throw new Error('Duplicate entry blocked: this exact settlement was just saved seconds ago.');
      }

      if (amount > 0 && sourceAccountId) {
        await checkSufficientBalance(tx, sourceAccountId, amount);
      }
      
      // 1. Transaction on Vendor / Agent Account:
      // If the account is a Loan Agent (DSA_AGENT / FINANCIER) or an account with a negative opening balance,
      // paying them money reduces our debt to them (moving -7L -> -6L), which requires CREDIT (+)!
      // If the account has positive credit from work billed (e.g. UGHRANI), paying them DEBITS their ledger towards 0.
      const isNegativeDebt = vendorAcc.type === 'DSA_AGENT' || vendorAcc.type === 'FINANCIER' || Number(vendorAcc.openingBalance) < 0;
      const targetType = isNegativeDebt ? 'CREDIT' : 'DEBIT';

      const batchId = crypto.randomUUID();

      await tx.transaction.create({
        data: {
          date: dateStr ? new Date(dateStr) : new Date(),
          transactionMode: agentBalanceType || (sourceAcc.type === 'BANK' ? 'BANK' : 'CASH'),
          type: targetType,
          amount,
          accountId, // The UPAD / Agent person
          category: 'UPAD_REPAYMENT',
          referenceId: batchId,
          description: finalDescription
        }
      });

      // 2. DEBIT Source Account (Money goes OUT of our bank/cash)
      await tx.transaction.create({
        data: {
          date: dateStr ? new Date(dateStr) : new Date(),
          transactionMode: sourceAcc.type === 'BANK' ? 'BANK' : 'CASH',
          type: 'DEBIT', // Money leaving
          amount,
          accountId: sourceAccountId, // The Bank/Cash account
          category: 'UPAD_REPAYMENT',
          referenceId: batchId,
          description: finalDescription
        }
      });
    });

    revalidatePath('/upad');
    revalidatePath('/accounts');
    revalidatePath('/rojmel');
    return { success: true };
  } catch (error) {
    console.error('Failed to settle bill:', error);
    return { success: false, error: error.message || 'Failed to settle bill.' };
  }
}

export async function receiveAgentCarPayment(formData) {
  try {
    await requireAdmin();

    const vehicleId = formData.get('vehicleId');
    const agentAccountId = formData.get('agentAccountId');
    const isDirectCustomer = formData.get('isDirectCustomer') === 'true' || !agentAccountId || agentAccountId === 'DIRECT_CUSTOMER';
    const customerName = formData.get('customerName')?.toString().trim();
    const customerMobile = formData.get('customerMobile')?.toString().trim();
    const ledgerAccountId = formData.get('ledgerAccountId');
    const rawAmount = formData.get('amount')?.toString() || '0';
    const amount = math.round(toDecimal(rawAmount));
    const dateStr = formData.get('date');
    const description = formData.get('description')?.toString().trim();
    
    if (amount <= 0 || !ledgerAccountId) {
      return { success: false, error: 'Please enter a valid amount and destination account.' };
    }

    if (!isDirectCustomer && (!agentAccountId || agentAccountId === 'DIRECT_CUSTOMER')) {
      return { success: false, error: 'Please select a valid person or party account.' };
    }

    const date = dateStr ? new Date(dateStr) : new Date();
    if (Number.isNaN(date.getTime())) return { success: false, error: 'Invalid date.' };
    await assertDayNotLocked(dateStr || date);

    await prisma.$transaction(async (tx) => {
      let vehicle = null;
      let vehicleDetails = '';
      
      // 1. Fetch Vehicle (row-locked to prevent concurrent over-settlement) and Update Pending Balance
      if (vehicleId) {
        try {
          await tx.$queryRaw`SELECT id FROM "Vehicle" WHERE id = ${vehicleId} FOR UPDATE`;
        } catch {}
        vehicle = await tx.vehicle.findUnique({ 
          where: { id: vehicleId },
          include: { receivableAccount: true }
        });
        if (vehicle) {
          const currentPending = Number(vehicle.salePendingBalance || 0);
          if (amount > currentPending + 1.0) {
            throw new Error(`Payment amount (₹${amount.toLocaleString('en-IN')}) exceeds remaining pending receivable (₹${Math.round(currentPending).toLocaleString('en-IN')}).`);
          }
          vehicleDetails = ` (Ref: ${vehicle.make} ${vehicle.model} ${vehicle.registration || 'UNREG'})`;
          await tx.vehicle.update({
            where: { id: vehicleId },
            data: {
              salePendingBalance: Math.max(0, currentPending - amount)
            }
          });
        }
      }

      // 2. Destination Cash/Bank Account (Money In)
      const ledgerAcc = await tx.account.findUnique({ where: { id: ledgerAccountId } });
      if (!ledgerAcc) throw new Error('Destination Cash/Bank account not found.');

      const agentAcc = (!isDirectCustomer && agentAccountId && agentAccountId !== 'DIRECT_CUSTOMER')
        ? await tx.account.findUnique({ where: { id: agentAccountId } })
        : null;

      const payerName = isDirectCustomer
        ? (customerName || vehicle?.customerName || 'Direct Customer')
        : (agentAcc?.name || 'Party');

      const finalDescription = vehicle
        ? `Received Pending Payment for ${vehicle.make} ${vehicle.model} (${vehicle.registration || 'UNREG'}) - Settled by ${payerName}${description ? ` (${description})` : ''}`
        : (description 
          ? `Received Pending Car Payment - ${payerName}${vehicleDetails}${description ? ` - ${description}` : ''}`
          : `Received Pending Car Payment - ${payerName}${vehicleDetails}`);

      // Transaction into Cash/Bank
      // Note: Category is 'VEHICLE_SALE' so it NEVER inflates Operating Income / Monthly Profit!
      await tx.transaction.create({
        data: {
          date,
          transactionMode: ledgerAcc.type === 'BANK' ? 'BANK' : 'CASH',
          type: 'CREDIT',
          amount,
          accountId: ledgerAccountId,
          category: 'VEHICLE_SALE',
          referenceId: vehicle ? vehicle.id : (agentAcc ? agentAcc.id : null),
          description: finalDescription
        }
      });

      // 3. If Direct Customer, check if the vehicle had a linked customer/receivable account (e.g. Ughrani Customer)
      if (isDirectCustomer) {
        if (vehicle?.receivableAccountId) {
          await tx.transaction.create({
            data: {
              date,
              transactionMode: ledgerAcc.type === 'BANK' ? 'BANK' : 'CASH',
              type: 'CREDIT',
              amount,
              accountId: vehicle.receivableAccountId,
              category: 'VEHICLE_SALE',
              referenceId: vehicle.id,
              description: `Auto-Entry: Customer Payment Settled for ${vehicle.make} ${vehicle.model} (${vehicle.registration || 'UNREG'})`
            }
          });
        }
      } else if (agentAcc) {
        // 4. Settle Agent/Uchak/Staff Account
        const isStaff = agentAcc.type === 'STAFF';
        const isLoanAgent = ['DSA_AGENT', 'FINANCIER'].includes(agentAcc.type);
        await tx.transaction.create({
          data: {
            date,
            transactionMode: ledgerAcc.type === 'BANK' ? 'BANK' : 'CASH',
            type: isLoanAgent ? 'DEBIT' : 'CREDIT',
            amount,
            accountId: agentAcc.id,
            category: isStaff ? 'UPAD_REPAYMENT' : 'VEHICLE_SALE',
            referenceId: vehicle ? vehicle.id : null,
            description: isStaff 
              ? `Payment Received (Money In) - ${description || ''}`
              : `Auto-Entry: Agent Car Payment Settled - ${description || 'Money Received'}${vehicleDetails}`
          }
        });
      }

      // 5. Keep vehicle financials perfectly in sync
      if (vehicle) {
        await syncVehicleState(tx, vehicle.id);
      }
    });

    revalidatePath('/accounts');
    revalidatePath('/expenses');
    revalidatePath('/inventory');
    revalidatePath('/profit');
    revalidatePath('/history');
    revalidatePath('/rojmel');
    
    return { success: true };
  } catch (error) {
    console.error('Failed to receive agent payment:', error);
    return { success: false, error: error.message || 'Failed to record agent payment.' };
  }
}



export async function receiveAdvancePayment(formData) {
  try {
    await requireAdmin();

    const accountId = formData.get('accountId');
    const destinationAccountId = formData.get('destinationAccountId');
    const rawAmount = formData.get('amount')?.toString() || '0';
    const amount = math.round(toDecimal(rawAmount));
    const dateStr = formData.get('date');
    const description = formData.get('description');
    
    if (amount <= 0 || !accountId || !destinationAccountId) {
      return { success: false, error: 'Invalid input parameters.' };
    }

    const date = new Date(dateStr || Date.now());
    await assertDayNotLocked(dateStr || date);

    await prisma.$transaction(async (tx) => {
      const upadAcc = await tx.account.findUnique({ where: { id: accountId } });
      const destAcc = await tx.account.findUnique({ where: { id: destinationAccountId } });
      
      if (!upadAcc || !destAcc) throw new Error('Account not found');

      const batchId = crypto.randomUUID();

      // 1. CREDIT Destination Account (Money enters our bank/cash)
      await tx.transaction.create({
        data: {
          date,
          transactionMode: destAcc.type === 'BANK' ? 'BANK' : 'CASH',
          type: 'CREDIT',
          amount,
          accountId: destinationAccountId,
          category: 'UPAD_REPAYMENT',
          referenceId: batchId,
          description: description || `Payment Received from ${upadAcc.name}`
        }
      });

      // 2. CREDIT UPAD Account (Reduce what they owe us)
      await tx.transaction.create({
        data: {
          date,
          transactionMode: destAcc.type === 'BANK' ? 'BANK' : 'CASH',
          type: 'CREDIT',
          amount,
          accountId: accountId,
          category: 'UPAD_REPAYMENT',
          referenceId: batchId,
          description: `Payment Received (Money In)`
        }
      });
    });

    revalidatePath('/accounts');
    revalidatePath('/rojmel');
    
    return { success: true };
  } catch (error) {
    console.error('Failed to receive advance payment:', error);
    return { success: false, error: error.message || 'Failed to receive payment.' };
  }
}
