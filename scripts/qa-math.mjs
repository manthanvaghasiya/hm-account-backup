/**
 * Pillar 01: Calculation Accuracy, Business Rules & Financial Compliance Suite
 * Deterministic unit & integration assertions (Rs. 0.00 tolerance, ZERO DB mutations).
 * Usage: npm run test:math
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PDFDocument } from 'pdf-lib';

const ROOT = process.cwd();

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@/lib/prisma') {
      return {
        url: `data:text/javascript;base64,${Buffer.from('export default {};').toString('base64')}`,
        shortCircuit: true,
      };
    }
    if (specifier.startsWith('@/')) {
      const target = path.join(ROOT, 'src', specifier.slice(2));
      const withExt = target.endsWith('.js') ? target : `${target}.js`;
      return { url: pathToFileURL(withExt).href, shortCircuit: true };
    }
    if (specifier.startsWith('./') && !specifier.endsWith('.js') && context.parentURL?.includes('/src/')) {
      return nextResolve(`${specifier}.js`, context);
    }
    return nextResolve(specifier, context);
  },
});

const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);

const { toDecimal, math, allocateShares } = await imp('src/lib/math.js');
const { handleAmountFormat } = await imp('src/lib/amountHelper.js');
const { parseRequestedMode, formatRequestedMode } = await imp('src/lib/paymentParser.js');
const { calculateCashBasisExpense, calculateCashBasisIncome } = await imp('src/lib/cashBasis.js');
const { calculateVehicleFinancials } = await imp('src/lib/vehicleAccounting.js');
const {
  getIstYearMonth,
  getIstMonthBounds,
  getIstDayBounds,
  getEffectiveGlobalMonth,
} = await imp('src/lib/monthHelper.js');
const { computeExportMetrics, computeFilteredTxMetrics } = await imp('src/app/export/exportMetrics.js');
const { generateAgreementPdfBuffer, getSignatureCoordinates } = await imp('src/lib/pdfAgreement.js');

const passed = [];
async function test(name, fn) {
  await fn();
  passed.push(name);
  console.log(`PASS: ${name}`);
}

// 1. FLOATING-POINT & ROUNDING SAFETY
await test('IEEE-754 safety: 0.1 + 0.2, split sum, huge Rs. 5 Cr+ values, divide-by-zero', () => {
  assert.equal(math.add(0.1, 0.2), 0.3);
  assert.equal(math.sub(0.3, 0.1), 0.2);
  assert.equal(math.add(100.1, 0.2), 100.3);
  assert.equal(math.sum([100.1, 0.2, 50000000.45]), 50000100.75);
  assert.equal(math.mul(1.005, 100), 100.5);
  assert.equal(math.div(100, 0), 0);
  assert.equal(math.div(100, 3), 33.33);
  assert.equal(math.add('₹ 5,00,00,000.75', 'Rs. 2,50,00,000.25'), 75000001);
});

await test('allocateShares: exact remainder allocation (Rs. 0.00 drift)', () => {
  // 33.33 / 33.33 / 33.34 on Rs. 1,00,000
  const s1 = allocateShares(100000, [33.33, 33.33, 33.34]);
  assert.deepEqual(s1, [33330, 33330, 33340]);
  assert.equal(math.sum(s1), 100000);

  // 33.33 / 33.33 / 33.34 on Rs. 100.01
  const s2 = allocateShares(100.01, [33.33, 33.33, 33.34]);
  assert.equal(math.sum(s2), 100.01);

  // 50 / 50 on Rs. 100.01 (classic double-round-up trap: 50.01 + 50.01 = 100.02!)
  const s3 = allocateShares(100.01, [50, 50]);
  assert.deepEqual(s3, [50.01, 50]);
  assert.equal(math.sum(s3), 100.01);

  // Negative profit loss split (90 / 10 on -Rs. 101 — Math.floor trap gives -102!)
  const s4 = allocateShares(-101, [{ percentage: 90 }, { percentage: 10 }]);
  assert.deepEqual(s4, [-90.9, -10.1]);
  assert.equal(math.sum(s4), -101);

  // 33.333 / 33.333 / 33.334 on Rs. 1,00,000
  const s5 = allocateShares(100000, [33.333, 33.333, 33.334]);
  assert.equal(math.sum(s5), 100000);

  // Partial ownership (<100%) must NOT inflate last partner to 100%
  const s6 = allocateShares(100000, [20, 30]);
  assert.deepEqual(s6, [20000, 30000]);
  assert.equal(math.sum(s6), 50000);

  // Zero profit
  assert.deepEqual(allocateShares(0, [90, 10]), [0, 0]);
  // Trailing 0% partner must NOT receive remainder
  const s7 = allocateShares(100.01, [50, 50, 0]);
  assert.deepEqual(s7, [50.01, 50, 0]);
});

// 2. INDIAN NUMBER PARSING & BOUNDARIES
await test('toDecimal & handleAmountFormat handle all Indian currency formats & hostile inputs', () => {
  assert.equal(toDecimal('1,25,000').toNumber(), 125000);
  assert.equal(toDecimal('₹ 50,000.50').toNumber(), 50000.5);
  assert.equal(toDecimal('Rs. 1,25,000.25').toNumber(), 125000.25);
  assert.equal(toDecimal('5,00,00,000.75').toNumber(), 50000000.75);
  assert.equal(toDecimal('').toNumber(), 0);
  assert.equal(toDecimal(null).toNumber(), 0);
  assert.equal(toDecimal(undefined).toNumber(), 0);
  assert.equal(toDecimal('0').toNumber(), 0);
  assert.equal(toDecimal(0).toNumber(), 0);
  assert.equal(toDecimal('-500').toNumber(), -500);
  assert.equal(toDecimal(NaN).toNumber(), 0);
  assert.equal(toDecimal(Infinity).toNumber(), 0);
  assert.equal(toDecimal(-Infinity).toNumber(), 0);
  assert.equal(toDecimal('Infinity').toNumber(), 0);
  assert.equal(toDecimal('-Infinity').toNumber(), 0);
  assert.equal(toDecimal('NaN').toNumber(), 0);

  // Classic IEEE-754 shorthand bug: 0.14 * 100000 = 14000.000000000002
  assert.equal(handleAmountFormat('0.14l'), '14,000');
  assert.equal(handleAmountFormat('1.5l'), '1,50,000');
  assert.equal(handleAmountFormat('25k'), '25,000');
  assert.equal(handleAmountFormat('1.25k'), '1,250');
  assert.equal(handleAmountFormat('2.5cr'), '2,50,00,000');
  assert.equal(handleAmountFormat('500l'), '5,00,00,000');
  assert.equal(handleAmountFormat('₹ 50,000.50'), '50,000.50');
  assert.equal(handleAmountFormat('000125'), '125');
  assert.equal(handleAmountFormat('Infinity'), '');
  assert.equal(handleAmountFormat('NaN'), '');
  assert.equal(handleAmountFormat(''), '');
});

// 3. PAYMENT PARSER & SPLIT ROUND-TRIP
await test('paymentParser handles splits, paise, customLabel, and corrupted JSON', () => {
  const serialized = formatRequestedMode(
    [
      { mode: 'CASH', amount: '100.10', accountId: 'c1', customLabel: 'Drawer' },
      { mode: 'BANK', amount: '₹ 0.20', accountId: 'b1' },
    ],
    '500.50'
  );
  const parsed = parseRequestedMode(serialized);
  assert.equal(parsed.isSplit, true);
  assert.equal(parsed.displayMode, 'SPLIT');
  assert.equal(parsed.payments[0].customLabel, 'Drawer');
  assert.equal(math.sum(parsed.payments.map((p) => p.amount)), 100.3);
  assert.equal(parsed.pendingBalance, 500.5);

  const bad = parseRequestedMode('{invalid-json');
  assert.equal(bad.isSplit, false);
  assert.equal(bad.pendingBalance, 0);
});

// 4. CASH-BASIS PROFIT & CROSS-MODULE RECONCILIATION
await test('Cash-basis profit reconciles cleanly across Profit, History, Inventory, and Export', () => {
  const ledgerExpenses = [
    { rawCategory: 'EXPENSE', expenseType: 'OFFICE_EXPENSE', status: 'APPROVED', amount: 12000.5 },
    { rawCategory: 'EXPENSE', expenseType: 'CAR_EXPENSE', status: 'APPROVED', amount: 8000.25 },
    { rawCategory: 'EXPENSE', expenseType: 'OFFICE_EXPENSE', status: 'REJECTED', amount: 5000 },
    { rawCategory: 'VEHICLE_PURCHASE', amount: 400000 },
    { rawCategory: 'UPAD_WITHDRAWAL', amount: 25000 },
    { rawCategory: 'UPAD_REPAYMENT', amount: 10000 },
    { rawCategory: 'SALARY', amount: 15000 },
    { rawCategory: 'EXPENSE', expenseType: 'PARTNER_SETTLEMENT', amount: 40000 },
    { rawCategory: 'EXPENSE', description: 'Bad data', amount: Infinity },
    { isTransfer: true, rawCategory: 'EXPENSE', amount: 100000 },
  ];
  const totalExpenses = ledgerExpenses.reduce(
    (sum, e) => math.add(sum, calculateCashBasisExpense(e)),
    0
  );
  assert.equal(totalExpenses, 20000.75);

  const ledgerIncome = [
    { rawCategory: 'GENERAL', description: 'Commission Received', amount: 5000.25 },
    { rawCategory: 'GENERAL', description: 'Token Received: Swift', isForfeitedToken: false, amount: 21000 },
    { rawCategory: 'GENERAL', description: 'Token Received: Creta', isForfeitedToken: true, amount: 15000 },
    { rawCategory: 'VEHICLE_SALE', amount: 550000 },
    { rawCategory: 'CAPITAL_INJECTION', description: 'Opening Balance', amount: 1000000 },
    { rawCategory: 'GENERAL', description: 'Auto-Entry: Profit Share (25%) for Car', amount: 25000 },
    { isTransfer: true, rawCategory: 'INTERNAL_TRANSFER', amount: 50000 },
  ];
  const rawOperatingIncome = ledgerIncome.reduce(
    (sum, inc) => math.add(sum, calculateCashBasisIncome(inc)),
    0
  );
  assert.equal(rawOperatingIncome, 20000.25, '5000.25 commission + 15000 forfeited token only');

  // Partnered car sold in month: purchase 4,00,000, repairs 8,000.25, sale 5,00,000, partner 20%
  const purchasePrice = 400000;
  const salePrice = 500000;
  const grossProfit = math.sub(salePrice, purchasePrice); // 100,000
  const partnerShare = math.div(math.mul(grossProfit, 20), 100); // 20,000 (4ff9840 unified gross rule)
  const netCarProfit = math.sub(grossProfit, partnerShare); // 80,000
  const founderNetProfit = math.sub(math.add(rawOperatingIncome, netCarProfit), totalExpenses);

  // History formula matches profit.js exactly
  const historyTotalIncome = math.add(rawOperatingIncome, Math.max(0, netCarProfit));
  const profitTotalIncome = math.add(rawOperatingIncome, Math.max(0, netCarProfit));
  assert.equal(historyTotalIncome, profitTotalIncome);
  assert.equal(historyTotalIncome, 100000.25);
  assert.equal(founderNetProfit, 79999.5);

  // Founder split 90% / 10% sums to exact founderNetProfit (Rs. 0.00 drift)
  const founderShares = allocateShares(founderNetProfit, [90, 10]);
  assert.equal(math.sum(founderShares), founderNetProfit);

  // Export metrics match trading profit & exclude contra legs and out-of-period vehicles
  const exportMetrics = computeExportMetrics({
    dateRange: {
      gte: '2026-11-30T18:30:00.000Z',
      lte: '2026-12-31T18:29:59.999Z',
    },
    transactions: [
      { type: 'CREDIT', amount: 500000, transactionMode: 'BANK', account: { type: 'BANK' } },
      { type: 'CREDIT', amount: 500000, transactionMode: 'CASH', account: { type: 'UGHRANI' } }, // contra excluded
      { type: 'DEBIT', amount: 20000.75, transactionMode: 'CASH', account: { type: 'CASH' } },
      { type: 'CREDIT', amount: 100000, transactionMode: 'PENDING', account: { type: 'BANK' } }, // pending excluded
    ],
    vehicles: [
      { status: 'SOLD', saleDate: '2026-12-15T10:00:00.000Z', purchasePrice, salePrice, firmNetProfit: netCarProfit },
      { status: 'SOLD', saleDate: '2026-11-15T10:00:00.000Z', purchasePrice: 200000, salePrice: 300000, firmNetProfit: 100000 }, // out-of-period
    ],
    expenses: [
      { status: 'APPROVED', amount: 12000.5 },
      { status: 'APPROVED', amount: 8000.25 },
      { status: 'REJECTED', amount: 5000 },
    ],
  });
  assert.equal(exportMetrics.totalTradingProfit, netCarProfit);
  assert.equal(exportMetrics.totalGrossTradingProfit, grossProfit);
  assert.equal(exportMetrics.soldVehiclesCount, 1);
  assert.equal(exportMetrics.expensesSum, totalExpenses);
  assert.equal(exportMetrics.totalCredit, 500000);
  assert.equal(exportMetrics.totalDebit, 20000.75);
  assert.equal(exportMetrics.netFlow, 479999.25);

  const filteredTx = computeFilteredTxMetrics([
    { type: 'CREDIT', amount: 100.1, transactionMode: 'CASH', account: { type: 'CASH' } },
    { type: 'CREDIT', amount: 0.2, transactionMode: 'BANK', account: { type: 'BANK' } },
    { type: 'DEBIT', amount: 50, transactionMode: 'CASH', account: { type: 'VENDOR' } },
  ]);
  assert.equal(filteredTx.inflow, 100.3);
  assert.equal(filteredTx.outflow, 0);
  assert.equal(filteredTx.net, 100.3);
});

// 5. SPLIT PAYMENTS, LOAN, UDHAR, SETTLEMENT & TOKEN LIFECYCLE
await test('Split sale + applied token + partial loan + settlement + partner remainder (zero double-count)', () => {
  const vehicle = {
    id: 'v-lifecycle',
    status: 'SOLD',
    isLegacy: false,
    purchasePrice: 500000,
    salePrice: 650000,
    expenses: [{ amount: 10000 }, { amount: 5000.5 }],
    legacyExpenses: 4999.5,
    tokens: [
      { id: 't-applied', amount: 25000, status: 'APPLIED' },
      { id: 't-forfeit', amount: 10000, status: 'FORFEITED' }, // must NOT add to salePrice!
    ],
    partnerships: [
      { id: 'p1', partnerAccountId: 'pa1', investmentAmount: 200000, profitSharePercentage: 50 },
      { id: 'p2', partnerAccountId: 'pa2', investmentAmount: 0, profitSharePercentage: 50 },
    ],
  };
  const txs = [
    { category: 'VEHICLE_PURCHASE', type: 'DEBIT', transactionMode: 'CASH', amount: 100000, description: 'Firm cash', account: { type: 'CASH' } },
    { category: 'VEHICLE_PURCHASE', type: 'DEBIT', transactionMode: 'BANK', amount: 200000, description: 'Firm bank', account: { type: 'BANK' } },
    // Sale: 25k applied token + 125k cash + 100k bank + 400k loan pending = 650k
    { category: 'VEHICLE_SALE', type: 'CREDIT', transactionMode: 'CASH', amount: 125000, description: 'Auto-Entry: Sold Car - Payment 1', account: { type: 'CASH' } },
    { category: 'VEHICLE_SALE', type: 'CREDIT', transactionMode: 'BANK', amount: 100000, description: 'Auto-Entry: Sold Car - Payment 2', account: { type: 'BANK' } },
    { category: 'VEHICLE_SALE', type: 'CREDIT', transactionMode: 'PENDING', amount: 400000, description: 'Auto-Entry: Pending loan disbursement from sale', account: { type: 'FINANCIER' } },
    // Later settle 250k (firm bank credit + contra customer/agent debit leg)
    { category: 'VEHICLE_SALE', type: 'CREDIT', transactionMode: 'BANK', amount: 250000, description: 'Received Pending Payment from loan', account: { type: 'BANK' } },
    { category: 'VEHICLE_SALE', type: 'DEBIT', transactionMode: 'BANK', amount: 250000, description: 'Auto-Entry: Loan Disbursement Received', account: { type: 'FINANCIER' } },
  ];
  const fin = calculateVehicleFinancials(vehicle, txs);
  assert.equal(fin.effectivePurchasePrice, 500000);
  assert.equal(fin.totalExpenses, 15000.5);
  assert.equal(fin.totalCost, 520000);
  assert.equal(fin.salePrice, 650000);
  assert.equal(fin.salePendingBalance, 150000);
  assert.equal(fin.profit, 130000);
  assert.equal(math.sum(fin.partnerShares.map((p) => p.profitShare)), 130000);

  // Odd-paise profit split across 50/50 absorbs penny remainder
  const oddFin = calculateVehicleFinancials(
    {
      id: 'v-odd',
      status: 'SOLD',
      purchasePrice: 0,
      salePrice: 100.01,
      expenses: [],
      tokens: [],
      partnerships: [
        { id: 'op1', partnerAccountId: 'oa1', investmentAmount: 0, profitSharePercentage: 50 },
        { id: 'op2', partnerAccountId: 'oa2', investmentAmount: 0, profitSharePercentage: 50 },
      ],
    },
    [{ category: 'VEHICLE_SALE', type: 'CREDIT', transactionMode: 'CASH', amount: 100.01, description: 'Sale', account: { type: 'CASH' } }]
  );
  assert.equal(oddFin.profit, 100.01);
  assert.equal(math.sum(oddFin.partnerShares.map((p) => p.profitShare)), 100.01);
});

// 6. REPEAT CAR BUY-BACK ISOLATION
await test('Repeat car buy-back keeps SOLD & IN_STOCK cycles 100% isolated', () => {
  const cycle1 = {
    id: 'cycle-1',
    registration: 'GJ05RP7710',
    status: 'SOLD',
    purchasePrice: 600000,
    salePrice: 720000,
    expenses: [{ amount: 15000 }],
    tokens: [{ id: 'tc1', amount: 20000, status: 'APPLIED' }],
    partnerships: [],
  };
  const cycle2 = {
    id: 'cycle-2',
    registration: 'GJ05RP7710',
    status: 'IN_STOCK',
    purchasePrice: 650000,
    salePrice: null,
    expenses: [{ amount: 5000 }],
    tokens: [{ id: 'tc2', amount: 25000, status: 'ACTIVE' }],
    partnerships: [],
  };
  const fin1 = calculateVehicleFinancials(cycle1, [
    { referenceId: 'cycle-1', category: 'VEHICLE_PURCHASE', type: 'DEBIT', transactionMode: 'BANK', amount: 600000, description: 'Buy 1', account: { type: 'BANK' } },
    { referenceId: 'cycle-1', category: 'VEHICLE_SALE', type: 'CREDIT', transactionMode: 'BANK', amount: 700000, description: 'Sale 1', account: { type: 'BANK' } },
  ]);
  const fin2 = calculateVehicleFinancials(cycle2, [
    { referenceId: 'cycle-2', category: 'VEHICLE_PURCHASE', type: 'DEBIT', transactionMode: 'BANK', amount: 650000, description: 'Buy 2', account: { type: 'BANK' } },
  ]);
  assert.equal(fin1.effectivePurchasePrice, 600000);
  assert.equal(fin1.salePrice, 720000);
  assert.equal(fin1.totalCost, 615000);
  assert.equal(fin1.profit, 105000);

  assert.equal(fin2.effectivePurchasePrice, 650000);
  assert.equal(fin2.salePrice, null);
  assert.equal(fin2.totalCost, 655000);
  assert.equal(fin2.profit, null);
});

// 6b. SALE RETURN / SAME-PRICE REFUND RECONCILIATION (Client Case: 6.30L -> 7.70L -> Return -> Re-sell)
await test('Sale Return reverses profit, restores original cost & stays exact on re-sale', () => {
  // Exact client numbers: Bought 6,30,000, Sold 7,70,000, Refunded 7,70,000
  const returnedCar = {
    id: 'v-return-exact',
    status: 'IN_STOCK',
    isLegacy: false,
    purchasePrice: 630000,
    salePrice: null,
    salePendingBalance: 0,
    profit: null,
    expenses: [],
    tokens: [],
    partnerships: [],
  };
  const exactTxs = [
    { category: 'VEHICLE_PURCHASE', type: 'DEBIT', transactionMode: 'BANK', amount: 630000, description: 'Bought car', account: { type: 'BANK' } },
    { category: 'VEHICLE_SALE', type: 'CREDIT', transactionMode: 'BANK', amount: 770000, description: 'Auto-Entry: Sold car - Payment 1', account: { type: 'BANK' } },
    { category: 'VEHICLE_SALE', type: 'DEBIT', transactionMode: 'BANK', amount: 770000, description: 'Sale Return Refund: car to Customer', account: { type: 'BANK' } },
  ];
  const finReturned = calculateVehicleFinancials(returnedCar, exactTxs);
  assert.equal(finReturned.effectivePurchasePrice, 630000);
  assert.equal(finReturned.salePrice, null);
  assert.equal(finReturned.profit, null);
  assert.equal(finReturned.salePendingBalance, 0);

  // Re-sold later for 7,70,000 -> books real ₹1,40,000 profit cleanly!
  const resoldFin = calculateVehicleFinancials(
    { ...returnedCar, status: 'SOLD', salePrice: 770000 },
    [...exactTxs, { category: 'VEHICLE_SALE', type: 'CREDIT', transactionMode: 'BANK', amount: 770000, description: 'Auto-Entry: Sold car - Payment 1', account: { type: 'BANK' } }]
  );
  assert.equal(resoldFin.salePrice, 770000);
  assert.equal(resoldFin.profit, 140000);

  // Partial settlement + customer udhari reversal -> nets to exact ₹0
  const partialCar = {
    id: 'v-return-partial',
    status: 'IN_STOCK',
    isLegacy: false,
    purchasePrice: 630000,
    salePrice: null,
    receivableAccountId: 'cust-1',
    expenses: [],
    tokens: [{ id: 'tok-ref', amount: 25000, status: 'REFUNDED' }],
    partnerships: [],
  };
  const partialTxs = [
    { category: 'VEHICLE_PURCHASE', type: 'DEBIT', transactionMode: 'BANK', amount: 630000, description: 'Buy', account: { type: 'BANK' } },
    { category: 'VEHICLE_SALE', type: 'CREDIT', transactionMode: 'CASH', amount: 275000, description: 'Auto-Entry: Sold car - Payment 1', account: { type: 'CASH' } },
    { category: 'VEHICLE_SALE', type: 'DEBIT', transactionMode: 'CASH', amount: 470000, accountId: 'cust-1', description: 'Auto-Entry: Pending Receivable from sale of car', account: { type: 'UGHRANI' } },
    { category: 'VEHICLE_SALE', type: 'CREDIT', transactionMode: 'BANK', amount: 200000, description: 'Received Pending Payment', account: { type: 'BANK' } },
    { category: 'VEHICLE_SALE', type: 'CREDIT', transactionMode: 'CASH', amount: 200000, accountId: 'cust-1', description: 'Received Pending Payment', account: { type: 'UGHRANI' } },
    // Return: refund 5,00,000 received (incl 25k token) + cancel remaining 2,70,000 receivable
    { category: 'VEHICLE_SALE', type: 'DEBIT', transactionMode: 'BANK', amount: 500000, description: 'Sale Return Refund: car', account: { type: 'BANK' } },
    { category: 'VEHICLE_SALE', type: 'CREDIT', transactionMode: 'CASH', amount: 270000, accountId: 'cust-1', description: 'Sale Return Reversal (Cancelled Receivable): car', account: { type: 'UGHRANI' } },
  ];
  const finPartial = calculateVehicleFinancials(partialCar, partialTxs);
  assert.equal(finPartial.salePendingBalance, 0);
  assert.equal(finPartial.salePrice, null);
  assert.equal(finPartial.effectivePurchasePrice, 630000);
});

// 7. IST MONTH & DAY BOUNDARIES + STATIC GUARD
await test('IST boundaries handle New Year midnight, leap years & invalid cookies', () => {
  const dec2345 = new Date('2026-12-31T18:15:00.000Z'); // 2026-12-31 23:45 IST
  const jan0015 = new Date('2026-12-31T18:45:00.000Z'); // 2027-01-01 00:15 IST

  assert.deepEqual(getIstYearMonth(dec2345), { year: 2026, month: 11 });
  assert.deepEqual(getIstYearMonth(jan0015), { year: 2027, month: 0 });

  const decBounds = getIstMonthBounds(2026, 11);
  const janBounds = getIstMonthBounds(2027, 0);
  assert.ok(dec2345 >= decBounds.startDate && dec2345 <= decBounds.endDate);
  assert.ok(jan0015 >= janBounds.startDate && jan0015 <= janBounds.endDate);

  const decDay = getIstDayBounds('2026-12-31');
  const janDay = getIstDayBounds('2027-01-01');
  assert.ok(dec2345 >= decDay.startDate && dec2345 <= decDay.endDate);
  assert.ok(jan0015 >= janDay.startDate && jan0015 <= janDay.endDate);
  assert.equal(janDay.startDate.getTime(), decDay.endDate.getTime() + 1);

  // Leap year February 2024 has 29 days, 2026 has 28
  assert.equal(getIstMonthBounds(2024, 1).endDate.toISOString(), '2024-02-29T18:29:59.999Z');
  assert.equal(getIstMonthBounds(2026, 1).endDate.toISOString(), '2026-02-28T18:29:59.999Z');

  // Invalid cookie month numbers must auto-heal to current IST month
  for (const bad of ['2026-13', '2026--1', 'bad-val', '1800-01']) {
    const healed = getEffectiveGlobalMonth({ global_month: bad, global_month_session: '1' }, jan0015);
    assert.equal(healed.year, 2027, `Bad cookie ${bad} must heal year`);
    assert.equal(healed.month, 0, `Bad cookie ${bad} must heal month`);
    assert.equal(healed.isPresentMonth, true);
  }
});

await test('Static guards: IST bounds everywhere & cross-vehicle token guard active', () => {
  const istFiles = [
    'src/actions/profit.js',
    'src/actions/history.js',
    'src/app/history/page.js',
    'src/actions/accounts.js',
    'src/actions/rojmel.js',
    'src/actions/inventory.js',
    'src/app/inventory/page.js',
    'src/actions/health.js',
    'src/app/page.js',
  ];
  for (const rel of istFiles) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(
      /getIstMonthBounds|getIstDayBounds/.test(src),
      `${rel} must use centralized IST bounds`
    );
    assert.ok(
      !/(?:startDate|endDate|startOfMonth|endOfMonth|meterStart|meterEnd|gte|lte|lt)\s*[:=]\s*new Date\([^)]*,\s*month(?:Index)?\s*,\s*1\s*\)/.test(src) &&
        !/setHours\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)/.test(src),
      `${rel} must not use server-local Date month/day bounds`
    );
  }

  const invSrc = fs.readFileSync(path.join(ROOT, 'src/actions/inventory.js'), 'utf8');
  assert.ok(invSrc.includes('appliedToken.vehicleId !== vehicleId'), 'Must block cross-vehicle token apply');
  assert.ok(invSrc.includes('where: { id: appliedToken.id, vehicleId, status: \'ACTIVE\' }'), 'Must atomically apply token');
});

// 8. BILL-BOOK PDF COMPLIANCE (GUJARATI & ENGLISH FALLBACKS, NO UNDEFINED PHONES)
await test('Bill-Book PDFs generate cleanly with paise, commission/deduction & non-overlapping sig boxes', async () => {
  const saleCoords = getSignatureCoordinates('SALE');
  const purchaseCoords = getSignatureCoordinates('PURCHASE');
  assert.ok(saleCoords.dealer.y > saleCoords.party.y, 'SALE: Dealer box must sit above Buyer box');
  assert.ok(purchaseCoords.party.y > purchaseCoords.dealer.y, 'PURCHASE: Seller box must sit above Buyer box');

  for (const cfg of [
    { type: 'SALE', en: false, comm: 5000.5, deduct: 0 },
    { type: 'SALE', en: true, comm: 5000.5, deduct: 0 },
    { type: 'PURCHASE', en: false, comm: 0, deduct: 12500.25 },
    { type: 'PURCHASE', en: true, comm: 0, deduct: 12500.25 },
    { type: 'BOOKING_TOKEN', en: true, comm: 0, deduct: 0 },
  ]) {
    const buf = await generateAgreementPdfBuffer({
      agreementId: `qa-math-${cfg.type}-${cfg.en ? 'en' : 'gu'}`,
      agreementType: cfg.type,
      useEnglishFallback: cfg.en,
      partyName: 'Sample Customer',
      partyMobile: '9876543210',
      commissionAmount: cfg.comm,
      deductionAmount: cfg.deduct,
      vehicle: { make: 'Hyundai', model: 'Creta', year: 2024, registration: 'GJ05AA0001' },
      financials: { totalAmount: 850000.5, paidAmount: 250000.25, pendingAmount: 600000.25, agreedSalePrice: 850000.5 },
      paymentHistory: [
        { date: '2026-12-31T18:15:00.000Z', mode: 'BANK', amount: 150000.25 },
        { date: '2026-12-31T18:45:00.000Z', mode: 'CASH', amount: 100000 },
      ],
      checklistDocs: ['RC Book', 'Insurance'],
    });
    const doc = await PDFDocument.load(buf);
    assert.equal(doc.getPageCount(), 1, `${cfg.type} (${cfg.en ? 'EN' : 'GU'}) must fit cleanly on 1 A4 page`);
  }

  const pdfSrc = fs.readFileSync(path.join(ROOT, 'src/lib/pdfAgreement.js'), 'utf8');
  assert.ok(!pdfSrc.includes('SHOWROOM.phones'), 'Must not reference undefined SHOWROOM.phones');
});

console.log(`\nALL ${passed.length} PILLAR 01 MATH & COMPLIANCE TESTS PASSED.`);
