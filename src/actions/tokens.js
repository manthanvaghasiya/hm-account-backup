'use server'

import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/authGuard';
import { revalidatePath } from 'next/cache';
import { syncVehicleState } from './syncVehicle';
import { sendAutoDealNotification, buildBookingTokenMessage } from '@/lib/messaging';
import { markDraftAgreementsOutdated } from '@/lib/agreementStatus';
import { toDecimal, math } from '@/lib/math';
import { assertDayNotLocked } from '@/lib/dailyClosing';
import { scheduleAutoDriveDocsMirror } from '@/lib/autoDriveSync';

/**
 * Record a new Advance Booking Token
 */
export async function addToken(formData) {
  try {
    const actor = await requireAdmin();

    const vehicleId = formData.get('vehicleId');
    const rawPartyType = formData.get('partyType')?.toString().trim().toUpperCase();
    const partyType = rawPartyType === 'DEALER' ? 'DEALER' : 'CUSTOMER';
    const customerName = formData.get('customerName')?.toString().trim();
    const customerMobile = formData.get('customerMobile')?.toString().trim() || null;
    let uploadedDocs = [];
    const uploadedDocsRaw = formData.get('uploadedDocsJson');
    if (uploadedDocsRaw) {
      try {
        const parsedDocs = JSON.parse(uploadedDocsRaw);
        if (Array.isArray(parsedDocs)) uploadedDocs = parsedDocs;
      } catch {}
    }
    const agreedSalePriceStr = formData.get('agreedSalePrice');
    const agreedSalePrice = agreedSalePriceStr ? toDecimal(agreedSalePriceStr).toNumber() : null;
    if (agreedSalePrice !== null && (!Number.isFinite(agreedSalePrice) || agreedSalePrice <= 0)) {
      return { success: false, error: 'Agreed sale price must be a valid positive number.' };
    }
    const confirmDuplicate = formData.get('confirmDuplicate') === 'true';
    const overrideExisting = formData.get('overrideExisting') === 'true';

    // Parse dynamic payments (Split Cash / Bank support)
    const paymentModes = formData.getAll('paymentModes');
    const paymentAccountIds = formData.getAll('paymentAccountIds');
    const paymentAmounts = formData.getAll('paymentAmounts');
    const paymentDates = formData.getAll('paymentDates');

    const payments = [];
    let computedTotalAmount = 0;

    for (let i = 0; i < paymentAmounts.length; i++) {
      const pAmt = math.round(toDecimal(paymentAmounts[i]));
      const pMode = paymentModes[i];
      const pAccId = paymentAccountIds[i];
      const pDateStr = paymentDates[i];
      const pDate = pDateStr ? new Date(pDateStr + 'T00:00:00.000Z') : new Date();

      if (pAmt > 0 && pAccId && (pMode === 'CASH' || pMode === 'BANK')) {
        payments.push({
          mode: pMode,
          accountId: pAccId,
          amount: pAmt,
          date: pDate
        });
        computedTotalAmount = math.add(computedTotalAmount, pAmt);
      }
    }

    // Fallback for single-payment legacy callers
    if (payments.length === 0) {
      const fallbackAmount = math.round(toDecimal(formData.get('amount')));
      const fallbackAccountId = formData.get('paymentAccountId');
      const fallbackMode = formData.get('paymentMode') || 'BANK';
      const fallbackDate = new Date(formData.get('date') || Date.now());

      if (fallbackAmount > 0 && fallbackAccountId) {
        payments.push({
          mode: fallbackMode,
          accountId: fallbackAccountId,
          amount: fallbackAmount,
          date: fallbackDate
        });
        computedTotalAmount = fallbackAmount;
      }
    }

    const totalAmount = computedTotalAmount;

    if (!vehicleId || !customerName || totalAmount <= 0 || payments.length === 0) {
      return { success: false, error: 'Missing required fields or invalid payment details.' };
    }
    for (const p of payments) {
      await assertDayNotLocked(p.date);
    }

    const vehicle = await prisma.vehicle.findUnique({ 
      where: { id: vehicleId },
      include: { tokens: { where: { status: 'ACTIVE' } } }
    });
    if (!vehicle) return { success: false, error: 'Vehicle not found' };
    if (vehicle.status === 'SOLD') {
      return { success: false, error: 'Cannot add a booking token to a vehicle that is already SOLD.' };
    }

    // Check if vehicle already has active booking tokens
    const existingActiveTokens = vehicle.tokens || [];
    if (existingActiveTokens.length > 0 && !confirmDuplicate && !overrideExisting) {
      const active = existingActiveTokens[0];
      return {
        success: false,
        isAlreadyBooked: true,
        existingToken: {
          id: active.id,
          customerName: active.customerName,
          customerMobile: active.customerMobile,
          amount: Number(active.amount),
          date: active.date
        },
        error: `This car is already booked by ${active.customerName} (₹${Number(active.amount).toLocaleString('en-IN')}).`
      };
    }

    const token = await prisma.$transaction(async (tx) => {
      // Serialize concurrent token submissions on the same vehicle (4G double-tap guard)
      try {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'hm_tok_' + vehicleId}))`;
        await tx.$queryRaw`SELECT id FROM "Vehicle" WHERE id = ${vehicleId} FOR UPDATE`;
      } catch {}

      const freshVehicle = await tx.vehicle.findUnique({ where: { id: vehicleId }, select: { status: true } });
      if (!freshVehicle || freshVehicle.status === 'SOLD') {
        throw new Error('Cannot add a booking token to a vehicle that is already SOLD.');
      }

      const thirtySecsAgo = new Date(Date.now() - 30000);
      const recentDuplicate = await tx.vehicleToken.findFirst({
        where: {
          vehicleId,
          amount: totalAmount,
          customerName: { equals: customerName, mode: 'insensitive' },
          createdAt: { gte: thirtySecsAgo }
        }
      });
      if (recentDuplicate) {
        throw new Error('A duplicate token was just submitted for this vehicle moments ago.');
      }

      // If user chose to override/replace existing active tokens:
      if (overrideExisting && existingActiveTokens.length > 0) {
        for (const oldToken of existingActiveTokens) {
          // Forfeit old token atomically to preserve accounting history
          const forfeited = await tx.vehicleToken.updateMany({
            where: { id: oldToken.id, status: 'ACTIVE' },
            data: { status: 'FORFEITED' }
          });
          if (forfeited.count !== 1) continue;
          await tx.expense.create({
            data: {
              amount: oldToken.amount,
              date: new Date(),
              description: `Forfeited Token Income (Overridden): ${oldToken.customerName} (Ref: ${vehicle.make} ${vehicle.registration || 'UNREG'})`,
              expenseType: 'INCOME',
              status: 'APPROVED',
              requestedAccountId: oldToken.paymentAccountId,
              requestedMode: oldToken.paymentMode === 'SPLIT' ? 'CASH' : oldToken.paymentMode,
              customerName: oldToken.customerName,
              customerMobile: oldToken.customerMobile,
            }
          });
        }
      }

      // 1. Create New Token
      const primaryPayment = payments[0];
      const isSplit = payments.length > 1;
      const paymentMode = isSplit ? 'SPLIT' : primaryPayment.mode;
      const paymentAccountId = primaryPayment.accountId;

      const newToken = await tx.vehicleToken.create({
        data: {
          vehicleId,
          partyType,
          customerName,
          customerMobile,
          amount: totalAmount,
          agreedSalePrice,
          date: primaryPayment.date,
          paymentAccountId,
          paymentMode,
          uploadedDocs,
          status: 'ACTIVE'
        }
      });

      // 2. Deposit into Bank/Cash as Income immediately for each payment leg
      for (let i = 0; i < payments.length; i++) {
        const p = payments[i];
        const splitTag = isSplit ? ` [${p.mode === 'CASH' ? 'Cash' : 'Bank'} Split ${i + 1}/${payments.length}]` : '';
        await tx.transaction.create({
          data: {
            date: p.date,
            transactionMode: p.mode,
            type: 'CREDIT',
            amount: p.amount,
            accountId: p.accountId,
            category: 'GENERAL',
            description: `Token Received: ${customerName} for ${vehicle.make} ${vehicle.model} (${vehicle.registration || 'UNREG'})${splitTag}`,
            referenceId: newToken.id,
          }
        });
      }

      return newToken;
    });

    revalidatePath('/inventory');
    revalidatePath('/history');
    revalidatePath('/expenses');
    revalidatePath('/accounts');
    revalidatePath('/rojmel');
    revalidatePath('/dashboard');
    revalidatePath('/profit');

    // Non-blocking WhatsApp/SMS confirmation for Dealer tokens (Customer deals trigger after e-Sign / wet-sign to avoid duplicates)
    if (Array.isArray(uploadedDocs) && uploadedDocs.length > 0) {
      scheduleAutoDriveDocsMirror(vehicleId, actor?.name || actor?.username || 'admin');
    }
    if (customerMobile && partyType === 'DEALER') {
      const vehicleLabel = `${vehicle.make} ${vehicle.model}${
        vehicle.registration ? ` (${vehicle.registration})` : ''
      }`;
      await sendAutoDealNotification({
        eventType: 'BOOKING_TOKEN',
        mobile: customerMobile,
        referenceId: token.id,
        templateParams: [
          customerName || 'Customer',
          vehicleLabel,
          Number(totalAmount || 0).toLocaleString('en-IN'),
          Number(agreedSalePrice || totalAmount || 0).toLocaleString('en-IN'),
        ],
        buildMessage: (lang) =>
          buildBookingTokenMessage({
            customerName,
            vehicleLabel,
            tokenAmount: totalAmount,
            agreedSalePrice,
            lang,
          }),
      }).catch(() => {});
    }

    return { 
      success: true, 
      token: {
        ...token,
        amount: Number(token.amount),
        agreedSalePrice: token.agreedSalePrice ? Number(token.agreedSalePrice) : null
      } 
    };
  } catch (error) {
    console.error('Failed to add token:', error);
    return { success: false, error: error.message || 'Failed to record token. Please try again.' };
  }
}

/**
 * Edit an existing Token (e.g. transfer to another car, update amount, customer name, date, payment account)
 */
export async function editToken(formData) {
  try {
    const actor = await requireAdmin();

    const tokenId = formData.get('tokenId');
    const vehicleId = formData.get('vehicleId');
    const rawPartyType = formData.get('partyType')?.toString().trim().toUpperCase();
    const partyType = rawPartyType === 'DEALER' ? 'DEALER' : 'CUSTOMER';
    const customerName = formData.get('customerName')?.toString().trim();
    const customerMobile = formData.get('customerMobile')?.toString().trim() || null;
    let uploadedDocs = [];
    const uploadedDocsRaw = formData.get('uploadedDocsJson');
    if (uploadedDocsRaw) {
      try {
        const parsedDocs = JSON.parse(uploadedDocsRaw);
        if (Array.isArray(parsedDocs)) uploadedDocs = parsedDocs;
      } catch {}
    }
    const agreedSalePriceStr = formData.get('agreedSalePrice');
    const agreedSalePrice = agreedSalePriceStr ? toDecimal(agreedSalePriceStr).toNumber() : null;
    const status = formData.get('status') || 'ACTIVE';

    if (!tokenId || !vehicleId || !customerName) {
      return { success: false, error: 'Missing required fields' };
    }

    const existingToken = await prisma.vehicleToken.findUnique({
      where: { id: tokenId },
      include: { vehicle: true }
    });
    if (!existingToken) return { success: false, error: 'Token not found' };

    if (existingToken.status === 'APPLIED') {
      return { success: false, error: 'Cannot modify a token that has already been applied towards a vehicle sale.' };
    }
    await assertDayNotLocked(existingToken.date);

    const targetVehicle = await prisma.vehicle.findUnique({ where: { id: vehicleId } });
    if (!targetVehicle) return { success: false, error: 'Selected vehicle not found' };

    // Dynamic payments check
    const paymentModes = formData.getAll('paymentModes');
    const paymentAccountIds = formData.getAll('paymentAccountIds');
    const paymentAmounts = formData.getAll('paymentAmounts');
    const paymentDates = formData.getAll('paymentDates');

    const payments = [];
    let computedTotalAmount = 0;

    for (let i = 0; i < paymentAmounts.length; i++) {
      const pAmt = math.round(toDecimal(paymentAmounts[i]));
      const pMode = paymentModes[i];
      const pAccId = paymentAccountIds[i];
      const pDateStr = paymentDates[i];
      const pDate = pDateStr ? new Date(pDateStr + 'T00:00:00.000Z') : new Date();

      if (pAmt > 0 && pAccId && (pMode === 'CASH' || pMode === 'BANK')) {
        payments.push({
          mode: pMode,
          accountId: pAccId,
          amount: pAmt,
          date: pDate
        });
        computedTotalAmount = math.add(computedTotalAmount, pAmt);
      }
    }

    // Fallback for single payment edit
    if (payments.length === 0) {
      const singleAmount = math.round(toDecimal(formData.get('amount')));
      const singleAccountId = formData.get('paymentAccountId');
      const singleMode = formData.get('paymentMode') || 'BANK';
      const singleDate = new Date(formData.get('date') || Date.now());

      if (singleAmount > 0 && singleAccountId) {
        payments.push({
          mode: singleMode,
          accountId: singleAccountId,
          amount: singleAmount,
          date: singleDate
        });
        computedTotalAmount = singleAmount;
      }
    }

    const totalAmount = computedTotalAmount;
    if (totalAmount <= 0 || payments.length === 0) {
      return { success: false, error: 'Invalid amount or payment details' };
    }

    await prisma.$transaction(async (tx) => {
      const primaryPayment = payments[0];
      const isSplit = payments.length > 1;
      const paymentMode = isSplit ? 'SPLIT' : primaryPayment.mode;
      const paymentAccountId = primaryPayment.accountId;

      // 1. Update VehicleToken (persist partyType & uploadedDocs when provided)
      await tx.vehicleToken.update({
        where: { id: tokenId },
        data: {
          vehicleId,
          partyType,
          customerName,
          customerMobile,
          amount: totalAmount,
          agreedSalePrice,
          date: primaryPayment.date,
          paymentAccountId,
          paymentMode,
          status,
          ...(uploadedDocsRaw !== null && uploadedDocsRaw !== undefined ? { uploadedDocs } : {}),
        }
      });

      // 2. Replace linked Ledger Transactions
      await tx.transaction.deleteMany({
        where: { referenceId: tokenId }
      });

      for (let i = 0; i < payments.length; i++) {
        const p = payments[i];
        const splitTag = isSplit ? ` [${p.mode === 'CASH' ? 'Cash' : 'Bank'} Split ${i + 1}/${payments.length}]` : '';
        await tx.transaction.create({
          data: {
            date: p.date,
            transactionMode: p.mode,
            type: 'CREDIT',
            amount: p.amount,
            accountId: p.accountId,
            category: 'GENERAL',
            description: `Token Received: ${customerName} for ${targetVehicle.make} ${targetVehicle.model} (${targetVehicle.registration || 'UNREG'})${splitTag}`,
            referenceId: tokenId
          }
        });
      }

      // 3. Handle Forfeited Expense sync (scoped by vehicleId & amount & customerName)
      if (existingToken.status === 'FORFEITED' && status === 'ACTIVE') {
        await tx.expense.deleteMany({
          where: {
            expenseType: 'INCOME',
            vehicleId: existingToken.vehicleId,
            amount: existingToken.amount,
            customerName: existingToken.customerName,
            description: { contains: 'Forfeited' }
          }
        });
      } else if (status === 'FORFEITED') {
        const forfeitedExp = await tx.expense.findFirst({
          where: {
            expenseType: 'INCOME',
            vehicleId: existingToken.vehicleId,
            customerName: existingToken.customerName,
            description: { contains: 'Forfeited' }
          }
        });
        if (forfeitedExp) {
          await tx.expense.update({
            where: { id: forfeitedExp.id },
            data: {
              amount: totalAmount,
              date: primaryPayment.date,
              description: `Forfeited Token Income: ${customerName} (Ref: ${targetVehicle.make} ${targetVehicle.registration || 'UNREG'})`,
              customerName,
              customerMobile,
              requestedAccountId: paymentAccountId,
              requestedMode: paymentMode === 'SPLIT' ? 'CASH' : paymentMode
            }
          });
        }
      }

      await syncVehicleState(tx, vehicleId);
      if (existingToken.vehicleId && existingToken.vehicleId !== vehicleId) {
        await syncVehicleState(tx, existingToken.vehicleId);
      }

      await markDraftAgreementsOutdated(tx, {
        vehicleId,
        agreementType: 'BOOKING_TOKEN',
        tokenId,
        reason: 'Token details edited',
      });
    });

    revalidatePath('/inventory');
    revalidatePath('/history');
    revalidatePath('/expenses');
    revalidatePath('/accounts');
    revalidatePath('/rojmel');
    revalidatePath('/dashboard');
    revalidatePath('/profit');
    if (Array.isArray(uploadedDocs) && uploadedDocs.length > 0) {
      scheduleAutoDriveDocsMirror(vehicleId, actor?.name || actor?.username || 'admin');
    }
    return { success: true };
  } catch (error) {
    console.error('Failed to edit token:', error);
    return { success: false, error: error.message || 'Failed to edit token' };
  }
}

/**
 * Delete a Token and all of its cascading ledger transactions/expenses
 */
export async function deleteToken(tokenId) {
  try {
    await requireAdmin();

    const token = await prisma.vehicleToken.findUnique({ 
      where: { id: tokenId },
      include: { vehicle: true }
    });
    
    if (!token) return { success: false, error: 'Token not found' };
    if (token.status === 'APPLIED') {
      return { success: false, error: 'Cannot delete a token that has already been applied to a vehicle sale.' };
    }
    await assertDayNotLocked(token.date);

    await prisma.$transaction(async (tx) => {
      // Atomic conditional delete prevents concurrent removal after token becomes APPLIED
      const deleted = await tx.vehicleToken.deleteMany({
        where: { id: tokenId, status: { not: 'APPLIED' } }
      });
      if (deleted.count !== 1) {
        throw new Error('Cannot delete a token that has already been applied to a vehicle sale or removed.');
      }

      // 1. Delete associated Transactions where referenceId is tokenId
      await tx.transaction.deleteMany({
        where: { referenceId: tokenId }
      });

      // 2. Delete only the exact associated Forfeited Expense for this token
      await tx.expense.deleteMany({
        where: {
          expenseType: 'INCOME',
          vehicleId: token.vehicleId,
          amount: token.amount,
          customerName: token.customerName,
          description: { contains: 'Forfeited' }
        }
      });

      if (token.vehicleId) {
        await syncVehicleState(tx, token.vehicleId);
      }
    });

    revalidatePath('/inventory');
    revalidatePath('/history');
    revalidatePath('/expenses');
    revalidatePath('/accounts');
    revalidatePath('/rojmel');
    revalidatePath('/dashboard');
    revalidatePath('/profit');
    return { success: true };
  } catch (error) {
    console.error('Failed to delete token:', error);
    return { success: false, error: error.message || 'Failed to delete token' };
  }
}

/**
 * Forfeit a Token (Firm keeps 100% of the money)
 */
export async function forfeitToken(tokenId) {
  try {
    const session = await requireAdmin();

    const token = await prisma.vehicleToken.findUnique({ 
      where: { id: tokenId },
      include: { vehicle: true }
    });
    
    if (!token) return { success: false, error: 'Token not found' };
    if (token.status !== 'ACTIVE') return { success: false, error: 'Token is not active' };

    await prisma.$transaction(async (tx) => {
      // 1. Atomic status transition prevents duplicate forfeited INCOME entries on rapid double-tap
      const claimed = await tx.vehicleToken.updateMany({
        where: { id: tokenId, status: 'ACTIVE' },
        data: { status: 'FORFEITED' }
      });
      if (claimed.count !== 1) {
        throw new Error('Token is no longer active or was already forfeited.');
      }

      // 2. Record it as an INCOME Expense so it shows up cleanly on the ledger as 100% firm profit.
      await tx.expense.create({
        data: {
          amount: token.amount,
          date: new Date(),
          description: `Forfeited Token Income: ${token.customerName} (Ref: ${token.vehicle.make} ${token.vehicle.registration || 'UNREG'})`,
          expenseType: 'INCOME',
          vehicleId: token.vehicleId,
          status: 'APPROVED',
          requestedAccountId: token.paymentAccountId,
          requestedMode: token.paymentMode === 'SPLIT' ? 'CASH' : token.paymentMode,
          customerName: token.customerName,
          customerMobile: token.customerMobile,
          submittedById: session.userId,
        }
      });
    });

    revalidatePath('/inventory');
    revalidatePath('/history');
    revalidatePath('/expenses');
    revalidatePath('/accounts');
    revalidatePath('/rojmel');
    revalidatePath('/dashboard');
    return { success: true };
  } catch (error) {
    console.error('Error forfeiting token:', error);
    return { success: false, error: error.message || 'Failed to forfeit token' };
  }
}

/**
 * Reactivate a Forfeited Token (Un-forfeit back to ACTIVE)
 */
export async function reactivateToken(tokenId) {
  try {
    await requireAdmin();

    const token = await prisma.vehicleToken.findUnique({ 
      where: { id: tokenId },
      include: { vehicle: true }
    });
    
    if (!token) return { success: false, error: 'Token not found' };
    if (token.status !== 'FORFEITED') return { success: false, error: 'Token is not forfeited' };

    await prisma.$transaction(async (tx) => {
      // 1. Atomic status transition prevents concurrent double-reactivation
      const claimed = await tx.vehicleToken.updateMany({
        where: { id: tokenId, status: 'FORFEITED' },
        data: { status: 'ACTIVE' }
      });
      if (claimed.count !== 1) {
        throw new Error('Token is not forfeited or was already reactivated.');
      }

      // 2. Remove only the exact forfeited expense for this token
      await tx.expense.deleteMany({
        where: {
          expenseType: 'INCOME',
          vehicleId: token.vehicleId,
          amount: token.amount,
          customerName: token.customerName,
          description: { contains: 'Forfeited' }
        }
      });
    });

    revalidatePath('/inventory');
    revalidatePath('/history');
    revalidatePath('/expenses');
    revalidatePath('/accounts');
    revalidatePath('/rojmel');
    revalidatePath('/dashboard');
    return { success: true };
  } catch (error) {
    console.error('Error reactivating token:', error);
    return { success: false, error: error.message || 'Failed to reactivate token' };
  }
}
