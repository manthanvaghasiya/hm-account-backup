import { toDecimal, math, allocateShares } from './math.js';

/**
 * Domain service for vehicle financial calculations and transaction classification.
 * Provides resilient, deterministic, backward-compatible transaction classification and profit math.
 */

// Regex for settlement of pending sales / receivables
const SETTLEMENT_REGEX = /(received\s*pending|payment\s*settled?|customer\s*payment\s*settled?|agent\s*car\s*payment\s*settled?|settlement|installment|kist|baki\s*jama|loan\s*disbursement\s*(received|settled)|cleared\s*account)/i;

// Regex for payment of vendor udhari
const UDHARI_PAYMENT_REGEX = /(paid\s*pending\s*udhari|paid\s*udhari|vendor\s*payment|seller\s*payment|cleared\s*udhari|settled\s*udhari|paid\s*to\s*seller|from\s*partner\s*capital)/i;

// Regex for loan disbursement pending creation
const LOAN_PENDING_REGEX = /(pending\s*loan\s*disbursement|loan\s*disbursement\s*from\s*(car\s*)?sale)/i;

const REFUND_REGEX = /refund/i;
const TRANSFER_REGEX = /transfer/i;

/**
 * Classifies a transaction attached to a vehicle and determines its financial impact.
 * Resilient against custom descriptions and typos, with backward-compatibility for historical ledger records.
 * 
 * @param {Object} t - Transaction record
 * @param {Object} [vehicleContext] - Optional vehicle object to provide contextual state
 * @returns {{
 *   purchasePriceDelta: number,
 *   purchasePendingDelta: number,
 *   salePriceDelta: number,
 *   salePendingDelta: number
 * }}
 */
export function classifyVehicleTransaction(t, vehicleContext = null) {
  const result = {
    purchasePriceDelta: 0,
    purchasePendingDelta: 0,
    salePriceDelta: 0,
    salePendingDelta: 0
  };

  if (!t) return result;

  const amt = toDecimal(t.amount || 0).toNumber();
  if (amt === 0) return result;

  const desc = (t.description || '').toLowerCase();
  const mode = t.transactionMode;
  const type = t.type;
  const category = t.category;
  const accountType = t.account?.type;
  const isBankOrCash = accountType ? (accountType === 'BANK' || accountType === 'CASH') : (mode === 'BANK' || mode === 'CASH');

  // ==========================================
  // 1. VEHICLE PURCHASE TRANSACTIONS
  // ==========================================
  if (category === 'VEHICLE_PURCHASE') {
    const isVendorLedger = vehicleContext?.payableAccountId && t.accountId === vehicleContext.payableAccountId;
    const isPaid = UDHARI_PAYMENT_REGEX.test(desc) || (isBankOrCash && /(paid|cleared|settled?)\s*(pending)?/i.test(desc) && !desc.includes('pending udhari'));

    // Case A: Vendor Contra Ledger Leg (e.g. balancing vendor's account when paid)
    if (desc.includes('received payment for udhari') || (isVendorLedger && type === 'DEBIT')) {
      result.purchasePriceDelta = 0;
      result.purchasePendingDelta = 0;
      return result;
    }

    // Case B: Vendor Udhari Booking (Credit on vendor account creates purchase price + pending udhari liability)
    const isUdhariBooking = (!isBankOrCash && !isPaid && (
      mode === 'PENDING' ||
      desc.includes('pending udhari') ||
      desc.includes('legacy pending udhari') ||
      type === 'CREDIT'
    ));

    if (type === 'CREDIT' && isUdhariBooking) {
      result.purchasePriceDelta = amt;
      result.purchasePendingDelta = amt;
      return result;
    }

    // Case C: Firm pays money towards pending udhari from Cash or Bank
    if (isBankOrCash && isPaid) {
      result.purchasePendingDelta = -amt;
      return result;
    }

    // Case D: Direct purchase payment made by firm
    if (type === 'DEBIT') {
      result.purchasePriceDelta = amt;
      return result;
    }
  }

  // ==========================================
  // 2. VEHICLE SALE TRANSACTIONS
  // ==========================================
  else if (category === 'VEHICLE_SALE') {
    const isReceivableLedger = vehicleContext?.receivableAccountId && t.accountId === vehicleContext.receivableAccountId;
    const isCustomerAccount = accountType === 'UGHRANI' || (t.account?.name || '').includes('(Customer)');
    const isLoanAgentAccount = accountType === 'FINANCIER' || accountType === 'DSA_AGENT';

    // Case 0: Explicit Sale Return / Cancelled Sale Reversal (receivable/loan cancellation leg)
    if (desc.includes('sale return reversal')) {
      if (type === 'CREDIT' && (isReceivableLedger || isCustomerAccount)) {
        result.salePriceDelta = -amt;
        result.salePendingDelta = -amt;
      } else if (type === 'DEBIT' && (isLoanAgentAccount || isReceivableLedger)) {
        result.salePriceDelta = -amt;
        result.salePendingDelta = -amt;
      }
      return result;
    }

    const matchesSettlementText = SETTLEMENT_REGEX.test(desc) || 
      desc.includes('received pending payment') || 
      desc.includes('received pending') || 
      desc.includes('payment received for pending') || 
      desc.includes('payment received from') ||
      desc.includes('payment settled') || 
      desc.includes('car payment settled') || 
      desc.includes('customer payment settled') || 
      desc.includes('agent car payment settled') || 
      desc.includes('payment received for pending sale') ||
      desc.includes('transferred to loan agent') ||
      desc.includes('payment received via loan agent') ||
      desc.includes('loan disbursement received') ||
      desc.includes('loan disbursement settled');

    const isPendingLoan = type === 'CREDIT' && (
      LOAN_PENDING_REGEX.test(desc) || 
      desc.includes('pending loan disbursement') || 
      desc.includes('loan disbursement from sale') ||
      desc.includes('loan disbursement from car sale')
    );

    // Case A: Loan Agent Receivable Leg
    if (isPendingLoan) {
      result.salePriceDelta = amt;
      result.salePendingDelta = amt;
      return result;
    }

    // Case B: Explicit Pending Mode (e.g. initial credit sale)
    if (mode === 'PENDING') {
      if (type === 'DEBIT') {
        result.salePriceDelta = amt;
        result.salePendingDelta = amt;
      } else if (type === 'CREDIT') {
        result.salePriceDelta = -amt;
        result.salePendingDelta = -amt;
      }
      return result;
    }

    // Case C1: Customer Contra Ledger Leg (Customer ledger credited when paying cash/bank or transferring to loan agent)
    if (type === 'CREDIT' && (isReceivableLedger || isCustomerAccount) && matchesSettlementText) {
      result.salePriceDelta = 0;
      result.salePendingDelta = 0;
      return result;
    }

    // Case C2: Loan Agent Contra Leg
    if (type === 'DEBIT' && (isLoanAgentAccount || isReceivableLedger) && matchesSettlementText) {
      result.salePriceDelta = 0;
      result.salePendingDelta = 0;
      return result;
    }

    // Case D1: Money Received against Pending Balance into Firm Cash or Bank
    if (type === 'CREDIT' && isBankOrCash && matchesSettlementText) {
      result.salePriceDelta = 0;
      result.salePendingDelta = -amt;
      return result;
    }

    // Case D2: Payment Received via Loan Agent (settles vehicle pending)
    if (type === 'CREDIT' && isLoanAgentAccount && (desc.includes('payment received via loan agent') || desc.includes('loan disbursement received') || desc.includes('loan disbursement settled'))) {
      result.salePriceDelta = 0;
      result.salePendingDelta = -amt;
      return result;
    }

    // Case E: Upfront Sale Credit (Cash, Bank, or Down payment received upon sale)
    if (type === 'CREDIT') {
      result.salePriceDelta = amt;
      return result;
    }

    // Case F: Special Debit adjustments
    if (type === 'DEBIT') {
      if (TRANSFER_REGEX.test(desc)) {
        result.salePriceDelta = 0;
        result.salePendingDelta = 0;
      } else if (desc.includes('pending receivable') || (isReceivableLedger && !matchesSettlementText)) {
        result.salePriceDelta = amt;
        result.salePendingDelta = amt;
      } else if (REFUND_REGEX.test(desc)) {
        result.salePriceDelta = -amt;
      }
      return result;
    }
  }

  return result;
}

/**
 * Computes all vehicle balances, cost totals, and partner profit allocations.
 * Pure calculation function with zero side effects.
 * 
 * @param {Object} vehicle - Vehicle with expenses, partnerships, and tokens
 * @param {Array} txs - Associated transactions
 * @returns {Object} Calculated financials
 */
export function calculateVehicleFinancials(vehicle, txs = []) {
  let purchasePrice = 0;
  let purchasePendingBalance = 0;
  let salePrice = 0;
  let salePendingBalance = 0;

  for (const t of txs) {
    const impacts = classifyVehicleTransaction(t, vehicle);
    purchasePrice = math.add(purchasePrice, impacts.purchasePriceDelta);
    purchasePendingBalance = math.add(purchasePendingBalance, impacts.purchasePendingDelta);
    salePrice = math.add(salePrice, impacts.salePriceDelta);
    salePendingBalance = math.add(salePendingBalance, impacts.salePendingDelta);
  }

  // Count APPLIED tokens towards the vehicle's total sale price
  const appliedTokensTotal = (vehicle.tokens || [])
    .filter(t => t.status === 'APPLIED')
    .reduce((sum, t) => math.add(sum, t.amount || 0), 0);

  if (salePrice > 0 || vehicle.status === 'SOLD') {
    salePrice = math.add(salePrice, appliedTokensTotal);
  }

  // Check if an authentic udhari transaction exists in transactions (on non-bank/cash account)
  const hasUdhariTx = txs.some(t => {
    const isBankOrCash = t.account && (t.account.type === 'BANK' || t.account.type === 'CASH');
    const desc = (t.description || '').toLowerCase();
    const isPaid = desc.includes('paid');
    return !isBankOrCash && !isPaid && (
      t.category === 'VEHICLE_PURCHASE' && 
      t.type === 'CREDIT' && 
      (t.transactionMode === 'PENDING' || desc.includes('pending udhari'))
    );
  });

  // Calculate actual payments made by the firm from its OWN funds for this vehicle
  // Exclude payments funded from partner capital (these are pass-throughs of partner equity, not firm expenses)
  const partnerNamesLower = (vehicle.partnerships || [])
    .map((p) => String(p.partnerAccount?.name || '').trim().toLowerCase())
    .filter(Boolean);
  const firmPaidForVehicle = txs
    .filter(t => {
      if (t.category !== 'VEHICLE_PURCHASE' || t.type !== 'DEBIT') return false;
      const desc = (t.description || '').toLowerCase();
      if (desc.includes('refund')) return false;
      if (desc.includes('partner capital') || desc.includes("partner's capital")) return false;
      if (partnerNamesLower.some((pn) => desc.includes(`- ${pn} payment`))) return false;
      return true;
    })
    .reduce((sum, t) => math.add(sum, t.amount || 0), 0);

  const partnerInvestmentTotal = (vehicle.partnerships || [])
    .reduce((sum, p) => math.add(sum, p.investmentAmount || 0), 0);

  let effectivePurchasePrice;
  let finalPurchasePending;

  if (vehicle.isLegacy) {
    effectivePurchasePrice = toDecimal(vehicle.purchasePrice || 0).toNumber();
    finalPurchasePending = Math.max(0, toDecimal(vehicle.purchasePendingBalance || 0).toNumber());
  } else if (hasUdhariTx) {
    effectivePurchasePrice = purchasePrice > 0 ? purchasePrice : toDecimal(vehicle.purchasePrice || 0).toNumber();
    finalPurchasePending = Math.max(0, purchasePendingBalance);
  } else if (partnerInvestmentTotal > 0) {
    // For partnered vehicles: total purchase price is firm's own payments + partner investments
    const totalLegitFunding = math.add(firmPaidForVehicle, partnerInvestmentTotal);
    effectivePurchasePrice = totalLegitFunding;
    finalPurchasePending = Math.max(0, toDecimal(vehicle.purchasePendingBalance || 0).toNumber());
  } else {
    // When no vendor account/udhari transaction exists, transactions reflect payments made so far.
    effectivePurchasePrice = Math.max(toDecimal(vehicle.purchasePrice || 0).toNumber(), firmPaidForVehicle);
    finalPurchasePending = Math.max(0, math.sub(effectivePurchasePrice, firmPaidForVehicle));
  }

  const totalExpenses = (vehicle.expenses || [])
    .filter((exp) => exp.expenseType !== 'INCOME' && (!exp.status || exp.status === 'APPROVED'))
    .reduce((sum, exp) => math.add(sum, exp.amount || 0), 0);
  const legacyExp = toDecimal(vehicle.legacyExpenses || 0).toNumber();
  const totalCost = math.add(effectivePurchasePrice, math.add(totalExpenses, legacyExp));

  let profit = null;
  const finalSalePrice = salePrice > 0 ? salePrice : toDecimal(vehicle.salePrice || 0).toNumber();
  if (vehicle.status === 'SOLD' && finalSalePrice > 0) {
    profit = math.sub(finalSalePrice, totalCost);
  } else if (vehicle.status === 'SOLD') {
    profit = math.sub(0, totalCost);
  }

  // Compute partner profit shares with exact remainder allocation (Rs. 0.00 drift when sum === 100%)
  const partnerShares = [];
  if (profit !== null && vehicle.partnerships && vehicle.partnerships.length > 0) {
    const allocated = allocateShares(
      profit,
      vehicle.partnerships.map((p) => ({ percentage: p.profitSharePercentage || 0 }))
    );
    vehicle.partnerships.forEach((partnership, idx) => {
      partnerShares.push({
        partnershipId: partnership.id,
        partnerAccountId: partnership.partnerAccountId,
        profitSharePercentage: toDecimal(partnership.profitSharePercentage || 0).toNumber(),
        profitShare: allocated[idx],
      });
    });
  }

  // Defense boundaries
  const boundedSalePending = Math.max(0, salePendingBalance);

  const grossProfit = (vehicle.status === 'SOLD' && finalSalePrice > 0) ? math.sub(finalSalePrice, effectivePurchasePrice) : null;

  return {
    purchasePrice: effectivePurchasePrice,
    purchasePendingBalance: finalPurchasePending,
    salePrice: finalSalePrice > 0 ? finalSalePrice : (vehicle.status === 'SOLD' ? 0 : null),
    salePendingBalance: boundedSalePending,
    effectivePurchasePrice,
    totalExpenses,
    totalCost,
    profit,
    grossProfit,
    partnerShares
  };
}
