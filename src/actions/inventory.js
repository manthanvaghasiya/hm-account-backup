'use server';

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { checkSufficientBalance } from '@/lib/balanceCheck';
import { getSession } from '@/lib/session';
import { syncVehicleState } from './syncVehicle';
import { requireAdmin, requireAuth } from '@/lib/authGuard';
import { ZodError } from 'zod';
import { AddVehicleSchema, SellVehicleSchema, normalizeRegistration } from '@/lib/validations';
import { toDecimal, math } from '@/lib/math';
import { getIstMonthBounds } from '@/lib/monthHelper';
import { sendAutoDealNotification, buildPurchaseMessage, buildSaleMessage } from '@/lib/messaging';
import { deleteFileFromR2, isSafeDocumentKey } from '@/lib/r2Storage';
import { markDraftAgreementsOutdated } from '@/lib/agreementStatus';
import { assertDayNotLocked } from '@/lib/dailyClosing';
import { scheduleAutoDriveDocsMirror } from '@/lib/autoDriveSync';

function safeParseJsonArray(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Sanitizes document checklist labels so arbitrary blobs/base64 photos or
 * legacy `__`-prefixed metadata markers can never bloat `receivedDocs`.
 */
function sanitizeReceivedDocs(list, { allowLegacyMarkers = false } = {}) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('__')) {
      if (allowLegacyMarkers && trimmed.length <= 2_500_000 && !seen.has(trimmed)) {
        seen.add(trimmed);
        out.push(trimmed);
      }
      continue;
    }
    if (trimmed.length > 128) continue;
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= 40) break;
  }
  return out;
}

export async function getInventory(year, month) {
  try {
    await requireAdmin();
    const { startDate, endDate } = getIstMonthBounds(year, month);

    // 1. Fetch vehicles: All active showroom inventory, plus vehicles sold in this specific month
    const vehicles = await prisma.vehicle.findMany({
      where: {
        OR: [
          { status: 'IN_STOCK' },
          {
            status: 'SOLD',
            saleDate: { gte: startDate.toISOString(), lte: endDate.toISOString() }
          }
        ]
      },
      orderBy: { createdAt: 'desc' },
      include: {
        expenses: true,
        partnerships: { include: { partnerAccount: true } },
        receivableAccount: true,
        payableAccount: true,
        tokens: true,
        agreements: { orderBy: { createdAt: 'desc' } }
      }
    });

    // 2. Reuse IN_STOCK vehicles already fetched above (eliminates redundant multi-join DB query)
    const rawAllCurrentStock = vehicles.filter((v) => v.status === 'IN_STOCK');

    const allVehicleIds = vehicles.map((v) => v.id);
    const allAgreementIds = [
      ...new Set(vehicles.flatMap((v) => (v.agreements || []).map((a) => a.id))),
    ];

    const messageLogsByRef = new Map();
    const [
      msgRows,
      saleTransactions,
      purchaseTransactions,
      profitPayouts,
      partnerTransactions,
    ] = await Promise.all([
      allAgreementIds.length > 0
        ? prisma.messageLog.findMany({
            where: { referenceId: { in: allAgreementIds } },
            orderBy: { createdAt: 'desc' },
            select: {
              id: true,
              referenceId: true,
              channel: true,
              eventType: true,
              status: true,
              createdAt: true,
            },
          })
        : Promise.resolve([]),
      allVehicleIds.length > 0
        ? prisma.transaction.findMany({
            where: {
              referenceId: { in: allVehicleIds },
              category: 'VEHICLE_SALE',
            },
            include: { account: true },
          })
        : Promise.resolve([]),
      allVehicleIds.length > 0
        ? prisma.transaction.findMany({
            where: {
              referenceId: { in: allVehicleIds },
              category: 'VEHICLE_PURCHASE',
            },
            include: { account: true },
          })
        : Promise.resolve([]),
      allVehicleIds.length > 0
        ? prisma.transaction.findMany({
            where: {
              referenceId: { in: allVehicleIds },
              category: 'GENERAL',
              type: 'DEBIT',
              account: {
                type: { in: ['BANK', 'CASH'] },
              },
              OR: [
                { description: { contains: 'Paid Full Settlement' } },
                { description: { contains: 'Paid Settlement' } },
                { description: { contains: 'Settlement' } },
              ],
            },
            include: { account: true },
            orderBy: { date: 'asc' },
          })
        : Promise.resolve([]),
      allVehicleIds.length > 0
        ? prisma.transaction.findMany({
            where: {
              referenceId: { in: allVehicleIds },
              category: 'GENERAL',
              type: 'CREDIT',
              OR: [
                { description: { contains: 'Income: Received from' } },
                { description: { contains: 'Received Pending Capital from' } },
              ],
            },
            include: { account: true },
          })
        : Promise.resolve([]),
    ]);

    for (const m of msgRows) {
      if (!m.referenceId) continue;
      const arr = messageLogsByRef.get(m.referenceId) || [];
      arr.push({
        ...m,
        createdAt: m.createdAt ? m.createdAt.toISOString() : null,
      });
      messageLogsByRef.set(m.referenceId, arr);
    }

    const processVehicle = (v) => {
      const legacyExp = Number(v.legacyExpenses || 0);
      const standardExpenses = (v.expenses || [])
        .filter((exp) => exp.expenseType !== 'INCOME' && exp.status === 'APPROVED')
        .reduce((sum, exp) => math.add(sum, exp.amount), 0);
      const totalExpenses = standardExpenses + legacyExp;
      const totalCost = Number(v.purchasePrice) + totalExpenses;

      const carGross = v.salePrice && v.purchasePrice ? math.sub(v.salePrice, v.purchasePrice) : 0;
      let partnerProfitShare = 0;
      if (v.partnerships && v.partnerships.length > 0) {
        v.partnerships.forEach(p => {
          const pPayouts = profitPayouts.filter(t => 
            t.referenceId === v.id && 
            t.account?.type !== 'PARTNER' &&
            (p.partnerAccount?.name ? (t.description?.includes(p.partnerAccount.name) || v.partnerships.length === 1) : true)
          );
          const hasPayouts = pPayouts.length > 0;
          const capitalInvested = math.round(v.isLegacy ? p.investmentAmount : (p.paidAmount || p.investmentAmount || 0));
          // Matches 4ff9840 cash-basis rule in profit.js, history/page.js & export.js
          const theoreticalShare = math.div(math.mul(carGross, p.profitSharePercentage || 0), 100);
          if (hasPayouts) {
            const actualPaid = math.sum(pPayouts.map(t => t.amount || 0));
            if (actualPaid > capitalInvested) {
              partnerProfitShare = math.add(partnerProfitShare, Math.max(0, math.sub(actualPaid, capitalInvested)));
            } else {
              partnerProfitShare = math.add(partnerProfitShare, actualPaid);
            }
          } else {
            partnerProfitShare = math.add(partnerProfitShare, theoreticalShare);
          }
        });
      }
      const firmNetProfit = v.salePrice ? math.sub(carGross, partnerProfitShare) : null;

      return {
        ...v,
        legacyExpenses: legacyExp,
        purchasePrice: Number(v.purchasePrice),
        purchasePendingBalance: Number(v.purchasePendingBalance),
        salePrice: v.salePrice ? Number(v.salePrice) : null,
        profit: v.profit ? Number(v.profit) : null,
        partnerProfitShare,
        firmNetProfit,
        totalExpenses,
        totalCost,
        expenses: v.expenses.map(exp => ({ ...exp, amount: Number(exp.amount) })),
        partnerships: v.partnerships.map(p => ({
          ...p,
          investmentAmount: Number(p.investmentAmount),
          profitSharePercentage: Number(p.profitSharePercentage),
          paidAmount: v.isLegacy ? Number(p.investmentAmount) : Number(p.paidAmount || 0),
          partnerAccount: p.partnerAccount ? {
            ...p.partnerAccount,
            openingBalance: Number(p.partnerAccount.openingBalance),
            profitShare: Number(p.partnerAccount.profitShare || 0)
          } : null
        })),
        salePendingBalance: Number(v.salePendingBalance || 0),
        receivableAccount: v.receivableAccount ? { ...v.receivableAccount, openingBalance: Number(v.receivableAccount.openingBalance), profitShare: Number(v.receivableAccount.profitShare || 0) } : null,
        payableAccount: v.payableAccount ? { ...v.payableAccount, openingBalance: Number(v.payableAccount.openingBalance), profitShare: Number(v.payableAccount.profitShare || 0) } : null,
        saleTransactions: saleTransactions.filter(t => t.referenceId === v.id).map(t => ({
          ...t,
          amount: Number(t.amount),
          accountName: t.account ? t.account.name : null,
          account: t.account ? { ...t.account, openingBalance: Number(t.account.openingBalance), profitShare: Number(t.account.profitShare || 0) } : null
        })),
        purchaseTransactions: purchaseTransactions.filter(t => t.referenceId === v.id).map(t => ({
          ...t,
          amount: Number(t.amount),
          accountName: t.account ? t.account.name : null,
          account: t.account ? { ...t.account, openingBalance: Number(t.account.openingBalance), profitShare: Number(t.account.profitShare || 0) } : null
        })),
        partnerTransactions: partnerTransactions.filter(t => t.referenceId === v.id).map(t => ({
          id: t.id,
          amount: Number(t.amount),
          accountName: t.account ? t.account.name : null,
          transactionMode: t.transactionMode,
          description: t.description
        })),
        profitPayouts: profitPayouts.filter(t => t.referenceId === v.id).map(t => ({
          id: t.id,
          date: t.date,
          amount: Number(t.amount),
          accountId: t.accountId,
          accountName: t.account ? t.account.name : null,
          transactionMode: t.transactionMode,
          description: t.description
        })),
        tokens: v.tokens ? v.tokens.map(t => ({
          ...t,
          amount: Number(t.amount),
          agreedSalePrice: t.agreedSalePrice ? Number(t.agreedSalePrice) : null
        })) : [],
        agreements: v.agreements ? v.agreements.map(a => ({
          ...a,
          dealAmount: Number(a.dealAmount || 0),
          signedAt: a.signedAt ? a.signedAt.toISOString() : null,
          createdAt: a.createdAt ? a.createdAt.toISOString() : null,
          updatedAt: a.updatedAt ? a.updatedAt.toISOString() : null,
          messageLogs: messageLogsByRef.get(a.id) || [],
        })) : []
      };
    };

    const processed = vehicles.map(processVehicle);
    const allCurrentStock = rawAllCurrentStock.map(processVehicle);

    const soldThisMonth = [];
    const inStockThisMonth = [];

    processed.forEach(v => {
      if (v.status === 'SOLD') {
        const sDate = v.saleDate ? new Date(v.saleDate) : null;
        if (sDate && sDate >= startDate && sDate <= endDate) {
          soldThisMonth.push(v);
        }
      } else {
        inStockThisMonth.push(v);
      }
    });

    return {
      success: true,
      inStock: inStockThisMonth,
      sold: soldThisMonth,
      allCurrentStock
    };
  } catch (error) {
    console.error('Failed to load inventory:', error);
    return { success: false, error: 'Failed to load inventory.' };
  }
}

export async function addVehicle(formData) {
  try {
    const session = await requireAdmin();
    const rawData = {
      make: formData.get('make'),
      model: formData.get('model'),
      year: formData.get('year'),
      registration: formData.get('registration') ? formData.get('registration').toString().trim().toUpperCase() : null,
      purchasePrice: formData.get('purchasePrice'),
      purchaseDate: formData.get('purchaseDate'),
      purchasePartyType: formData.get('purchasePartyType') || 'CUSTOMER',
      sellerName: formData.get('sellerName'),
      sellerMobile: formData.get('sellerMobile'),
      isLegacy: formData.get('isLegacy') === 'on',
      legacyExpenses: formData.get('legacyExpenses'),
    };

    let parsed;
    try {
      parsed = AddVehicleSchema.parse(rawData);
    } catch (err) {
      if (err instanceof ZodError) {
        return { success: false, error: (err.issues || err.errors)?.map(e => e.message).join(', ') || 'Validation failed' };
      }
      throw err;
    }

    const {
      make,
      model,
      year,
      registration,
      purchasePrice,
      purchaseDate,
      purchasePartyType,
      sellerName,
      sellerMobile,
      isLegacy,
      legacyExpenses,
    } = parsed;
    if (!isLegacy) {
      await assertDayNotLocked(purchaseDate);
    }

    const rawReceivedDocs = safeParseJsonArray(formData.get('receivedDocsJson'));
    if (rawReceivedDocs.some((d) => typeof d !== 'string' || d.length > 256)) {
      return { success: false, error: 'Invalid document checklist data. Please upload photos using the Cloud Vault uploader.' };
    }
    const receivedDocs = sanitizeReceivedDocs(rawReceivedDocs, { allowLegacyMarkers: false });
    const uploadedDocs = safeParseJsonArray(formData.get('uploadedDocsJson'));

    const firmPaymentsJson = formData.get('firmPaymentsJson');
    let firmPayments = [];
    if (firmPaymentsJson) {
      try {
        firmPayments = JSON.parse(firmPaymentsJson);
      } catch (e) {
        console.error('Failed to parse firmPaymentsJson:', e);
        return { success: false, error: 'Internal system error: Invalid payment data format. Please refresh and try again.' };
      }
    }

    // Pre-check only outside tx; authoritative locked check runs inside prisma.$transaction below
    const normalizedRegTarget = registration ? normalizeRegistration(registration) : '';
    if (normalizedRegTarget) {
      const inStockRegs = await prisma.vehicle.findMany({
        where: {
          status: 'IN_STOCK',
          registration: { not: null },
        },
        select: { id: true, registration: true },
      });
      const existingInStock = inStockRegs.find(
        (v) => normalizeRegistration(v.registration) === normalizedRegTarget
      );
      if (existingInStock) {
        return { success: false, error: 'This registration number is already in stock.' };
      }
    }

    const partnerAccountId = (formData.get('partnerAccountId') || '').toString().trim() || null;
    const partnerInvestment = toDecimal(formData.get('partnerInvestment')).toNumber();
    const profitSharePercentage = toDecimal(formData.get('profitSharePercentage')).toNumber();

    const partnerPaid1Amount = toDecimal(formData.get('partnerPaid1Amount')).toNumber();
    const partnerPayment1Mode = formData.get('partnerPayment1Mode') || null;
    const partnerPayment1AccountId = formData.get('partnerPayment1AccountId') || null;

    const partnerPaid2Amount = toDecimal(formData.get('partnerPaid2Amount')).toNumber();
    const partnerPayment2Mode = formData.get('partnerPayment2Mode') || null;
    const partnerPayment2AccountId = formData.get('partnerPayment2AccountId') || null;

    if (partnerInvestment < 0 || partnerPaid1Amount < 0 || partnerPaid2Amount < 0) {
      return { success: false, error: 'Partner investment and payment amounts cannot be negative.' };
    }
    if (partnerInvestment > 0 && !partnerAccountId) {
      return { success: false, error: 'Please select a Partner Account when entering a Partner Investment amount.' };
    }
    const partnerTotalPaid = math.add(partnerPaid1Amount, partnerPaid2Amount);
    if (!isLegacy && partnerInvestment > 0 && partnerTotalPaid > partnerInvestment) {
      return { success: false, error: 'Partner paid amount cannot be greater than the Partner Investment amount.' };
    }

    for (const p of firmPayments) {
      const amt = toDecimal(p?.amount).toNumber();
      if (!Number.isFinite(amt) || amt < 0) {
        return { success: false, error: 'Firm payment amounts must be zero or positive numbers.' };
      }
      p.amount = amt;
    }

    const payableAccountId = formData.get('payableAccountId');

    const firmPaymentsTotal = math.sum(firmPayments.map(p => p.amount));
    const effectivePartnerInvestment = partnerAccountId ? partnerInvestment : 0;
    const totalPaidOrInvested = math.add(firmPaymentsTotal, effectivePartnerInvestment);
    if (totalPaidOrInvested > purchasePrice) {
      return { success: false, error: 'Your payment amount cannot be greater than your expense amount (purchase price).' };
    }
    const legacyPaidRaw = formData.get('legacyPaidAmount');
    let pendingAmount = 0;
    
    if (isLegacy) {
      const legacyPaidStr = (legacyPaidRaw || '').trim();
      if (legacyPaidStr === '') {
        // If left empty, assume fully paid (pending = 0)
        pendingAmount = 0;
      } else {
        const legacyPaidNum = Number(legacyPaidStr.replace(/,/g, ''));
        if (legacyPaidNum < 0) {
            return { success: false, error: 'Amount paid cannot be negative.' };
        }
        if (legacyPaidNum > purchasePrice) {
            return { success: false, error: 'Amount paid cannot be greater than the purchase price.' };
        }
        pendingAmount = math.sub(purchasePrice, legacyPaidNum);
      }
    } else {
      pendingAmount = math.sub(purchasePrice, totalPaidOrInvested);
    }

    // Strict validation for missing accounts and agent balances
    for (const p of firmPayments) {
      if (p.amount > 0 && !p.accountId) {
        return { success: false, error: 'Please select an account for all entered payments.' };
      }
      
      if (p.mode === 'AGENT' && p.accountId && p.amount > 0) {
        const agentAcc = await prisma.account.findUnique({ 
          where: { id: p.accountId },
          include: { transactions: true }
        });
        
        if (agentAcc && (agentAcc.type === 'DSA_AGENT' || agentAcc.type === 'FINANCIER')) {
          // Validation removed as per user request: Allow agents to go negative (we owe them) when buying a new car.
        }
      }
    }
    if (partnerPaid1Amount > 0 && !partnerPayment1AccountId) {
      return { success: false, error: 'Please select an account for Partner Payment 1.' };
    }
    if (partnerPaid2Amount > 0 && !partnerPayment2AccountId) {
      return { success: false, error: 'Please select an account for Partner Payment 2.' };
    }

    let partnerName = 'Partner';
    if (partnerAccountId) {
      const pAcc = await prisma.account.findUnique({ where: { id: partnerAccountId } });
      if (pAcc) partnerName = pAcc.name;
    }

    let validPayableAccountId = null;
    if (!isLegacy && payableAccountId && pendingAmount > 0) {
      const payAcc = await prisma.account.findUnique({ where: { id: payableAccountId } });
      if (payAcc && payAcc.type !== 'BANK' && payAcc.type !== 'CASH') {
        validPayableAccountId = payableAccountId;
      }
    }

    let createdVehicleId = null;
    await prisma.$transaction(async (tx) => {
      // Authoritative race-safe duplicate check inside transaction (both registered & unregistered)
      if (normalizedRegTarget) {
        try {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'hm_reg_' + normalizedRegTarget}))`;
        } catch {}
        const inStockRegsLocked = await tx.vehicle.findMany({
          where: { status: 'IN_STOCK', registration: { not: null } },
          select: { id: true, registration: true },
        });
        if (inStockRegsLocked.some((v) => normalizeRegistration(v.registration) === normalizedRegTarget)) {
          throw new Error('This registration number is already in stock.');
        }
      } else {
        const dupKey = `hm_unreg_${make.toLowerCase()}|${model.toLowerCase()}|${purchasePrice}|${(sellerName || '').trim().toLowerCase()}`;
        try {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${dupKey}))`;
        } catch {}
        const sixtySecsAgo = new Date(Date.now() - 60_000);
        const recentSame = await tx.vehicle.findFirst({
          where: {
            status: 'IN_STOCK',
            registration: null,
            make: { equals: make, mode: 'insensitive' },
            model: { equals: model, mode: 'insensitive' },
            purchasePrice,
            createdAt: { gte: sixtySecsAgo },
          },
          select: { id: true },
        });
        if (recentSame) {
          throw new Error('This exact unregistered vehicle was just saved moments ago. Duplicate blocked.');
        }
      }

      const vehicle = await tx.vehicle.create({
        data: {
          make,
          model,
          year: year || null,
          registration,
          purchasePrice,
          purchaseDate,
          purchasePartyType,
          sellerName,
          sellerMobile,
          purchasePendingBalance: pendingAmount > 0 ? pendingAmount : 0,
          payableAccountId: validPayableAccountId,
          status: 'IN_STOCK',
          isLegacy,
          legacyExpenses,
          receivedDocs,
          uploadedDocs,
        }
      });
      createdVehicleId = vehicle.id;

      // Handle Firm Payments (Suppress cash deduction for legacy cars)
      if (!isLegacy) {
        for (let i = 0; i < firmPayments.length; i++) {
          const p = firmPayments[i];
          if (p.accountId && p.mode && p.amount > 0) {
            await checkSufficientBalance(tx, p.accountId, p.amount);
            const pAcc = await tx.account.findUnique({ where: { id: p.accountId } });
            const isInternal = pAcc && pAcc.type !== 'CASH' && pAcc.type !== 'BANK';
            await tx.transaction.create({
              data: {
                date: purchaseDate,
                transactionMode: isInternal ? (p.agentPaymentMode || 'CASH') : p.mode,
                type: 'DEBIT', // Money paid out towards vehicle purchase reduces account balance
                amount: p.amount,
                accountId: p.accountId,
                category: 'VEHICLE_PURCHASE',
                referenceId: vehicle.id,
                description: `Expense: Purchased car ${make} ${model} (${registration || 'Unregistered'}) - Firm Payment ${i + 1}${isInternal ? ' (Paid by Agent/Financier)' : ''}`
              }
            });
          }
        }
      }

      // Handle Pending Payable (Udhari)
      if (validPayableAccountId && pendingAmount > 0) {
        await tx.transaction.create({
          data: {
            date: purchaseDate,
            transactionMode: 'CASH', // Internal ledger entry
            type: 'CREDIT', // Credit increases their balance (we owe them more)
            amount: pendingAmount,
            accountId: validPayableAccountId,
            category: 'VEHICLE_PURCHASE',
            referenceId: vehicle.id,
            description: `Auto-Entry: Pending Udhari for ${make} ${model} (${registration || 'Unregistered'})`
          }
        });
      }

      // Handle Partnership
      if (partnerAccountId && partnerInvestment > 0) {
        
        let investmentModeStr = 'PENDING';
        if (partnerPaid1Amount > 0 && partnerPaid2Amount > 0) {
           investmentModeStr = 'MULTIPLE';
        } else if (partnerPaid1Amount > 0) {
           investmentModeStr = partnerPayment1Mode;
        } else if (partnerPaid2Amount > 0) {
           investmentModeStr = partnerPayment2Mode;
        }
        
        await tx.partnership.create({
          data: {
            vehicleId: vehicle.id,
            partnerAccountId: partnerAccountId,
            investmentAmount: partnerInvestment,
            profitSharePercentage: profitSharePercentage,
            investmentMode: investmentModeStr,
            isInvestmentPaid: isLegacy ? true : (partnerTotalPaid >= partnerInvestment),
            paidAmount: isLegacy ? partnerInvestment : (partnerTotalPaid > 0 ? partnerTotalPaid : 0)
          }
        });

        // Credit the Partner's Ledger for their capital investment
        if (isLegacy) {
          await tx.transaction.create({
            data: {
              date: purchaseDate,
              transactionMode: 'CASH', // Internal ledger mode
              type: 'CREDIT',
              amount: partnerInvestment,
              accountId: partnerAccountId,
              category: 'GENERAL',
              referenceId: vehicle.id,
              description: `Auto-Entry: Partnership Capital Investment for ${make} ${model} (${registration || 'Unregistered'})`
            }
          });
        } else {
          if (partnerPayment1Mode && partnerPaid1Amount > 0) {
            await tx.transaction.create({
              data: {
                date: purchaseDate,
                transactionMode: 'CASH', // Internal ledger mode
                type: 'CREDIT',
                amount: partnerPaid1Amount,
                accountId: partnerAccountId,
                category: 'GENERAL',
                referenceId: vehicle.id,
                description: `Auto-Entry: Partnership Capital Investment for ${make} ${model} (${registration || 'Unregistered'}) - Payment 1`
              }
            });
          }
          if (partnerPayment2Mode && partnerPaid2Amount > 0) {
            await tx.transaction.create({
              data: {
                date: purchaseDate,
                transactionMode: 'CASH', // Internal ledger mode
                type: 'CREDIT',
                amount: partnerPaid2Amount,
                accountId: partnerAccountId,
                category: 'GENERAL',
                referenceId: vehicle.id,
                description: `Auto-Entry: Partnership Capital Investment for ${make} ${model} (${registration || 'Unregistered'}) - Payment 2`
              }
            });
          }
        }


        // Record the actual payment received from the partner & pass-through debit to seller (Suppress BOTH for legacy cars)
        if (!isLegacy) {
          if (partnerPayment1Mode && partnerPayment1AccountId && partnerPaid1Amount > 0) {
            await tx.transaction.create({
              data: {
                date: purchaseDate,
                transactionMode: partnerPayment1Mode,
                type: 'CREDIT', // Money comes IN to the firm
                amount: partnerPaid1Amount,
                accountId: partnerPayment1AccountId,
                category: 'GENERAL',
                referenceId: vehicle.id,
                description: `Income: Received from ${partnerName} for car ${make} ${model} (${registration || 'Unregistered'}) - Payment 1`
              }
            });
          }
          if (partnerPayment2Mode && partnerPayment2AccountId && partnerPaid2Amount > 0) {
            await tx.transaction.create({
              data: {
                date: purchaseDate,
                transactionMode: partnerPayment2Mode,
                type: 'CREDIT', // Money comes IN to the firm
                amount: partnerPaid2Amount,
                accountId: partnerPayment2AccountId,
                category: 'GENERAL',
                referenceId: vehicle.id,
                description: `Income: Received from ${partnerName} for car ${make} ${model} (${registration || 'Unregistered'}) - Payment 2`
              }
            });
          }

          // And since this capital was used to buy the car, it passes through to the seller
          if (partnerPayment1Mode && partnerPayment1AccountId && partnerPaid1Amount > 0) {
            await tx.transaction.create({
              data: {
                date: purchaseDate,
                transactionMode: partnerPayment1Mode,
                type: 'DEBIT', // Money goes OUT to the seller
                amount: partnerPaid1Amount,
                accountId: partnerPayment1AccountId,
                category: 'VEHICLE_PURCHASE',
                referenceId: vehicle.id,
                description: `Expense: Purchased car ${make} ${model} (${registration || 'Unregistered'}) - ${partnerName} Payment 1 (from Partner Capital)`
              }
            });
          }
          if (partnerPayment2Mode && partnerPayment2AccountId && partnerPaid2Amount > 0) {
            await tx.transaction.create({
              data: {
                date: purchaseDate,
                transactionMode: partnerPayment2Mode,
                type: 'DEBIT', // Money goes OUT to the seller
                amount: partnerPaid2Amount,
                accountId: partnerPayment2AccountId,
                category: 'VEHICLE_PURCHASE',
                referenceId: vehicle.id,
                description: `Expense: Purchased car ${make} ${model} (${registration || 'Unregistered'}) - ${partnerName} Payment 2 (from Partner Capital)`
              }
            });
          }
        }
        }
    });

    revalidatePath('/inventory');
    revalidatePath('/rojmel');
    revalidatePath('/accounts');
    revalidatePath('/dashboard');
    revalidatePath('/history');
    revalidatePath('/profit');
    if (Array.isArray(uploadedDocs) && uploadedDocs.length > 0) {
      scheduleAutoDriveDocsMirror(createdVehicleId, session?.name || session?.username || 'admin');
    }

    // Non-blocking WhatsApp/SMS confirmation for Dealer/Legacy purchases (Customer deals trigger after e-Sign to avoid duplicates)
    if (sellerMobile && (purchasePartyType === 'DEALER' || isLegacy)) {
      const vehicleLabel = `${make} ${model}${registration ? ` (${registration})` : ''}`;
      sendAutoDealNotification({
        eventType: 'PURCHASE',
        mobile: sellerMobile,
        referenceId: createdVehicleId,
        templateParams: [
          sellerName || 'Customer',
          vehicleLabel,
          Number(purchasePrice || 0).toLocaleString('en-IN'),
          Math.max(0, Number(pendingAmount || 0)).toLocaleString('en-IN'),
        ],
        buildMessage: (lang) =>
          buildPurchaseMessage({
            sellerName,
            vehicleLabel,
            purchasePrice,
            paidAmount: Math.max(0, math.sub(purchasePrice, pendingAmount)),
            pendingBalance: pendingAmount,
            lang,
          }),
      }).catch(() => {});
    }

    return {
      success: true,
      vehicle: {
        id: createdVehicleId,
        make,
        model,
        year,
        registration,
        purchasePrice,
        purchasePartyType,
        sellerName,
        sellerMobile,
      },
    };
  } catch (error) {
    console.warn('Add vehicle rejected:', error?.message || error);
    return { success: false, error: error?.message || 'Failed to add vehicle.' };
  }
}

export async function payVehiclePendingBalance(formData) {
  try {
    await requireAdmin();
    const vehicleId = formData.get('vehicleId');
    const amount = toDecimal(formData.get('amount')).toNumber();
    const sourceAccountId = formData.get('sourceAccountId');

    if (!vehicleId || !sourceAccountId || isNaN(amount) || amount <= 0) {
      throw new Error('Invalid input');
    }

    const sourceAcc = await prisma.account.findUnique({ where: { id: sourceAccountId } });
    if (!sourceAcc) throw new Error('Source account not found');

    await prisma.$transaction(async (tx) => {
      await assertDayNotLocked(new Date(), tx);
      await checkSufficientBalance(tx, sourceAccountId, amount);
      try {
        await tx.$queryRaw`SELECT id FROM "Vehicle" WHERE id = ${vehicleId} FOR UPDATE`;
      } catch {}
      const vehicle = await tx.vehicle.findUnique({ where: { id: vehicleId } });
      if (!vehicle) throw new Error('Vehicle not found');
      const currentPending = toDecimal(vehicle.purchasePendingBalance).toNumber();
      if (currentPending <= 0) {
        throw new Error('This vehicle has no pending purchase balance left to pay.');
      }
      if (currentPending < amount) {
        throw new Error(`Payment (₹${amount.toLocaleString('en-IN')}) exceeds pending purchase balance (₹${currentPending.toLocaleString('en-IN')}).`);
      }

      // Update vehicle pending balance (exact Decimal subtraction; allowed even if car is already SOLD)
      await tx.vehicle.update({
        where: { id: vehicleId },
        data: {
          purchasePendingBalance: Math.max(0, math.sub(currentPending, amount))
        }
      });

      // Record Payment Source
      const isAgent = sourceAcc.type === 'DSA_AGENT' || sourceAcc.type === 'FINANCIER';
      
      await tx.transaction.create({
        data: {
          date: new Date(),
          transactionMode: sourceAcc.type === 'BANK' ? 'BANK' : 'CASH',
          type: 'DEBIT', // Paying towards pending udhari reduces account balance (Cash/Bank goes down, or Agent balance reduces)
          amount,
          accountId: sourceAccountId,
          category: 'VEHICLE_PURCHASE',
          referenceId: vehicleId,
          description: isAgent 
            ? `Auto-Entry: Paid Pending Udhari for ${vehicle.make} ${vehicle.model} (Paid by ${sourceAcc.name})`
            : `Auto-Entry: Paid Pending Udhari for ${vehicle.make} ${vehicle.model}`
        }
      });

      // If the vehicle was linked to a payable Vendor account, debit that vendor account (We owe them less)
      if (vehicle.payableAccountId) {
        await tx.transaction.create({
          data: {
            date: new Date(),
            transactionMode: sourceAcc.type === 'BANK' ? 'BANK' : 'CASH',
            type: 'DEBIT',
            amount,
            accountId: vehicle.payableAccountId,
            category: 'VEHICLE_PURCHASE',
            referenceId: vehicleId,
            description: `Auto-Entry: Received Payment for Udhari on ${vehicle.make} ${vehicle.model}`
          }
        });
      }

      await syncVehicleState(tx, vehicleId);
    });

    revalidatePath('/inventory');
    revalidatePath('/profit');
    revalidatePath('/rojmel');
    revalidatePath('/accounts');
    return { success: true };
  } catch (error) {
    console.error('Failed to pay pending balance:', error);
    return { success: false, error: error.message || 'Failed to pay pending balance.' };
  }
}

export async function sellVehicle(formData) {
  try {
    const session = await requireAdmin();
    const rawData = {
      vehicleId: formData.get('vehicleId'),
      salePrice: formData.get('salePrice'),
      saleDate: formData.get('saleDate'),
      salePartyType: formData.get('salePartyType') || 'CUSTOMER',
      customerName: formData.get('customerName'),
      customerMobile: formData.get('customerMobile'),
      receivableAccountId: formData.get('receivableAccountId') || null,
      appliedTokenId: formData.get('appliedTokenId') || null,
    };

    let parsed;
    try {
      parsed = SellVehicleSchema.parse(rawData);
    } catch (err) {
      if (err instanceof ZodError) {
        return { success: false, error: (err.issues || err.errors)?.map(e => e.message).join(', ') || 'Validation failed' };
      }
      throw err;
    }

    const {
      vehicleId,
      salePrice,
      saleDate,
      salePartyType,
      customerName,
      customerMobile,
      receivableAccountId,
      appliedTokenId,
    } = parsed;
    await assertDayNotLocked(saleDate);
    const newSaleDocs = safeParseJsonArray(formData.get('uploadedDocsJson'));
    const extraReceivedDocs = sanitizeReceivedDocs(safeParseJsonArray(formData.get('receivedDocsJson')), { allowLegacyMarkers: false });

    // Dynamic Payments
    const paymentModes = formData.getAll('paymentModes');
    const paymentAccountIds = formData.getAll('paymentAccountIds');
    const paymentAmounts = formData.getAll('paymentAmounts');
    const paymentDates = formData.getAll('paymentDates');

    let totalPaid = 0;
    const payments = [];

    for (let i = 0; i < paymentModes.length; i++) {
      const mode = paymentModes[i];
      const accountId = paymentAccountIds[i];
      const amount = toDecimal(paymentAmounts[i]).toNumber();
      if (!Number.isFinite(amount) || amount < 0) {
        return { success: false, error: `Payment #${i + 1} amount cannot be negative.` };
      }
      const dateStr = (paymentDates[i] || '').toString().trim();
      const date = dateStr ? new Date(dateStr + 'T00:00:00.000Z') : saleDate;
      if (Number.isNaN(date.getTime())) {
        return { success: false, error: `Payment #${i + 1} has an invalid date.` };
      }

      if (amount > 0 && (!mode || !accountId)) {
        return { success: false, error: `Please select Mode and Account for Payment #${i + 1}.` };
      }

      if (mode && accountId && amount > 0) {
        await assertDayNotLocked(date);
        totalPaid = math.add(totalPaid, amount);
        payments.push({ mode, accountId, amount, date });
      }
    }

    let appliedToken = null;
    if (appliedTokenId) {
      appliedToken = await prisma.vehicleToken.findUnique({ where: { id: appliedTokenId } });
      if (!appliedToken || appliedToken.vehicleId !== vehicleId) {
        return { success: false, error: 'Selected booking token does not belong to this vehicle.' };
      }
      if (appliedToken.status !== 'ACTIVE') {
        return { success: false, error: 'Selected booking token is no longer active and cannot be applied again.' };
      }
      totalPaid = math.add(totalPaid, appliedToken.amount);
    }

    if (totalPaid > salePrice) {
      return { success: false, error: 'Your payment amount (including applied tokens) cannot be greater than your income amount.' };
    }

    const pendingReceivable = math.sub(salePrice, totalPaid);
    let soldVehicleSummary = null;
    let recAccountSummary = null;

    await prisma.$transaction(async (tx) => {
      try {
        await tx.$queryRaw`SELECT id FROM "Vehicle" WHERE id = ${vehicleId} FOR UPDATE`;
      } catch {}
      // Get the vehicle with its expenses and partnerships to calculate profit and payouts
      const vehicle = await tx.vehicle.findUnique({
        where: { id: vehicleId },
        include: {
          expenses: true,
          partnerships: {
            include: {
              partnerAccount: true
            }
          },
          tokens: true
        }
      });

      if (!vehicle) throw new Error('Vehicle not found');
      if (vehicle.status === 'SOLD') throw new Error('This vehicle is already marked as SOLD. Duplicate sale blocked.');

      soldVehicleSummary = {
        id: vehicle.id,
        make: vehicle.make,
        model: vehicle.model,
        registration: vehicle.registration || 'Unregistered'
      };

      const totalExpenses = vehicle.expenses
        .filter((exp) => exp.status === 'APPROVED' && exp.expenseType !== 'INCOME')
        .reduce((sum, exp) => math.add(sum, exp.amount), 0);
      const legacyExp = toDecimal(vehicle.legacyExpenses).toNumber();
      const totalCost = math.add(math.add(vehicle.purchasePrice, totalExpenses), legacyExp);
      const profit = math.sub(salePrice, totalCost);

      let finalReceivableAccountId = receivableAccountId;
      
      let newCustomerAccountId = null;
      // Auto-create Customer Account if direct customer udhari is chosen
      if (!finalReceivableAccountId && pendingReceivable !== 0) {
        const newCustomerAccount = await tx.account.create({
          data: {
            name: `${customerName || 'Direct Customer'} (Customer)`,
            type: 'UGHRANI',
            phone: customerMobile || null,
            openingBalance: 0
          }
        });
        newCustomerAccountId = newCustomerAccount.id;
        finalReceivableAccountId = newCustomerAccountId;
      }

      if (finalReceivableAccountId) {
        recAccountSummary = await tx.account.findUnique({
          where: { id: finalReceivableAccountId },
          select: { id: true, name: true, phone: true, type: true }
        });
      }

      const existingUploadedDocs = Array.isArray(vehicle.uploadedDocs) ? vehicle.uploadedDocs : [];
      const existingKeys = new Set(existingUploadedDocs.map(d => d?.fileKey).filter(Boolean));
      const mergedUploadedDocs = [
        ...existingUploadedDocs,
        ...newSaleDocs.filter(d => d?.fileKey && !existingKeys.has(d.fileKey)),
      ];

      const existingReceivedDocs = Array.isArray(vehicle.receivedDocs) ? vehicle.receivedDocs : [];
      const mergedReceivedDocs = Array.from(new Set([...existingReceivedDocs, ...extraReceivedDocs]));

      const claimSale = await tx.vehicle.updateMany({
        where: { id: vehicleId, status: 'IN_STOCK' },
        data: {
          status: 'SOLD',
          salePrice,
          saleDate,
          salePartyType,
          profit,
          customerName,
          customerMobile,
          uploadedDocs: mergedUploadedDocs,
          receivedDocs: mergedReceivedDocs,
          salePendingBalance: pendingReceivable,
          receivableAccountId: (finalReceivableAccountId && pendingReceivable !== 0) ? finalReceivableAccountId : null
        }
      });
      if (claimSale.count !== 1) {
        throw new Error('This vehicle is already marked as SOLD. Duplicate sale blocked.');
      }

      // Handle Dynamic Payments
      for (let i = 0; i < payments.length; i++) {
        const p = payments[i];
        await tx.transaction.create({
          data: {
            date: p.date,
            transactionMode: p.mode,
            type: 'CREDIT',
            amount: p.amount,
            accountId: p.accountId,
            category: 'VEHICLE_SALE',
            referenceId: vehicleId,
            description: `Auto-Entry: Sold ${vehicle.make} ${vehicle.model} (${vehicle.registration || 'Unregistered'}) - Payment ${i + 1}`
          }
        });
      }

      // Handle Pending Receivable / Advance (Customer owes us OR We owe Customer)
      if (finalReceivableAccountId && pendingReceivable !== 0) {
        const isInternalAgent = finalReceivableAccountId !== newCustomerAccountId;
        const receivablePaymentMode = isInternalAgent ? formData.get('receivablePaymentMode') || 'CASH' : 'CASH';
        
        const initialPaid = Math.max(0, Number(salePrice) - Number(pendingReceivable));
        const breakdownNote = `[Total: ₹${Number(salePrice).toLocaleString('en-IN')} | Paid: ₹${initialPaid.toLocaleString('en-IN')} | Need to Pay: ₹${Number(pendingReceivable).toLocaleString('en-IN')}]`;
        
        const isLoanAgent = recAccountSummary && ['DSA_AGENT', 'FINANCIER'].includes(recAccountSummary.type);
        const txType = isLoanAgent
          ? (pendingReceivable > 0 ? 'CREDIT' : 'DEBIT')
          : (pendingReceivable > 0 ? 'DEBIT' : 'CREDIT');

        const txDesc = isLoanAgent
          ? `Auto-Entry: ${pendingReceivable > 0 ? 'Pending Loan Disbursement' : 'Advance Repayment'} from sale of ${vehicle.make} ${vehicle.model} (${vehicle.registration || 'Unregistered'}) ${breakdownNote}`
          : `Auto-Entry: ${pendingReceivable > 0 ? 'Pending Receivable' : 'Advance Received'} from sale of ${vehicle.make} ${vehicle.model} (${vehicle.registration || 'Unregistered'}) ${breakdownNote}`;

        await tx.transaction.create({
          data: {
            date: saleDate,
            transactionMode: receivablePaymentMode,
            type: txType,
            amount: Math.abs(pendingReceivable),
            accountId: finalReceivableAccountId,
            category: 'VEHICLE_SALE',
            referenceId: vehicleId,
            description: txDesc
          }
        });
      }

      // Mark Token as Applied atomically (blocks concurrent double-apply & cross-vehicle misuse)
      if (appliedToken && appliedToken.status === 'ACTIVE') {
        const appliedResult = await tx.vehicleToken.updateMany({
          where: { id: appliedToken.id, vehicleId, status: 'ACTIVE' },
          data: { status: 'APPLIED' }
        });
        if (appliedResult.count !== 1) {
          throw new Error('This booking token was already applied or changed. Please refresh and retry.');
        }
      }

      // Automatically Forfeit all OTHER active tokens for this vehicle
      const activeTokensToForfeit = vehicle.tokens.filter(t => t.status === 'ACTIVE' && t.id !== appliedTokenId);
      
      for (const tokenToForfeit of activeTokensToForfeit) {
        // 1. Update status to FORFEITED atomically (skips safely if refunded concurrently)
        const forfeited = await tx.vehicleToken.updateMany({
          where: { id: tokenToForfeit.id, vehicleId, status: 'ACTIVE' },
          data: { status: 'FORFEITED' }
        });
        if (forfeited.count !== 1) continue;

        // 2. Record it as an INCOME Expense (100% firm profit)
        await tx.expense.create({
          data: {
            amount: tokenToForfeit.amount,
            date: saleDate,
            description: `Auto-Forfeited Token Income: ${tokenToForfeit.customerName} (Ref: ${vehicle.make} ${vehicle.registration || 'Unregistered'})`,
            expenseType: 'INCOME',
            // DO NOT link to vehicleId, so it stays 100% firm profit
            status: 'APPROVED',
            requestedAccountId: tokenToForfeit.paymentAccountId,
            requestedMode: tokenToForfeit.paymentMode === 'SPLIT' ? 'CASH' : tokenToForfeit.paymentMode,
            customerName: tokenToForfeit.customerName,
            customerMobile: tokenToForfeit.customerMobile,
          }
        });
      }

      // Record Profit/Loss Distribution

      // (Removed as per user request: The user prefers to manually log profit payments via the Vehicle Details modal instead of auto-generating them on sale)
      if (vehicle.partnerships && vehicle.partnerships.length > 0) {
        // No auto-ledger entries are created here.
      }

      await syncVehicleState(tx, vehicleId);
    });
    revalidatePath('/inventory');
    revalidatePath('/history');
    revalidatePath('/dashboard');
    revalidatePath('/rojmel');
    revalidatePath('/accounts');
    revalidatePath('/profit');
    revalidatePath('/expenses');
    if (Array.isArray(newSaleDocs) && newSaleDocs.length > 0) {
      scheduleAutoDriveDocsMirror(vehicleId, session?.name || session?.username || 'admin');
    }

    // Non-blocking WhatsApp/SMS confirmation for Dealer sales (Customer deals trigger after e-Sign to avoid duplicates)
    if (customerMobile && salePartyType === 'DEALER') {
      const vehicleLabel = `${soldVehicleSummary.make} ${soldVehicleSummary.model}${
        soldVehicleSummary.registration ? ` (${soldVehicleSummary.registration})` : ''
      }`;
      sendAutoDealNotification({
        eventType: 'SALE',
        mobile: customerMobile,
        referenceId: vehicleId,
        templateParams: [
          customerName || 'Customer',
          vehicleLabel,
          Number(salePrice || 0).toLocaleString('en-IN'),
          Math.max(0, Number(pendingReceivable || 0)).toLocaleString('en-IN'),
        ],
        buildMessage: (lang) =>
          buildSaleMessage({
            customerName,
            vehicleLabel,
            salePrice,
            pendingBalance: pendingReceivable,
            lang,
          }),
      }).catch(() => {});
    }

    return { 
      success: true,
      vehicleInfo: soldVehicleSummary,
      receivableAccount: recAccountSummary,
      salePrice,
      salePartyType,
      downPayment: totalPaid,
      pendingBalance: pendingReceivable,
      customerName,
      customerMobile,
      saleDate: saleDate.toISOString()
    };
  } catch (error) {
    console.error('Failed to sell vehicle:', error);
    return { success: false, error: error.message || 'Failed to sell vehicle.' };
  }
}

/**
 * Cleanly reverses a SOLD vehicle back to IN_STOCK at its original purchase cost.
 * - Refunds actual Cash/Bank received via audited DEBIT counter-entries (`Sale Return Refund:`)
 * - Reverses any remaining unpaid customer (`UGHRANI`) or loan agent (`FINANCIER`/`DSA_AGENT`) receivable
 * - Marks APPLIED booking tokens as REFUNDED when refunded
 * - Marks SALE agreements as CANCELLED (preserving signed PDFs & full audit trail)
 * - Removes unsettled auto-generated Profit/Loss Share entries (blocks if real partner payout exists)
 * - Clears salePrice / saleDate / profit so ZERO fake profit stays in monthly reports
 */
export async function returnSoldVehicle(formData) {
  try {
    const actor = await requireAdmin();
    const vehicleId = String(formData.get('vehicleId') || '').trim();
    const rawDate = String(formData.get('returnDate') || '').trim();
    const reason = String(formData.get('reason') || 'Customer returned vehicle').trim().slice(0, 240);
    const refundAppliedToken = String(formData.get('refundAppliedToken') || 'true') === 'true';
    const rawRefunds = formData.get('refunds');

    if (!vehicleId) return { success: false, error: 'Vehicle ID is required.' };
    if (!rawDate) return { success: false, error: 'Return date is required.' };
    const returnDate = new Date(rawDate);
    if (Number.isNaN(returnDate.getTime())) {
      return { success: false, error: 'Invalid return date.' };
    }
    await assertDayNotLocked(returnDate);

    let refunds = [];
    try {
      const parsed = JSON.parse(rawRefunds || '[]');
      if (Array.isArray(parsed)) {
        refunds = parsed
          .map((r) => ({
            mode: r.mode === 'BANK' ? 'BANK' : 'CASH',
            accountId: String(r.accountId || '').trim(),
            amount: math.round(toDecimal(r.amount || 0).toNumber()),
          }))
          .filter((r) => r.amount > 0);
      }
    } catch {
      return { success: false, error: 'Invalid refund payment split format.' };
    }

    for (let i = 0; i < refunds.length; i++) {
      if (!refunds[i].accountId) {
        return { success: false, error: `Please select a Cash/Bank account for Refund #${i + 1}.` };
      }
    }

    const totalRefund = math.sum(refunds.map((r) => r.amount));
    if (totalRefund < 0) {
      return { success: false, error: 'Refund amount cannot be negative.' };
    }

    // Aggregate balance check per account (enforced atomically inside the transaction with FOR UPDATE lock)
    const requiredByAccount = new Map();
    for (const r of refunds) {
      requiredByAccount.set(r.accountId, math.add(requiredByAccount.get(r.accountId) || 0, r.amount));
    }

    let summary = null;

    await prisma.$transaction(async (tx) => {
      try {
        await tx.$queryRaw`SELECT id FROM "Vehicle" WHERE id = ${vehicleId} FOR UPDATE`;
      } catch {}

      for (const [accId, reqAmt] of requiredByAccount.entries()) {
        await checkSufficientBalance(tx, accId, reqAmt);
      }

      const vehicle = await tx.vehicle.findUnique({
        where: { id: vehicleId },
        include: {
          tokens: true,
          agreements: { where: { agreementType: 'SALE' } },
          partnerships: { include: { partnerAccount: true } },
        },
      });
      if (!vehicle) throw new Error('Vehicle not found.');
      if (vehicle.status !== 'SOLD') {
        throw new Error('Only SOLD vehicles can be returned.');
      }

      // Block silent corruption if real Cash/Bank partner profit payout already occurred
      const settledPartnerPayouts = await tx.transaction.findMany({
        where: {
          referenceId: vehicleId,
          category: 'GENERAL',
          type: 'DEBIT',
          account: { type: { in: ['BANK', 'CASH'] } },
          OR: [
            { description: { contains: 'Paid Full Settlement' } },
            { description: { contains: 'Paid Settlement' } },
            { description: { contains: 'Settlement' } },
          ],
        },
        select: { id: true, amount: true },
      });
      if (settledPartnerPayouts.length > 0) {
        const paidOut = math.sum(settledPartnerPayouts.map((t) => t.amount || 0));
        throw new Error(
          `Cannot auto-return: partner settlement payout(s) of ₹${paidOut.toLocaleString('en-IN')} already recorded on this vehicle. Reverse partner payout first in History.`
        );
      }

      const prevSalePrice = toDecimal(vehicle.salePrice || 0).toNumber();
      const prevProfit = toDecimal(vehicle.profit || 0).toNumber();
      const prevPending = Math.max(0, toDecimal(vehicle.salePendingBalance || 0).toNumber());
      const prevCustomerName = vehicle.customerName || 'Customer';
      const regLabel = vehicle.registration || 'Unregistered';
      const carLabel = `${vehicle.make} ${vehicle.model} (${regLabel})`;

      // Validate refund accounts exist & are Cash/Bank
      if (refunds.length > 0) {
        const accRows = await tx.account.findMany({
          where: { id: { in: Array.from(requiredByAccount.keys()) } },
          select: { id: true, type: true, name: true },
        });
        const accMap = new Map(accRows.map((a) => [a.id, a]));
        for (const r of refunds) {
          const acc = accMap.get(r.accountId);
          if (!acc || (acc.type !== 'CASH' && acc.type !== 'BANK')) {
            throw new Error('Refund must be paid from a firm Cash or Bank account.');
          }
        }
      }

      // Compute maximum refundable = actual Cash/Bank received on sale + applied tokens
      const saleTxs = await tx.transaction.findMany({
        where: { referenceId: vehicleId, category: 'VEHICLE_SALE' },
        include: { account: { select: { id: true, type: true, name: true } } },
      });
      const firmReceived = saleTxs
        .filter((t) => t.type === 'CREDIT' && (t.account?.type === 'CASH' || t.account?.type === 'BANK'))
        .reduce((s, t) => math.add(s, t.amount || 0), 0);
      const firmAlreadyRefunded = saleTxs
        .filter((t) => t.type === 'DEBIT' && (t.account?.type === 'CASH' || t.account?.type === 'BANK') && /refund/i.test(t.description || ''))
        .reduce((s, t) => math.add(s, t.amount || 0), 0);
      const appliedTokens = (vehicle.tokens || []).filter((t) => t.status === 'APPLIED');
      const appliedTokenTotal = appliedTokens.reduce((s, t) => math.add(s, t.amount || 0), 0);
      const maxRefundable = Math.max(
        0,
        math.add(math.sub(firmReceived, firmAlreadyRefunded), refundAppliedToken ? appliedTokenTotal : 0)
      );

      if (totalRefund > math.add(maxRefundable, 0.01)) {
        throw new Error(
          `Refund (₹${totalRefund.toLocaleString('en-IN')}) cannot exceed net amount received from this sale (₹${maxRefundable.toLocaleString('en-IN')}).`
        );
      }

      // Atomic claim: flip vehicle back to IN_STOCK at original purchase cost
      const claimed = await tx.vehicle.updateMany({
        where: { id: vehicleId, status: 'SOLD' },
        data: {
          status: 'IN_STOCK',
          salePrice: null,
          saleDate: null,
          salePendingBalance: 0,
          profit: null,
          customerName: null,
          customerMobile: null,
          receivableAccountId: null,
        },
      });
      if (claimed.count !== 1) {
        throw new Error('This vehicle is no longer marked as SOLD. Please refresh.');
      }

      // 1) Create Cash/Bank refund counter-entries (DEBIT)
      for (let i = 0; i < refunds.length; i++) {
        const r = refunds[i];
        await tx.transaction.create({
          data: {
            date: returnDate,
            transactionMode: r.mode,
            type: 'DEBIT',
            amount: r.amount,
            accountId: r.accountId,
            category: 'VEHICLE_SALE',
            referenceId: vehicleId,
            description: `Sale Return Refund: ${carLabel} to ${prevCustomerName}${refunds.length > 1 ? ` (Part ${i + 1})` : ''} — ${reason}`,
          },
        });
      }

      // 2) Reverse any remaining uncollected Customer / Loan Agent receivable so their ledger nets to ₹0
      if (vehicle.receivableAccountId && prevPending > 0) {
        const recAcc = await tx.account.findUnique({
          where: { id: vehicle.receivableAccountId },
          select: { id: true, type: true, name: true },
        });
        const isLoanAgent = recAcc && (recAcc.type === 'FINANCIER' || recAcc.type === 'DSA_AGENT');
        await tx.transaction.create({
          data: {
            date: returnDate,
            transactionMode: 'CASH',
            type: isLoanAgent ? 'DEBIT' : 'CREDIT',
            amount: prevPending,
            accountId: vehicle.receivableAccountId,
            category: 'VEHICLE_SALE',
            referenceId: vehicleId,
            description: `Sale Return Reversal (Cancelled ${isLoanAgent ? 'Loan ' : ''}Receivable): ${carLabel} — ${reason}`,
          },
        });
      }

      // 3) Flip APPLIED booking tokens to REFUNDED when refunding them
      if (refundAppliedToken && appliedTokens.length > 0) {
        for (const tok of appliedTokens) {
          await tx.vehicleToken.updateMany({
            where: { id: tok.id, vehicleId, status: 'APPLIED' },
            data: { status: 'REFUNDED' },
          });
        }
      }

      // 4) Remove unsettled Auto-Entry Profit/Loss Share ledger entries
      await tx.transaction.deleteMany({
        where: {
          referenceId: vehicleId,
          category: 'GENERAL',
          OR: [
            { description: { startsWith: 'Auto-Entry: Profit Share' } },
            { description: { startsWith: 'Auto-Entry: Loss Share' } },
          ],
        },
      });

      // 5) Mark SALE agreements as EXPIRED with saleReturned audit metadata (zero schema migration, preserves PDFs & trail)
      for (const agr of vehicle.agreements || []) {
        const prevTrail =
          agr.auditTrail && typeof agr.auditTrail === 'object' && !Array.isArray(agr.auditTrail)
            ? agr.auditTrail
            : {};
        await tx.vehicleAgreement.update({
          where: { id: agr.id },
          data: {
            status: 'EXPIRED',
            failureReason: `Sale returned on ${returnDate.toISOString().slice(0, 10)}: ${reason}`,
            auditTrail: {
              ...prevTrail,
              saleReturned: true,
              saleReturnedAt: returnDate.toISOString(),
              saleReturnedBy: actor?.name || actor?.email || 'ADMIN',
              saleReturnReason: reason,
              saleReturnRefundTotal: totalRefund,
              saleReturnPrevSalePrice: prevSalePrice,
              saleReturnPrevProfit: prevProfit,
            },
          },
        });
      }

      summary = {
        vehicleId,
        carLabel,
        prevSalePrice,
        prevProfit,
        prevPending,
        totalRefund,
        restoredCost: toDecimal(vehicle.purchasePrice || 0).toNumber(),
      };
    });

    revalidatePath('/inventory');
    revalidatePath('/profit');
    revalidatePath('/accounts');
    revalidatePath('/history');
    revalidatePath('/agreements');
    revalidatePath('/expenses');
    revalidatePath('/dashboard');

    return { success: true, summary };
  } catch (error) {
    console.error('Failed to return sold vehicle:', error);
    return { success: false, error: error?.message || 'Failed to return sold vehicle.' };
  }
}

export async function updateVehicleSaleAction(formData) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') return { success: false, error: 'Unauthorized' };

    const vehicleId = formData.get('vehicleId');
    const newSaleDateStr = formData.get('saleDate');
    const customerName = formData.get('customerName');
    const customerMobile = formData.get('customerMobile');
    const rawSalePartyType = formData.get('salePartyType')?.toString().trim().toUpperCase();
    const salePartyType = rawSalePartyType === 'DEALER' || rawSalePartyType === 'CUSTOMER' ? rawSalePartyType : null;

    if (!vehicleId || !newSaleDateStr) {
      return { success: false, error: 'Vehicle ID and Sale Date are required' };
    }

    const newSaleDate = new Date(newSaleDateStr + 'T00:00:00.000Z');
    if (Number.isNaN(newSaleDate.getTime())) {
      return { success: false, error: 'Invalid sale date.' };
    }
    await assertDayNotLocked(newSaleDate);

    await prisma.$transaction(async (tx) => {
      try {
        await tx.$queryRaw`SELECT id FROM "Vehicle" WHERE id = ${vehicleId} FOR UPDATE`;
      } catch {}
      const vehicle = await tx.vehicle.findUnique({ where: { id: vehicleId } });
      if (!vehicle || vehicle.status !== 'SOLD') {
        throw new Error('Sold vehicle not found');
      }
      if (vehicle.saleDate) {
        await assertDayNotLocked(vehicle.saleDate, tx);
      }

      // Lock partyType once a finalized SALE legal agreement exists
      if (salePartyType && salePartyType !== vehicle.salePartyType) {
        const signedSaleAgr = await tx.vehicleAgreement.findFirst({
          where: {
            vehicleId,
            agreementType: 'SALE',
            status: { in: ['COMPLETED', 'OFFLINE_SIGNED'] },
          },
          select: { id: true, status: true },
        });
        if (signedSaleAgr) {
          throw new Error(
            `Cannot change party type (${vehicle.salePartyType || 'CUSTOMER'} to ${salePartyType}) because a ${signedSaleAgr.status} Sale Agreement is already locked for this vehicle.`
          );
        }
      }

      // Update vehicle sale metadata
      await tx.vehicle.update({
        where: { id: vehicleId },
        data: {
          saleDate: newSaleDate,
          ...(customerName !== undefined ? { customerName } : {}),
          ...(customerMobile !== undefined ? { customerMobile } : {}),
          ...(salePartyType ? { salePartyType } : {})
        }
      });

      // Synchronize all sale transactions to the new sale date
      await tx.transaction.updateMany({
        where: {
          referenceId: vehicleId,
          category: 'VEHICLE_SALE'
        },
        data: { date: newSaleDate }
      });

      // Synchronize partner share transactions if any
      await tx.transaction.updateMany({
        where: {
          referenceId: vehicleId,
          category: 'GENERAL',
          OR: [
            { description: { startsWith: 'Auto-Entry: Profit Share' } },
            { description: { startsWith: 'Auto-Entry: Loss Share' } }
          ]
        },
        data: { date: newSaleDate }
      });

      await syncVehicleState(tx, vehicleId);
      await markDraftAgreementsOutdated(tx, {
        vehicleId,
        agreementType: 'SALE',
        reason: 'Sale date or customer details edited',
      });
    });

    revalidatePath('/inventory');
    revalidatePath('/history');
    revalidatePath('/profit');
    revalidatePath('/expenses');
    revalidatePath('/accounts');
    revalidatePath('/rojmel');
    revalidatePath('/dashboard');
    revalidatePath('/');
    return { success: true };
  } catch (error) {
    console.error('Failed to update vehicle sale:', error);
    return { success: false, error: error.message || 'Failed to update sale details' };
  }
}

export async function addRepairExpense(formData) {
  try {
    await requireAdmin();
    const vehicleId = formData.get('vehicleId');
    const amount = Math.round(parseFloat((formData.get('amount') || '0').toString().replace(/,/g, '')) * 100) / 100;
    const description = formData.get('description')?.toString().trim();

    if (!vehicleId || !description || !Number.isFinite(amount) || amount <= 0) {
      return { success: false, error: 'Valid vehicle, description, and positive amount are required.' };
    }

    // Auto-ledger parameters
    const accountId = formData.get('accountId');
    const mode = formData.get('mode');

    if (amount > 0 && !accountId) {
      return { success: false, error: 'Please select a Cash or Bank account for the repair expense.' };
    }

    await prisma.$transaction(async (tx) => {
      try {
        await tx.$queryRaw`SELECT id FROM "Vehicle" WHERE id = ${vehicleId} FOR UPDATE`;
      } catch {}
      const vehicle = await tx.vehicle.findUnique({ where: { id: vehicleId } });
      if (!vehicle) throw new Error('Vehicle not found.');
      await assertDayNotLocked(new Date(), tx);

      if (mode && accountId && amount > 0) {
        await checkSufficientBalance(tx, accountId, amount);
      }
      const expense = await tx.expense.create({
        data: {
          amount,
          date: new Date(),
          description,
          expenseType: 'CAR_EXPENSE',
          status: 'APPROVED',
          requestedAccountId: accountId || null,
          requestedMode: mode || 'CASH',
          vehicleId
        }
      });

      if (accountId && mode) {
        await tx.transaction.create({
          data: {
            date: new Date(),
            transactionMode: mode,
            type: 'DEBIT',
            amount: amount,
            accountId: accountId,
            category: 'EXPENSE',
            referenceId: expense.id,
            description: `Auto-Entry (Car Repair): ${description} - ${vehicle.make} ${vehicle.model} (${vehicle.registration || 'Unregistered'})`
          }
        });
      }

      await syncVehicleState(tx, vehicleId);
    });

    revalidatePath('/inventory');
    revalidatePath('/rojmel');
    return { success: true };
  } catch (error) {
    console.error('Failed to add expense:', error);
    return { success: false, error: error.message || 'Failed to add repair expense.' };
  }
}

export async function payPartnerPendingInvestment(formData) {
  try {
    await requireAdmin();
    const partnershipId = formData.get('partnershipId');
    const amount = toDecimal(formData.get('amount')).toNumber();
    const targetAccountId = formData.get('targetAccountId'); // The firm's Cash/Bank receiving the money

    if (!partnershipId || !targetAccountId || isNaN(amount) || amount <= 0) {
      throw new Error('Invalid input');
    }

    const targetAcc = await prisma.account.findUnique({ where: { id: targetAccountId } });
    if (!targetAcc) throw new Error('Target receiving account not found');

    await prisma.$transaction(async (tx) => {
      await assertDayNotLocked(new Date(), tx);
      try {
        await tx.$queryRaw`SELECT id FROM "Partnership" WHERE id = ${partnershipId} FOR UPDATE`;
      } catch {}
      const partnership = await tx.partnership.findUnique({ 
        where: { id: partnershipId },
        include: { vehicle: true, partnerAccount: true }
      });
      if (!partnership) throw new Error('Partnership not found');
      
      const remainingUnpaid = math.sub(partnership.investmentAmount, partnership.paidAmount);
      if (remainingUnpaid < amount) {
        throw new Error('Payment exceeds the pending unpaid investment balance');
      }

      // Update partnership paid amount
      const newPaidAmount = math.add(partnership.paidAmount, amount);
      await tx.partnership.update({
        where: { id: partnershipId },
        data: {
          paidAmount: newPaidAmount,
          isInvestmentPaid: newPaidAmount >= toDecimal(partnership.investmentAmount).toNumber()
        }
      });

      // 1. We also need to credit the Partner's Ledger to reflect they actually gave us more of their share
      await tx.transaction.create({
        data: {
          date: new Date(),
          transactionMode: 'CASH', // Internal ledger mode
          type: 'CREDIT', 
          amount: amount,
          accountId: partnership.partnerAccountId,
          category: 'GENERAL',
          referenceId: partnership.vehicleId,
          description: `Auto-Entry: Paid Pending Investment Share for ${partnership.vehicle.make} ${partnership.vehicle.model}`
        }
      });

      // 2. We credit the Firm's Cash/Bank account to receive the money
      await tx.transaction.create({
        data: {
          date: new Date(),
          transactionMode: targetAcc.type === 'BANK' ? 'BANK' : 'CASH',
          type: 'CREDIT', // Money IN
          amount: amount,
          accountId: targetAccountId,
          category: 'GENERAL',
          referenceId: partnership.vehicleId,
          description: `Auto-Entry: Received Pending Capital from ${partnership.partnerAccount.name} for ${partnership.vehicle.make} ${partnership.vehicle.model}`
        }
      });

      // 3. We pass this money directly to the seller ONLY IF seller is still owed money and vehicle is NOT sold
      const sellerPending = Number(partnership.vehicle.purchasePendingBalance || 0);
      if (sellerPending > 0 && partnership.vehicle.status !== 'SOLD') {
        const payToSellerAmt = Math.min(amount, sellerPending);
        await tx.transaction.create({
          data: {
            date: new Date(),
            transactionMode: targetAcc.type === 'BANK' ? 'BANK' : 'CASH',
            type: 'DEBIT', // Money OUT to seller
            amount: payToSellerAmt,
            accountId: targetAccountId,
            category: 'VEHICLE_PURCHASE',
            referenceId: partnership.vehicleId,
            description: `Auto-Entry: Paid to Seller (from Partner Capital) for ${partnership.vehicle.make} ${partnership.vehicle.model}`
          }
        });

        // 4. And since we paid the seller, reduce the pending balance on the car
        await tx.vehicle.update({
          where: { id: partnership.vehicleId },
          data: {
            purchasePendingBalance: Math.max(0, sellerPending - payToSellerAmt)
          }
        });
      }

      await syncVehicleState(tx, partnership.vehicleId);
    });

    revalidatePath('/inventory');
    revalidatePath('/rojmel');
    return { success: true };
  } catch (error) {
    console.error('Failed to pay partner pending investment:', error);
    return { success: false, error: error.message || 'Failed to process payment.' };
  }
}

export async function payPartnerProfit(formData) {
  try {
    await requireAdmin();
    const partnershipId = formData.get('partnershipId');
    const amount = toDecimal(formData.get('amount')).toNumber();
    const sourceAccountId = formData.get('sourceAccountId'); // Firm's Cash/Bank
    const isFullSettlement = formData.get('isFullSettlement') === 'true';

    if (!partnershipId || !sourceAccountId || isNaN(amount) || amount <= 0) {
      throw new Error('Invalid input');
    }

    const sourceAcc = await prisma.account.findUnique({ where: { id: sourceAccountId } });
    if (!sourceAcc) throw new Error('Source payment account not found');

    await prisma.$transaction(async (tx) => {
      await assertDayNotLocked(new Date(), tx);
      await checkSufficientBalance(tx, sourceAccountId, amount);
      const partnership = await tx.partnership.findUnique({ 
        where: { id: partnershipId },
        include: { vehicle: true, partnerAccount: true }
      });
      if (!partnership) throw new Error('Partnership not found');
      
      const descPrefix = isFullSettlement ? 'Paid Full Settlement' : 'Paid Settlement';
      const descPartner = isFullSettlement ? 'Received Full Settlement' : 'Received Settlement';

      // 1. DEBIT the Partner's Ledger for this settlement installment to reduce what the firm owes them
      await tx.transaction.create({
        data: {
          date: new Date(),
          transactionMode: sourceAcc.type === 'BANK' ? 'BANK' : 'CASH',
          type: 'DEBIT',
          amount: amount,
          accountId: partnership.partnerAccountId,
          category: 'GENERAL',
          referenceId: partnership.vehicleId,
          description: `Auto-Entry: ${descPartner} for ${partnership.vehicle.make} ${partnership.vehicle.model}`
        }
      });

      // 2. DEBIT from Firm's Cash/Bank Account (Payout from firm drawer/bank)
      await tx.transaction.create({
        data: {
          date: new Date(),
          transactionMode: sourceAcc.type === 'BANK' ? 'BANK' : 'CASH',
          type: 'DEBIT', // Money OUT of firm
          amount: amount,
          accountId: sourceAccountId,
          category: 'GENERAL',
          referenceId: partnership.vehicleId,
          description: `Auto-Entry: ${descPrefix} to ${partnership.partnerAccount.name} for ${partnership.vehicle.make} ${partnership.vehicle.model}`
        }
      });

      await syncVehicleState(tx, partnership.vehicleId);
    });

    revalidatePath('/inventory');
    revalidatePath('/rojmel');
    revalidatePath('/expenses');
    revalidatePath('/accounts');
    return { success: true };
  } catch (error) {
    console.error('Failed to pay partner profit:', error);
    return { success: false, error: error.message || 'Failed to pay partner profit.' };
  }
}

export async function updateVehicleDocuments(vehicleId, receivedDocsArray) {
  try {
    await requireAdmin();
    const existing = await prisma.vehicle.findUnique({
      where: { id: vehicleId },
      select: { receivedDocs: true },
    });
    const preservedLegacy = Array.isArray(existing?.receivedDocs)
      ? existing.receivedDocs.filter((d) => typeof d === 'string' && d.startsWith('__'))
      : [];
    const cleanIncoming = sanitizeReceivedDocs(receivedDocsArray, { allowLegacyMarkers: false });
    const mergedDocs = Array.from(new Set([...cleanIncoming, ...preservedLegacy]));
    await prisma.vehicle.update({
      where: { id: vehicleId },
      data: {
        receivedDocs: mergedDocs,
      }
    });
    await markDraftAgreementsOutdated(prisma, {
      vehicleId,
      agreementType: 'PURCHASE',
      reason: 'Document handover checklist updated',
    });
    revalidatePath('/inventory');
    return { success: true };
  } catch (error) {
    console.error('Failed to update documents:', error);
    return { success: false, error: 'Failed to update documents.' };
  }
}

export async function updateVehicleUploadedDocs(vehicleId, uploadedDocsArray) {
  try {
    const actor = await requireAdmin();
    const cleanDocs = Array.isArray(uploadedDocsArray) ? uploadedDocsArray : [];
    await prisma.vehicle.update({
      where: { id: vehicleId },
      data: {
        uploadedDocs: cleanDocs,
      }
    });
    revalidatePath('/inventory');
    if (cleanDocs.length > 0) {
      scheduleAutoDriveDocsMirror(vehicleId, actor?.name || actor?.username || 'admin');
    }
    return { success: true };
  } catch (error) {
    console.error('Failed to update uploaded documents:', error);
    return { success: false, error: 'Failed to update uploaded documents.' };
  }
}




export async function editVehicleAdvanced(formData) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') return { success: false, error: 'Unauthorized' };

    const vehicleId = formData.get('vehicleId');
    const make = formData.get('make');
    const model = formData.get('model');
    const yearRaw = formData.get('year');
    const parsedYear = yearRaw !== null && yearRaw !== undefined && yearRaw !== '' ? parseInt(yearRaw.toString(), 10) : null;
    const year = !isNaN(parsedYear) && parsedYear > 0 ? parsedYear : null;
    const registration = formData.get('registration') ? formData.get('registration').toString().trim().toUpperCase() : null;
    const rawPurchasePartyType = formData.get('purchasePartyType')?.toString().trim().toUpperCase();
    const purchasePartyType = rawPurchasePartyType === 'DEALER' || rawPurchasePartyType === 'CUSTOMER' ? rawPurchasePartyType : null;
    
    // Parse financials
    const purchasePriceRaw = formData.get('purchasePrice');
    const legacyExpensesRaw = formData.get('legacyExpenses');
    const purchasePrice = purchasePriceRaw !== null && purchasePriceRaw !== '' ? Number(purchasePriceRaw.replace(/,/g, '')) : undefined;
    const legacyExpenses = legacyExpensesRaw !== null && legacyExpensesRaw !== '' ? Number(legacyExpensesRaw.replace(/,/g, '')) : undefined;

    if (purchasePrice !== undefined && (!Number.isFinite(purchasePrice) || purchasePrice <= 0)) {
      return { success: false, error: 'Purchase price must be a valid positive number' };
    }
    if (legacyExpenses !== undefined && (!Number.isFinite(legacyExpenses) || legacyExpenses < 0)) {
      return { success: false, error: 'Legacy expenses must be zero or positive' };
    }
    
    // Parse Date (safe YYYY-MM-DD UTC midnight parsing)
    const purchaseDateRaw = formData.get('purchaseDate')?.toString().trim();
    const purchaseDate = purchaseDateRaw
      ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(purchaseDateRaw) ? `${purchaseDateRaw}T00:00:00.000Z` : purchaseDateRaw)
      : undefined;
    if (purchaseDate && Number.isNaN(purchaseDate.getTime())) {
      return { success: false, error: 'Invalid purchase date' };
    }

    if (!vehicleId || !make || !model) {
      return { success: false, error: 'Make and Model are required' };
    }

    await prisma.$transaction(async (tx) => {
      try {
        await tx.$queryRaw`SELECT id FROM "Vehicle" WHERE id = ${vehicleId} FOR UPDATE`;
      } catch {}
      const existing = await tx.vehicle.findUnique({ 
        where: { id: vehicleId }
      });
      
      if (!existing) throw new Error('Vehicle not found');
      if (!existing.isLegacy && purchaseDate && purchaseDate.getTime() !== existing.purchaseDate.getTime()) {
        await assertDayNotLocked(existing.purchaseDate, tx);
        await assertDayNotLocked(purchaseDate, tx);
      }

      // Lock purchasePartyType once a finalized PURCHASE legal agreement exists
      if (purchasePartyType && purchasePartyType !== existing.purchasePartyType) {
        const signedPurchaseAgr = await tx.vehicleAgreement.findFirst({
          where: {
            vehicleId,
            agreementType: 'PURCHASE',
            status: { in: ['COMPLETED', 'OFFLINE_SIGNED'] },
          },
          select: { id: true, status: true },
        });
        if (signedPurchaseAgr) {
          throw new Error(
            `Cannot change party type (${existing.purchasePartyType || 'CUSTOMER'} to ${purchasePartyType}) because a ${signedPurchaseAgr.status} Purchase Agreement is already locked for this vehicle.`
          );
        }
      }

      if (registration && existing.status === 'IN_STOCK') {
        const normalizedTarget = normalizeRegKey(registration);
        if (normalizedTarget) {
          try {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'hm_reg_' + normalizedTarget}))`;
          } catch {}
        }
        const otherInStock = await tx.vehicle.findMany({
          where: {
            id: { not: vehicleId },
            status: 'IN_STOCK',
            registration: { not: null },
          },
          select: { id: true, registration: true },
        });
        const duplicateInStock = otherInStock.find(
          (v) => normalizeRegKey(v.registration) === normalizedTarget
        );
        if (duplicateInStock) {
          throw new Error('This registration number is already in stock.');
        }
      }

      let dataToUpdate = {
        make,
        model,
        registration,
        year,
        ...(purchasePartyType ? { purchasePartyType } : {}),
      };

        if (existing.isLegacy) {
          if (purchasePrice !== undefined) dataToUpdate.purchasePrice = purchasePrice;
          if (legacyExpenses !== undefined) dataToUpdate.legacyExpenses = legacyExpenses;

          const purchasePendingBalanceRaw = formData.get('purchasePendingBalance');
          const rawTrimmedPending = purchasePendingBalanceRaw !== null ? String(purchasePendingBalanceRaw).replace(/,/g, '').trim() : '';
          const parsedPending = rawTrimmedPending !== '' ? Number(rawTrimmedPending) : undefined;
          const purchasePendingBalance = parsedPending !== undefined && Number.isFinite(parsedPending) ? parsedPending : undefined;
          const payableAccountId = formData.get('payableAccountId') || null;

          if (purchasePendingBalance !== undefined) {
             const finalPrice = purchasePrice !== undefined ? purchasePrice : Number(existing.purchasePrice);
             if (purchasePendingBalance < 0) {
                 throw new Error("Pending balance cannot be less than zero.");
             }
             if (purchasePendingBalance > finalPrice) {
                 throw new Error(`Critical Error: Pending balance (₹${purchasePendingBalance}) cannot be greater than the total Purchase Price (₹${finalPrice}).`);
             }

             dataToUpdate.purchasePendingBalance = purchasePendingBalance;
           dataToUpdate.payableAccountId = payableAccountId;

           const delta = purchasePendingBalance - Number(existing.purchasePendingBalance || 0);

           if (delta !== 0) {
              const udhariTx = await tx.transaction.findFirst({
                where: {
                  referenceId: vehicleId,
                  category: 'VEHICLE_PURCHASE',
                  type: 'CREDIT',
                  transactionMode: 'CASH',
                  account: {
                    type: { notIn: ['BANK', 'CASH'] }
                  }
                }
              });

              if (udhariTx) {
                 const newTxAmount = Number(udhariTx.amount) + delta;
                 if (newTxAmount > 0) {
                   await tx.transaction.update({
                     where: { id: udhariTx.id },
                     data: { amount: newTxAmount, accountId: payableAccountId || udhariTx.accountId }
                   });
                 } else {
                   await tx.transaction.delete({ where: { id: udhariTx.id } });
                 }
              } else if (purchasePendingBalance > 0 && payableAccountId) {
                 const payAcc = await tx.account.findUnique({ where: { id: payableAccountId } });
                 if (payAcc && payAcc.type !== 'BANK' && payAcc.type !== 'CASH') {
                   await tx.transaction.create({
                     data: {
                       date: existing.purchaseDate || existing.createdAt,
                       transactionMode: 'CASH',
                       type: 'CREDIT',
                       amount: purchasePendingBalance,
                       accountId: payableAccountId,
                       category: 'VEHICLE_PURCHASE',
                       referenceId: vehicleId,
                       description: `Auto-Entry: Legacy Pending Udhari for ${make} ${model} (${registration || 'Unregistered'})`
                     }
                   });
                 }
              }
           } else if (payableAccountId !== existing.payableAccountId && payableAccountId) {
              const payAcc = await tx.account.findUnique({ where: { id: payableAccountId } });
              if (payAcc && payAcc.type !== 'BANK' && payAcc.type !== 'CASH') {
                const udhariTx = await tx.transaction.findFirst({
                  where: {
                    referenceId: vehicleId,
                    category: 'VEHICLE_PURCHASE',
                    type: 'CREDIT',
                    transactionMode: 'CASH',
                    account: {
                      type: { notIn: ['BANK', 'CASH'] }
                    }
                  }
                });
                if (udhariTx) {
                   await tx.transaction.update({
                     where: { id: udhariTx.id },
                     data: { accountId: payableAccountId }
                   });
                }
              }
           }
        }
      } else {
        // NON-LEGACY: Handle Date and Price adjustments perfectly!
        if (purchaseDate && purchaseDate.getTime() !== existing.purchaseDate.getTime()) {
          dataToUpdate.purchaseDate = purchaseDate;
          // Sync ONLY purchase transactions (never overwrite VEHICLE_SALE Payment 1/2 dates!)
          await tx.transaction.updateMany({
            where: { 
              referenceId: vehicleId,
              category: 'VEHICLE_PURCHASE'
            },
            data: { date: purchaseDate }
          });
        }

        if (purchasePrice !== undefined && purchasePrice !== Number(existing.purchasePrice)) {
          const delta = purchasePrice - Number(existing.purchasePrice);
          const newPending = Number(existing.purchasePendingBalance) + delta;
          
          if (newPending < 0) {
            throw new Error('New price is too low, it conflicts with already paid amounts.');
          }
          
          dataToUpdate.purchasePrice = purchasePrice;
          dataToUpdate.purchasePendingBalance = newPending;

          // Find the authentic Udhari transaction (must NEVER be a BANK or CASH account)
          const udhariTx = await tx.transaction.findFirst({
            where: {
              referenceId: vehicleId,
              category: 'VEHICLE_PURCHASE',
              type: 'CREDIT',
              transactionMode: 'CASH',
              account: {
                type: { notIn: ['BANK', 'CASH'] }
              }
            }
          });

          if (udhariTx) {
            const newTxAmount = Number(udhariTx.amount) + delta;
            if (newTxAmount > 0) {
              await tx.transaction.update({
                where: { id: udhariTx.id },
                data: { amount: newTxAmount }
              });
            } else {
              // If new pending is 0, delete the udhari transaction
              await tx.transaction.delete({ where: { id: udhariTx.id } });
            }
          } else if (delta > 0 && existing.payableAccountId) {
            // Only create an Udhari transaction if there is a valid non-Bank, non-Cash payable account
            const payAcc = await tx.account.findUnique({ where: { id: existing.payableAccountId } });
            if (payAcc && payAcc.type !== 'BANK' && payAcc.type !== 'CASH') {
              await tx.transaction.create({
                data: {
                  date: purchaseDate || existing.purchaseDate,
                  transactionMode: 'CASH',
                  type: 'CREDIT',
                  amount: delta,
                  accountId: existing.payableAccountId,
                  category: 'VEHICLE_PURCHASE',
                  referenceId: vehicleId,
                  description: `Auto-Entry: Pending Udhari for ${make} ${model} (${registration || 'Unregistered'})`
                }
              });
            }
          }
          // If there is no authentic seller account, pending balance is tracked directly on the vehicle record (dataToUpdate.purchasePendingBalance).
          // We NEVER attach pending udhari to bank or cash accounts!
        }
      }

      // Handle Partnership Edits
      const partnershipCount = Number(formData.get('partnershipCount') || 0);
      for (let i = 0; i < partnershipCount; i++) {
        const pId = formData.get(`partnerId_${i}`);
        if (!pId) continue;
        
        const pAccountId = formData.get(`partnerAccountId_${i}`);
        const pInvestment = Number((formData.get(`partnerInvestment_${i}`) || '0').replace(/,/g, ''));
        const pProfit = Number((formData.get(`partnerProfitShare_${i}`) || '0').replace(/,/g, ''));

        if (existing.isLegacy) {
          await tx.partnership.update({
            where: { id: pId },
            data: {
              partnerAccountId: pAccountId,
              investmentAmount: pInvestment,
              paidAmount: pInvestment,
              profitSharePercentage: pProfit
            }
          });
        } else {
          // Non-Legacy Partnership Edit
          const oldP = await tx.partnership.findUnique({ where: { id: pId }, include: { partnerAccount: true } });
          if (!oldP) continue;
          
          let updatedData = {
            partnerAccountId: pAccountId,
            profitSharePercentage: pProfit
          };
          
          if (pInvestment !== Number(oldP.investmentAmount)) {
            const diff = pInvestment - Number(oldP.investmentAmount);
            updatedData.investmentAmount = pInvestment;
            updatedData.paidAmount = Math.max(0, Number(oldP.paidAmount) + diff);
            updatedData.isInvestmentPaid = updatedData.paidAmount >= pInvestment;

            const pTx = await tx.transaction.findFirst({
              where: {
                referenceId: vehicleId,
                accountId: oldP.partnerAccountId,
                category: 'GENERAL',
                description: { contains: 'Partnership Capital Investment' }
              }
            });
            if (pTx) {
              await tx.transaction.update({
                where: { id: pTx.id },
                data: { 
                  amount: Math.max(0, Number(pTx.amount) + diff),
                  accountId: pAccountId
                }
              });
            }
            
            const firmTx = await tx.transaction.findFirst({
              where: {
                referenceId: vehicleId,
                category: 'GENERAL',
                AND: [
                  { description: { contains: 'Income: Received from' } },
                  ...(oldP.partnerAccount?.name ? [{ description: { contains: oldP.partnerAccount.name } }] : [])
                ]
              }
            });
            if (firmTx) {
              await tx.transaction.update({
                where: { id: firmTx.id },
                data: { amount: Math.max(0, Number(firmTx.amount) + diff) }
              });
            }
          } else if (pAccountId !== oldP.partnerAccountId) {
            const pTx = await tx.transaction.findFirst({
              where: {
                referenceId: vehicleId,
                accountId: oldP.partnerAccountId,
                category: 'GENERAL',
                description: { contains: 'Partnership Capital Investment' }
              }
            });
            if (pTx) {
              await tx.transaction.update({
                where: { id: pTx.id },
                data: { accountId: pAccountId }
              });
            }
          }
          
          await tx.partnership.update({
            where: { id: pId },
            data: updatedData
          });
        }
      }

      // Handle NEW Partnerships added during Edit
      const newPartnershipCount = Number(formData.get('newPartnershipCount') || 0);
      for (let j = 0; j < newPartnershipCount; j++) {
          const pAccountId = formData.get(`newPartnerAccountId_${j}`);
          const pInvestment = Number((formData.get(`newPartnerInvestment_${j}`) || '0').replace(/,/g, ''));
          const pProfit = Number((formData.get(`newPartnerProfitShare_${j}`) || '0').replace(/,/g, ''));

          if (!pAccountId || pInvestment <= 0) continue;
          
          await tx.partnership.create({
              data: {
                  vehicleId,
                  partnerAccountId: pAccountId,
                  investmentAmount: pInvestment,
                  profitSharePercentage: pProfit,
                  investmentMode: 'PENDING',
                  isInvestmentPaid: existing.isLegacy ? true : false,
                  paidAmount: existing.isLegacy ? pInvestment : 0
              }
          });
      }

      await tx.vehicle.update({
        where: { id: vehicleId },
        data: dataToUpdate
      });

      await syncVehicleState(tx, vehicleId);
      await markDraftAgreementsOutdated(tx, {
        vehicleId,
        agreementType: 'PURCHASE',
        reason: 'Vehicle purchase details edited',
      });
    });

    revalidatePath('/inventory');
    revalidatePath('/history');
    revalidatePath('/profit');
    revalidatePath('/accounts');
    revalidatePath('/dashboard');
    revalidatePath('/rojmel');
    return { success: true };
  } catch (err) {
    console.error('editVehicleAdvanced error:', err);
    if (err.code === 'P2002') return { success: false, error: 'Registration number already exists' };
    return { success: false, error: err.message || 'Failed to edit vehicle' };
  }
}


export async function deleteVehicleAction(input) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') return { success: false, error: 'Unauthorized' };

    const vehicleId = typeof input === 'string'
      ? input
      : (typeof input?.get === 'function' ? input.get('vehicleId') : input?.vehicleId);

    if (!vehicleId) return { success: false, error: 'Vehicle ID is required' };

    const r2KeysToDelete = new Set();

    await prisma.$transaction(async (tx) => {
      const vehicle = await tx.vehicle.findUnique({
        where: { id: vehicleId },
        include: {
          agreements: {
            select: { id: true, status: true, agreementType: true, unsignedPdfKey: true, signedPdfKey: true },
          },
        },
      });

      const finalizedAgreements = (vehicle?.agreements || []).filter((a) =>
        ['COMPLETED', 'OFFLINE_SIGNED'].includes(a.status)
      );
      if (finalizedAgreements.length > 0) {
        throw new Error(
          `Cannot delete vehicle: it has ${finalizedAgreements.length} finalized signed legal agreement PDF(s). Export/archive the Complete RTO Dossier first.`
        );
      }

      if (vehicle) {
        const vehicleDocs = Array.isArray(vehicle.uploadedDocs) ? vehicle.uploadedDocs : [];
        for (const doc of vehicleDocs) {
          if (isSafeDocumentKey(doc?.fileKey)) r2KeysToDelete.add(doc.fileKey);
        }
        for (const agr of vehicle.agreements || []) {
          if (isSafeDocumentKey(agr?.unsignedPdfKey)) r2KeysToDelete.add(agr.unsignedPdfKey);
          if (isSafeDocumentKey(agr?.signedPdfKey)) r2KeysToDelete.add(agr.signedPdfKey);
        }
      }

      // Find all linked expenses to delete their specific transactions
      const expenses = await tx.expense.findMany({
        where: { vehicleId }
      });
      const expenseIds = expenses.map(e => e.id);

      // Find all linked tokens to delete their specific transactions & collect R2 docs
      const tokens = await tx.vehicleToken.findMany({
        where: { vehicleId }
      });
      const tokenIds = tokens.map(t => t.id);
      for (const tok of tokens) {
        const tokDocs = Array.isArray(tok.uploadedDocs) ? tok.uploadedDocs : [];
        for (const doc of tokDocs) {
          if (isSafeDocumentKey(doc?.fileKey)) r2KeysToDelete.add(doc.fileKey);
        }
      }

      // Delete all linked transactions (purchase, sale, tokens, partnerships, AND expenses)
      const refIds = [vehicleId, ...expenseIds, ...tokenIds];
      await tx.transaction.deleteMany({
        where: { 
          referenceId: { in: refIds }
        }
      });

      // Clean up orphan share transactions that missed referenceId
      // Repeat buy-back guard: ONLY delete orphan registration matches if this is the sole Vehicle row with that reg
      if (vehicle) {
        const sameRegCount = vehicle.registration
          ? await tx.vehicle.count({
              where: { registration: { equals: vehicle.registration, mode: 'insensitive' } },
            })
          : 0;
        if (!vehicle.registration || sameRegCount === 1) {
          await tx.transaction.deleteMany({
            where: {
              referenceId: null,
              AND: [
                { OR: [{ description: { startsWith: 'Auto-Entry: Profit Share' } }, { description: { startsWith: 'Auto-Entry: Loss Share' } }] },
                { description: { contains: `for ${vehicle.make} ${vehicle.model}` } },
                ...(vehicle.registration ? [{ description: { contains: vehicle.registration } }] : [])
              ]
            }
          });
        }
      }

      // Delete all linked tokens
      await tx.vehicleToken.deleteMany({
        where: { vehicleId }
      });

      // Delete all linked expenses
      await tx.expense.deleteMany({
        where: { vehicleId }
      });

      // Delete all linked partnerships
      await tx.partnership.deleteMany({
        where: { vehicleId }
      });

      // Delete the vehicle itself (cascades VehicleAgreement records)
      await tx.vehicle.delete({
        where: { id: vehicleId }
      });
    });

    // Clean up associated Cloudflare R2 documents & agreement PDFs ONLY after DB commit succeeds
    if (r2KeysToDelete.size > 0) {
      const cleanupResults = await Promise.allSettled(
        Array.from(r2KeysToDelete).map((key) => deleteFileFromR2(key))
      );
      const failedCount = cleanupResults.filter((r) => r.status === 'rejected').length;
      if (failedCount > 0) {
        console.warn(`deleteVehicleAction: ${failedCount}/${r2KeysToDelete.size} R2 objects could not be removed.`);
      }
    }

    revalidatePath('/inventory');
    revalidatePath('/history');
    revalidatePath('/profit');
    revalidatePath('/rojmel');
    revalidatePath('/accounts');
    revalidatePath('/dashboard');
    revalidatePath('/expenses');
    return { success: true };
  } catch (err) {
    console.error('deleteVehicleAction error:', err);
    return { success: false, error: err.message || 'Failed to delete vehicle' };
  }
}

export async function markPartnershipFullySettled(formData) {
  try {
    await requireAdmin();
    const partnershipId = typeof formData === 'string' ? formData : formData.get('partnershipId');
    if (!partnershipId) throw new Error('Partnership ID required');

    await prisma.$transaction(async (tx) => {
      const partnership = await tx.partnership.findUnique({
        where: { id: partnershipId },
        include: { vehicle: true, partnerAccount: true }
      });
      if (!partnership) throw new Error('Partnership not found');

      const existingPayouts = await tx.transaction.findMany({
        where: {
          referenceId: partnership.vehicleId,
          category: 'GENERAL',
          type: 'DEBIT',
          OR: [
            { description: { contains: 'Paid Settlement' } },
            { description: { contains: 'Paid Full Settlement' } },
            { description: { contains: 'Settlement' } }
          ]
        },
        orderBy: { date: 'asc' }
      });

      const partnerPayouts = existingPayouts.filter(t => 
        partnership.partnerAccount?.name ? t.description.includes(partnership.partnerAccount.name) : true
      );

      if (partnerPayouts.length > 0) {
        const lastTx = partnerPayouts[partnerPayouts.length - 1];
        if (!lastTx.description.includes('Paid Full Settlement')) {
          await tx.transaction.update({
            where: { id: lastTx.id },
            data: {
              description: lastTx.description.replace('Paid Settlement', 'Paid Full Settlement')
            }
          });
        }
      } else {
        await tx.transaction.create({
          data: {
            date: new Date(),
            transactionMode: 'CASH',
            type: 'DEBIT',
            amount: 0,
            accountId: partnership.partnerAccountId,
            category: 'GENERAL',
            referenceId: partnership.vehicleId,
            description: `Auto-Entry: Paid Full Settlement to ${partnership.partnerAccount.name} for ${partnership.vehicle.make} ${partnership.vehicle.model}`
          }
        });
      }

      await syncVehicleState(tx, partnership.vehicleId);
    });

    revalidatePath('/inventory');
    revalidatePath('/profit');
    revalidatePath('/rojmel');
    revalidatePath('/accounts');
    return { success: true };
  } catch (error) {
    console.error('Failed to mark partnership settled:', error);
    return { success: false, error: error.message || 'Failed to mark settled' };
  }
}

function normalizeRegKey(value) {
  return normalizeRegistration(value);
}

/**
 * Fetches historical SOLD records matching a normalized registration number
 * so repeat buy-backs surface a "Welcome Back" deal history card.
 */
export async function getVehicleRegistrationHistory(registration) {
  try {
    await requireAdmin();
    const rawTrimmed = String(registration || '').trim().toUpperCase();
    const normalizedTarget = normalizeRegKey(rawTrimmed);
    if (normalizedTarget.length < 4) {
      return { success: true, history: [] };
    }

    const candidates = await prisma.vehicle.findMany({
      where: {
        status: 'SOLD',
        registration: { not: null },
      },
      orderBy: [{ saleDate: 'desc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        make: true,
        model: true,
        year: true,
        registration: true,
        status: true,
        purchasePrice: true,
        purchaseDate: true,
        salePrice: true,
        saleDate: true,
        customerName: true,
        sellerName: true,
      },
    });

    const matches = candidates
      .filter((r) => normalizeRegKey(r.registration) === normalizedTarget)
      .slice(0, 8)
      .map((r) => ({
        ...r,
        purchasePrice: Number(r.purchasePrice || 0),
        salePrice: r.salePrice ? Number(r.salePrice) : null,
        purchaseDate: r.purchaseDate ? r.purchaseDate.toISOString() : null,
        saleDate: r.saleDate ? r.saleDate.toISOString() : null,
      }));

    return { success: true, history: matches };
  } catch (error) {
    console.error('getVehicleRegistrationHistory error:', error);
    return { success: false, history: [] };
  }
}

/**
 * Live separator-insensitive check for whether a registration number is
 * already IN_STOCK (`GJ-05-TE-0001` === `GJ05TE0001`).
 */
export async function checkDuplicateInStockRegistration(registration) {
  try {
    await requireAdmin();
    const normalizedTarget = normalizeRegistration(registration);
    if (normalizedTarget.length < 4) {
      return { success: true, exists: false, match: null };
    }
    const inStock = await prisma.vehicle.findMany({
      where: {
        status: 'IN_STOCK',
        registration: { not: null },
      },
      select: {
        id: true,
        make: true,
        model: true,
        year: true,
        registration: true,
      },
    });
    const hit = inStock.find((v) => normalizeRegistration(v.registration) === normalizedTarget) || null;
    return { success: true, exists: Boolean(hit), match: hit };
  } catch (error) {
    console.error('checkDuplicateInStockRegistration error:', error);
    return { success: false, exists: false, match: null };
  }
}

/**
 * Looks up past Vehicle cycles matching a registration number (separator-insensitive,
 * used for Repeat-Car Auto-Fill).
 */
export async function lookupRepeatRegistration(registration) {
  try {
    await requireAdmin();
    const normalizedTarget = normalizeRegistration(registration);
    if (normalizedTarget.length < 4) {
      return { success: true, matches: [] };
    }

    const candidates = await prisma.vehicle.findMany({
      where: {
        registration: { not: null },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        make: true,
        model: true,
        year: true,
        registration: true,
        status: true,
        purchasePrice: true,
        purchaseDate: true,
        salePrice: true,
        saleDate: true,
        sellerName: true,
        customerName: true,
      },
    });
    const rows = candidates
      .filter((r) => normalizeRegistration(r.registration) === normalizedTarget)
      .slice(0, 5);

    return {
      success: true,
      matches: rows.map((r) => ({
        ...r,
        purchasePrice: Number(r.purchasePrice || 0),
        salePrice: r.salePrice ? Number(r.salePrice) : null,
        purchaseDate: r.purchaseDate ? r.purchaseDate.toISOString() : null,
        saleDate: r.saleDate ? r.saleDate.toISOString() : null,
      })),
    };
  } catch (error) {
    console.error('lookupRepeatRegistration error:', error);
    return { success: false, matches: [] };
  }
}

/**
 * Fetches full read-only ownership cycle records sharing the same registration number.
 */
export async function getVehicleCyclesByRegistration(registration, excludeVehicleId = null) {
  try {
    await requireAdmin();
    const normalizedTarget = normalizeRegistration(registration);
    if (!normalizedTarget) return { success: true, cycles: [] };

    const candidates = await prisma.vehicle.findMany({
      where: {
        registration: { not: null },
        ...(excludeVehicleId ? { id: { not: excludeVehicleId } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        expenses: true,
        partnerships: { include: { partnerAccount: true } },
        receivableAccount: true,
        payableAccount: true,
        tokens: true,
        agreements: { orderBy: { createdAt: 'desc' } },
      },
    });
    const rows = candidates.filter((v) => normalizeRegistration(v.registration) === normalizedTarget);

    return {
      success: true,
      cycles: rows.map((v) => {
        const legacyExp = Number(v.legacyExpenses || 0);
        const totalExpenses = (v.expenses || [])
          .filter((e) => e.expenseType !== 'INCOME' && e.status === 'APPROVED')
          .reduce((s, e) => math.add(s, e.amount || 0), 0) + legacyExp;
        const purchasePrice = Number(v.purchasePrice || 0);
        return {
          ...v,
          legacyExpenses: legacyExp,
          purchasePrice,
          purchasePendingBalance: Number(v.purchasePendingBalance || 0),
          salePrice: v.salePrice ? Number(v.salePrice) : null,
          salePendingBalance: Number(v.salePendingBalance || 0),
          profit: v.profit ? Number(v.profit) : null,
          totalExpenses,
          totalCost: purchasePrice + totalExpenses,
          purchaseDate: v.purchaseDate ? v.purchaseDate.toISOString() : null,
          saleDate: v.saleDate ? v.saleDate.toISOString() : null,
          createdAt: v.createdAt ? v.createdAt.toISOString() : null,
          updatedAt: v.updatedAt ? v.updatedAt.toISOString() : null,
          expenses: v.expenses.map((e) => ({
            ...e,
            amount: Number(e.amount || 0),
            date: e.date ? e.date.toISOString() : null,
            createdAt: e.createdAt ? e.createdAt.toISOString() : null,
            updatedAt: e.updatedAt ? e.updatedAt.toISOString() : null,
          })),
          partnerships: v.partnerships.map((p) => ({
            ...p,
            investmentAmount: Number(p.investmentAmount || 0),
            profitSharePercentage: Number(p.profitSharePercentage || 0),
            paidAmount: Number(p.paidAmount || 0),
            partnerAccount: p.partnerAccount
              ? {
                  ...p.partnerAccount,
                  openingBalance: Number(p.partnerAccount.openingBalance || 0),
                  profitShare: Number(p.partnerAccount.profitShare || 0),
                }
              : null,
          })),
          receivableAccount: v.receivableAccount
            ? {
                ...v.receivableAccount,
                openingBalance: Number(v.receivableAccount.openingBalance || 0),
                profitShare: Number(v.receivableAccount.profitShare || 0),
              }
            : null,
          payableAccount: v.payableAccount
            ? {
                ...v.payableAccount,
                openingBalance: Number(v.payableAccount.openingBalance || 0),
                profitShare: Number(v.payableAccount.profitShare || 0),
              }
            : null,
          tokens: (v.tokens || []).map((t) => ({
            ...t,
            amount: Number(t.amount || 0),
            agreedSalePrice: t.agreedSalePrice ? Number(t.agreedSalePrice) : null,
            date: t.date ? t.date.toISOString() : null,
            createdAt: t.createdAt ? t.createdAt.toISOString() : null,
            updatedAt: t.updatedAt ? t.updatedAt.toISOString() : null,
          })),
          agreements: (v.agreements || []).map((a) => ({
            ...a,
            dealAmount: Number(a.dealAmount || 0),
            signedAt: a.signedAt ? a.signedAt.toISOString() : null,
            createdAt: a.createdAt ? a.createdAt.toISOString() : null,
            updatedAt: a.updatedAt ? a.updatedAt.toISOString() : null,
          })),
        };
      }),
    };
  } catch (error) {
    console.error('getVehicleCyclesByRegistration error:', error);
    return { success: false, cycles: [] };
  }
}
