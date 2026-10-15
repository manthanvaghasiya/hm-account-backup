/**
 * Domain service for vehicle financial calculations and transaction classification.
 * Provides resilient, backward-compatible transaction classification and profit math.
 */

/**
 * Classifies a transaction attached to a vehicle and determines its financial impact.
 * @param {Object} t - Transaction record
 * @returns {{
 *   purchasePriceDelta: number,
 *   purchasePendingDelta: number,
 *   salePriceDelta: number,
 *   salePendingDelta: number
 * }}
 */
export function classifyVehicleTransaction(t) {
  const result = {
    purchasePriceDelta: 0,
    purchasePendingDelta: 0,
    salePriceDelta: 0,
    salePendingDelta: 0
  };

  if (!t) return result;

  const amt = Number(t.amount || 0);
  if (amt === 0) return result;

  const desc = (t.description || '').toLowerCase();
  const mode = t.transactionMode;
  const type = t.type;
  const category = t.category;

  if (category === 'VEHICLE_PURCHASE') {
    // A BANK or CASH account must NEVER be treated as a Pending Udhari payable ledger
    const isBankOrCash = t.account && (t.account.type === 'BANK' || t.account.type === 'CASH');
    const isPaid = desc.includes('paid pending udhari') || desc.includes('paid udhari') || desc.includes('from partner capital');

    if (!isBankOrCash && !isPaid && ((mode === 'PENDING' && type === 'CREDIT') || (type === 'CREDIT' && (desc.includes('pending udhari') || desc.includes('legacy pending udhari'))))) {
      result.purchasePriceDelta = amt;
      result.purchasePendingDelta = amt;
    } else if (desc.includes('received payment for udhari')) {
      // Vendor contra ledger leg: balances vendor account without adding to car purchase price or pending balance
      result.purchasePriceDelta = 0;
      result.purchasePendingDelta = 0;
    } else if (isPaid) {
      result.purchasePendingDelta = -amt;
    } else if (type === 'DEBIT') {
      result.purchasePriceDelta = amt;
    }
  } else if (category === 'VEHICLE_SALE') {
    const isBankOrCash = t.account ? (t.account.type === 'BANK' || t.account.type === 'CASH') : (mode === 'BANK' || mode === 'CASH');
    const isSettlement = 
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

    const isPendingLoan = 
      type === 'CREDIT' && (
        desc.includes('pending loan disbursement') || 
        desc.includes('loan disbursement from sale') ||
        desc.includes('loan disbursement from car sale')
      );

    if (isPendingLoan) {
      // Loan agent receivable leg: firm is owed loan disbursement from the agent
      result.salePriceDelta = amt;
      result.salePendingDelta = amt;
    } else if (mode === 'PENDING') {
      if (type === 'DEBIT') {
        result.salePriceDelta = amt;
        result.salePendingDelta = amt;
      } else if (type === 'CREDIT') {
        result.salePriceDelta = -amt;
        result.salePendingDelta = -amt;
      }
    } else if (type === 'CREDIT' && isSettlement) {
      const isPaymentReceivedLeg = 
        isBankOrCash || 
        desc.includes('payment received via loan agent') ||
        desc.includes('payment received via financier') ||
        desc.includes('received via loan agent') ||
        desc.includes('received via financier');

      if (isPaymentReceivedLeg) {
        // Bank, Cash, Loan Agent, or Financier leg: money received against the pending balance
        result.salePriceDelta = 0;
        result.salePendingDelta = -amt;
      } else {
        // Customer contra ledger leg: balances the initial debit
        result.salePriceDelta = 0;
        result.salePendingDelta = 0;
      }
    } else if (type === 'DEBIT' && isSettlement) {
      // Loan Agent contra ledger leg when loan agent pays us: balances the initial pending loan credit
      result.salePriceDelta = 0;
      result.salePendingDelta = 0;
    } else if (type === 'CREDIT') {
      // Handles both "Advance Received" and generic sale credits
      result.salePriceDelta = amt;
    } else if (type === 'DEBIT' && desc.includes('transferred')) {
      // Transfer of existing receivable between ledgers; does NOT add to car sale price or pending balance
      result.salePriceDelta = 0;
      result.salePendingDelta = 0;
    } else if (type === 'DEBIT' && desc.includes('pending receivable')) {
      result.salePriceDelta = amt;
      result.salePendingDelta = amt;
    } else if (type === 'DEBIT' && desc.includes('refund')) {
      result.salePriceDelta = -amt;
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
    const impacts = classifyVehicleTransaction(t);
    purchasePrice += impacts.purchasePriceDelta;
    purchasePendingBalance += impacts.purchasePendingDelta;
    salePrice += impacts.salePriceDelta;
    salePendingBalance += impacts.salePendingDelta;
  }

  // Count APPLIED tokens towards the vehicle's total sale price
  const appliedTokensTotal = (vehicle.tokens || [])
    .filter(t => t.status === 'APPLIED')
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);

  if (salePrice > 0 || vehicle.status === 'SOLD') {
    salePrice += appliedTokensTotal;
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
  const firmPaidForVehicle = txs
    .filter(t => {
      if (t.category !== 'VEHICLE_PURCHASE' || t.type !== 'DEBIT') return false;
      const desc = (t.description || '').toLowerCase();
      if (desc.includes('refund')) return false;
      if (desc.includes('partner capital') || desc.includes("partner's capital")) return false;
      return true;
    })
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);

  const partnerInvestmentTotal = (vehicle.partnerships || [])
    .reduce((sum, p) => sum + Number(p.investmentAmount || 0), 0);

  let effectivePurchasePrice;
  let finalPurchasePending;

  if (vehicle.isLegacy) {
    effectivePurchasePrice = Number(vehicle.purchasePrice || 0);
    finalPurchasePending = Math.max(0, Number(vehicle.purchasePendingBalance || 0));
  } else if (hasUdhariTx) {
    effectivePurchasePrice = purchasePrice > 0 ? purchasePrice : Number(vehicle.purchasePrice || 0);
    finalPurchasePending = Math.max(0, purchasePendingBalance);
  } else if (partnerInvestmentTotal > 0) {
    // For partnered vehicles: total purchase price is firm's own payments + partner investments
    const totalLegitFunding = firmPaidForVehicle + partnerInvestmentTotal;
    effectivePurchasePrice = totalLegitFunding;
    finalPurchasePending = Math.max(0, Number(vehicle.purchasePendingBalance || 0));
  } else {
    // When no vendor account/udhari transaction exists, transactions reflect payments made so far.
    effectivePurchasePrice = Math.max(Number(vehicle.purchasePrice || 0), firmPaidForVehicle);
    finalPurchasePending = Math.max(0, effectivePurchasePrice - firmPaidForVehicle);
  }

  const totalExpenses = (vehicle.expenses || []).reduce((sum, exp) => sum + Number(exp.amount || 0), 0);
  const legacyExp = Number(vehicle.legacyExpenses || 0);
  const totalCost = effectivePurchasePrice + totalExpenses + legacyExp;

  let profit = null;
  const finalSalePrice = salePrice > 0 ? salePrice : Number(vehicle.salePrice || 0);
  if (vehicle.status === 'SOLD' && finalSalePrice > 0) {
    profit = finalSalePrice - totalCost;
  } else if (vehicle.status === 'SOLD') {
    profit = 0 - totalCost;
  }

  // Compute partner profit shares
  const partnerShares = [];
  if (profit !== null && vehicle.partnerships && vehicle.partnerships.length > 0) {
    for (const partnership of vehicle.partnerships) {
      const pct = Number(partnership.profitSharePercentage || 0);
      const profitShare = Math.round((profit * (pct / 100)) * 100) / 100;
      partnerShares.push({
        partnershipId: partnership.id,
        partnerAccountId: partnership.partnerAccountId,
        profitSharePercentage: pct,
        profitShare
      });
    }
  }

  // Defense boundaries
  const boundedSalePending = Math.max(0, salePendingBalance);

  return {
    purchasePrice: effectivePurchasePrice,
    purchasePendingBalance: finalPurchasePending,
    salePrice: finalSalePrice > 0 ? finalSalePrice : (vehicle.status === 'SOLD' ? 0 : null),
    salePendingBalance: boundedSalePending,
    effectivePurchasePrice,
    totalExpenses,
    totalCost,
    profit,
    partnerShares
  };
}
