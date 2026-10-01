'use server'

import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/authGuard';
import { revalidatePath } from 'next/cache';

/**
 * Record a new Advance Booking Token
 */
export async function addToken(formData) {
  try {
    await requireAdmin();

    const vehicleId = formData.get('vehicleId');
    const customerName = formData.get('customerName')?.toString().trim();
    const customerMobile = formData.get('customerMobile')?.toString().trim();
    const amount = parseFloat((formData.get('amount') || '0').replace(/,/g, ''));
    const agreedSalePriceStr = formData.get('agreedSalePrice');
    const agreedSalePrice = agreedSalePriceStr ? parseFloat(agreedSalePriceStr.replace(/,/g, '')) : null;
    const paymentAccountId = formData.get('paymentAccountId');
    const paymentMode = formData.get('paymentMode');
    const date = new Date(formData.get('date') || Date.now());
    const confirmDuplicate = formData.get('confirmDuplicate') === 'true';
    const overrideExisting = formData.get('overrideExisting') === 'true';

    if (!vehicleId || !customerName || amount <= 0 || !paymentAccountId) {
      return { success: false, error: 'Missing required fields or invalid amount' };
    }

    const vehicle = await prisma.vehicle.findUnique({ 
      where: { id: vehicleId },
      include: { tokens: { where: { status: 'ACTIVE' } } }
    });
    if (!vehicle) return { success: false, error: 'Vehicle not found' };

    // Prevent accidental immediate double submission (within 30 seconds)
    const thirtySecsAgo = new Date(Date.now() - 30000);
    const recentDuplicate = await prisma.vehicleToken.findFirst({
      where: {
        vehicleId,
        amount,
        customerName: { equals: customerName, mode: 'insensitive' },
        createdAt: { gte: thirtySecsAgo }
      }
    });
    if (recentDuplicate) {
      return { success: false, error: 'A duplicate token was just submitted for this vehicle moments ago.' };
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
      // If user chose to override/replace existing active tokens:
      if (overrideExisting && existingActiveTokens.length > 0) {
        for (const oldToken of existingActiveTokens) {
          // Forfeit old token to preserve accounting history or mark as superseded
          await tx.vehicleToken.update({
            where: { id: oldToken.id },
            data: { status: 'FORFEITED' }
          });
          await tx.expense.create({
            data: {
              amount: oldToken.amount,
              date: new Date(),
              description: `Forfeited Token Income (Overridden): ${oldToken.customerName} (Ref: ${vehicle.make} ${vehicle.registration || 'UNREG'})`,
              expenseType: 'INCOME',
              status: 'APPROVED',
              requestedAccountId: oldToken.paymentAccountId,
              requestedMode: oldToken.paymentMode,
              customerName: oldToken.customerName,
              customerMobile: oldToken.customerMobile,
            }
          });
        }
      }

      // 1. Create New Token
      const newToken = await tx.vehicleToken.create({
        data: {
          vehicleId,
          customerName,
          customerMobile,
          amount,
          agreedSalePrice,
          date,
          paymentAccountId,
          paymentMode,
          status: 'ACTIVE'
        }
      });

      // 2. Deposit into Bank/Cash as Income immediately
      await tx.transaction.create({
        data: {
          date,
          transactionMode: paymentMode,
          type: 'CREDIT',
          amount,
          accountId: paymentAccountId,
          category: 'GENERAL',
          description: `Token Received: ${customerName} for ${vehicle.make} ${vehicle.model} (${vehicle.registration || 'UNREG'})`,
          referenceId: newToken.id,
        }
      });

      return newToken;
    });

    revalidatePath('/inventory');
    revalidatePath('/history');
    revalidatePath('/expenses');
    revalidatePath('/accounts');
    revalidatePath('/rojmel');
    revalidatePath('/dashboard');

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
    await requireAdmin();

    const tokenId = formData.get('tokenId');
    const vehicleId = formData.get('vehicleId');
    const customerName = formData.get('customerName')?.toString().trim();
    const customerMobile = formData.get('customerMobile')?.toString().trim() || null;
    const amount = parseFloat((formData.get('amount') || '0').replace(/,/g, ''));
    const agreedSalePriceStr = formData.get('agreedSalePrice');
    const agreedSalePrice = agreedSalePriceStr ? parseFloat(agreedSalePriceStr.replace(/,/g, '')) : null;
    const paymentAccountId = formData.get('paymentAccountId');
    const paymentMode = formData.get('paymentMode') || 'BANK';
    const date = new Date(formData.get('date') || Date.now());
    const status = formData.get('status') || 'ACTIVE';

    if (!tokenId || !vehicleId || !customerName || amount <= 0 || !paymentAccountId) {
      return { success: false, error: 'Missing required fields or invalid amount' };
    }

    const existingToken = await prisma.vehicleToken.findUnique({
      where: { id: tokenId },
      include: { vehicle: true }
    });
    if (!existingToken) return { success: false, error: 'Token not found' };

    if (existingToken.status === 'APPLIED') {
      return { success: false, error: 'Cannot modify a token that has already been applied towards a vehicle sale.' };
    }

    const targetVehicle = await prisma.vehicle.findUnique({ where: { id: vehicleId } });
    if (!targetVehicle) return { success: false, error: 'Selected vehicle not found' };

    await prisma.$transaction(async (tx) => {
      // 1. Update VehicleToken
      await tx.vehicleToken.update({
        where: { id: tokenId },
        data: {
          vehicleId,
          customerName,
          customerMobile,
          amount,
          agreedSalePrice,
          date,
          paymentAccountId,
          paymentMode,
          status
        }
      });

      // 2. Update linked Ledger Transaction
      const tokenTxs = await tx.transaction.findMany({
        where: { referenceId: tokenId }
      });

      const newTxDesc = `Token Received: ${customerName} for ${targetVehicle.make} ${targetVehicle.model} (${targetVehicle.registration || 'UNREG'})`;

      if (tokenTxs.length > 0) {
        for (const t of tokenTxs) {
          await tx.transaction.update({
            where: { id: t.id },
            data: {
              date,
              transactionMode: paymentMode,
              amount,
              accountId: paymentAccountId,
              description: newTxDesc
            }
          });
        }
      } else {
        await tx.transaction.create({
          data: {
            date,
            transactionMode: paymentMode,
            type: 'CREDIT',
            amount,
            accountId: paymentAccountId,
            category: 'GENERAL',
            description: newTxDesc,
            referenceId: tokenId
          }
        });
      }

      // 3. Handle Forfeited Expense sync
      if (existingToken.status === 'FORFEITED' && status === 'ACTIVE') {
        // Was previously forfeited, now reactivated - delete the auto-forfeited income expense
        await tx.expense.deleteMany({
          where: {
            expenseType: 'INCOME',
            customerName: existingToken.customerName,
            description: { contains: 'Forfeited' }
          }
        });
      } else if (status === 'FORFEITED') {
        const forfeitedExp = await tx.expense.findFirst({
          where: {
            expenseType: 'INCOME',
            customerName: existingToken.customerName,
            description: { contains: 'Forfeited' }
          }
        });
        if (forfeitedExp) {
          await tx.expense.update({
            where: { id: forfeitedExp.id },
            data: {
              amount,
              date,
              description: `Forfeited Token Income: ${customerName} (Ref: ${targetVehicle.make} ${targetVehicle.registration || 'UNREG'})`,
              customerName,
              customerMobile,
              requestedAccountId: paymentAccountId,
              requestedMode: paymentMode
            }
          });
        }
      }
    });

    revalidatePath('/inventory');
    revalidatePath('/history');
    revalidatePath('/expenses');
    revalidatePath('/accounts');
    revalidatePath('/rojmel');
    revalidatePath('/dashboard');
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

    await prisma.$transaction(async (tx) => {
      // 1. Delete associated Transactions where referenceId is tokenId
      await tx.transaction.deleteMany({
        where: { referenceId: tokenId }
      });

      // 2. Delete any associated Forfeited Expense
      await tx.expense.deleteMany({
        where: {
          expenseType: 'INCOME',
          customerName: token.customerName,
          description: { contains: 'Forfeited' }
        }
      });

      // 3. Delete the Token record
      await tx.vehicleToken.delete({
        where: { id: tokenId }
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
      // 1. Update Token Status to FORFEITED
      await tx.vehicleToken.update({
        where: { id: tokenId },
        data: { status: 'FORFEITED' }
      });

      // 2. Record it as an INCOME Expense so it shows up cleanly on the ledger as 100% firm profit.
      await tx.expense.create({
        data: {
          amount: token.amount,
          date: new Date(),
          description: `Forfeited Token Income: ${token.customerName} (Ref: ${token.vehicle.make} ${token.vehicle.registration || 'UNREG'})`,
          expenseType: 'INCOME',
          status: 'APPROVED',
          requestedAccountId: token.paymentAccountId,
          requestedMode: token.paymentMode,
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
    return { success: false, error: 'Failed to forfeit token' };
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
      // 1. Update Token Status to ACTIVE
      await tx.vehicleToken.update({
        where: { id: tokenId },
        data: { status: 'ACTIVE' }
      });

      // 2. Remove the firm profit expense that was recorded upon forfeiture
      await tx.expense.deleteMany({
        where: {
          expenseType: 'INCOME',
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
    return { success: false, error: 'Failed to reactivate token' };
  }
}
