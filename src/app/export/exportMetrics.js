import { math } from '../../lib/math.js';

/**
 * Pure financial metrics and spreadsheet sanitization utilities for Export Inspector.
 * Eliminates contra/non-cash overcounting, out-of-period sold vehicle inflation, and CSV formula injection.
 */

export function sanitizeSpreadsheetCell(value) {
  if (typeof value !== 'string') return value;
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

export function computeFilteredTxMetrics(transactions) {
  let inflow = 0;
  let outflow = 0;
  for (const t of transactions || []) {
    const accType = t.account?.type;
    if (accType && accType !== 'CASH' && accType !== 'BANK') continue;
    if (t.transactionMode === 'PENDING') continue;

    const amt = math.round(t.amount || 0);
    if (t.type === 'CREDIT') inflow = math.add(inflow, amt);
    else if (t.type === 'DEBIT') outflow = math.add(outflow, amt);
  }
  return {
    inflow,
    outflow,
    net: math.sub(inflow, outflow),
    count: (transactions || []).length
  };
}

export function computeExportMetrics(data) {
  if (!data) {
    return {
      totalTx: 0,
      totalCredit: 0,
      totalDebit: 0,
      netFlow: 0,
      cashCredit: 0,
      cashDebit: 0,
      bankCredit: 0,
      bankDebit: 0,
      totalVehicles: 0,
      soldVehiclesCount: 0,
      totalTradingProfit: 0,
      totalGrossTradingProfit: 0,
      totalExpenses: 0,
      expensesSum: 0
    };
  }

  const txs = data.transactions || [];
  let totalCredit = 0;
  let totalDebit = 0;
  let cashCredit = 0;
  let cashDebit = 0;
  let bankCredit = 0;
  let bankDebit = 0;

  for (const t of txs) {
    const accType = t.account?.type;
    // Only count real Cash/Bank accounts (exclude UGHRANI, PARTNER, VENDOR, FINANCIER contra legs)
    if (accType && accType !== 'CASH' && accType !== 'BANK') continue;
    if (t.transactionMode === 'PENDING') continue;

    const amt = math.round(t.amount || 0);
    if (t.type === 'CREDIT') {
      totalCredit = math.add(totalCredit, amt);
      if (t.transactionMode === 'CASH' || accType === 'CASH') cashCredit = math.add(cashCredit, amt);
      else bankCredit = math.add(bankCredit, amt);
    } else if (t.type === 'DEBIT') {
      totalDebit = math.add(totalDebit, amt);
      if (t.transactionMode === 'CASH' || accType === 'CASH') cashDebit = math.add(cashDebit, amt);
      else bankDebit = math.add(bankDebit, amt);
    }
  }

  const vehicles = data.vehicles || [];
  const gte = data.dateRange?.gte ? new Date(data.dateRange.gte) : null;
  const lte = data.dateRange?.lte ? new Date(data.dateRange.lte) : null;

  // Only count vehicles actually SOLD within the requested date range
  const soldInPeriod = vehicles.filter(v => {
    if (v.status !== 'SOLD') return false;
    if (!gte || !lte || !v.saleDate) return true;
    const sDate = new Date(v.saleDate);
    return sDate >= gte && sDate <= lte;
  });

  const totalTradingProfit = soldInPeriod.reduce(
    (sum, v) => math.add(sum, v.firmNetProfit ?? v.profit ?? 0),
    0
  );
  const totalGrossTradingProfit = soldInPeriod.reduce((sum, v) => {
    if (v.salePrice == null || v.purchasePrice == null) return sum;
    return math.add(sum, math.sub(v.salePrice, v.purchasePrice));
  }, 0);

  const approvedExpenses = (data.expenses || []).filter(e => !e.status || e.status === 'APPROVED');
  const expensesSum = math.sum(approvedExpenses.map(e => e.amount || 0));

  return {
    totalTx: txs.length,
    totalCredit,
    totalDebit,
    netFlow: math.sub(totalCredit, totalDebit),
    cashCredit,
    cashDebit,
    bankCredit,
    bankDebit,
    totalVehicles: vehicles.length,
    soldVehiclesCount: soldInPeriod.length,
    totalTradingProfit,
    totalGrossTradingProfit,
    totalExpenses: approvedExpenses.length,
    expensesSum
  };
}
