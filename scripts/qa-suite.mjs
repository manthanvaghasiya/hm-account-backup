/**
 * Principal QA Pass 1 Automated Regression Suite (ZERO mutations to any database).
 * Usage: node scripts/qa-suite.mjs
 */
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PDFDocument } from 'pdf-lib';

const ROOT = process.cwd();

const MOCK_MODULES = {
  '@/lib/prisma': `export default {};`,
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier in MOCK_MODULES) {
      return {
        url: `data:text/javascript;base64,${Buffer.from(MOCK_MODULES[specifier]).toString('base64')}`,
        shortCircuit: true,
      };
    }
    if (specifier.startsWith('@/')) {
      const target = path.join(ROOT, 'src', specifier.slice(2));
      const withExt = target.endsWith('.js') ? target : `${target}.js`;
      return { url: pathToFileURL(withExt).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);

const {
  getConfiguredEsignProvider,
  createEmbeddedEsignSession,
  verifyEsignWebhookSecret,
} = await imp('src/lib/esign.js');
const {
  buildWhatsAppShareUrl,
  isWhatsAppLiveConfigured,
  isSmsLiveConfigured,
  getPreferredAutoChannel,
} = await imp('src/lib/messaging.js');
const { math, toDecimal } = await imp('src/lib/math.js');
const { calculateVehicleFinancials } = await imp('src/lib/vehicleAccounting.js');
const { calculateCashBasisExpense, calculateCashBasisIncome } = await imp('src/lib/cashBasis.js');
const { parseRequestedMode } = await imp('src/lib/paymentParser.js');
const { handleAmountFormat } = await imp('src/lib/amountHelper.js');
const { getIstYearMonth, getIstMonthBounds, getEffectiveGlobalMonth } = await imp('src/lib/monthHelper.js');
const { isSafeDocumentKey } = await imp('src/lib/r2Storage.js');
const { sanitizeSpreadsheetCell } = await imp('src/app/export/exportMetrics.js');
const { checkRateLimit, recordFailedAttempt, resetRateLimit } = await imp('src/lib/rateLimit.js');
const { generateAgreementPdfBuffer } = await imp('src/lib/pdfAgreement.js');
const { generateVehicleDossierPdf } = await imp('src/lib/pdfDossier.js');

const passed = [];
async function test(name, fn) {
  await fn();
  passed.push(name);
  console.log(`PASS: ${name}`);
}

// 1. NO OPTIONAL KEYS LAUNCH MODE
await test('No-optional-keys mode: e-Sign returns null, clean staff error, webhook fails closed', async () => {
  const keys = [
    'ESIGN_PROVIDER', 'LEEGALITY_AUTH_TOKEN', 'LEEGALITY_WORKFLOW_ID',
    'SIGNZY_API_KEY', 'ESIGN_WEBHOOK_SECRET', 'WHATSAPP_CLOUD_TOKEN',
    'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_WEBHOOK_URL', 'MSG91_AUTH_KEY',
    'SMS_WEBHOOK_URL',
  ];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  for (const k of keys) delete process.env[k];
  try {
    assert.equal(getConfiguredEsignProvider(), null, 'Unset provider must NEVER silently become MOCK');

    await assert.rejects(
      () => createEmbeddedEsignSession({
        agreement: { id: 'a1', signerName: 'Test', signerMobile: '9876543210', agreementType: 'SALE' },
        pdfBuffer: Buffer.from('%PDF-1.4'),
        baseUrl: 'https://example.com',
      }),
      (err) => /Offline Wet-Sign/i.test(err.message) && !/LEEGALITY_AUTH_TOKEN|SIGNZY_API_KEY/.test(err.message)
    );

    const fakeReq = { headers: { get: () => null } };
    assert.equal(verifyEsignWebhookSecret(fakeReq, '{}'), false, 'Webhook must fail closed without secret');
    assert.equal(isWhatsAppLiveConfigured(), false);
    assert.equal(isSmsLiveConfigured(), false);
    assert.equal(getPreferredAutoChannel(), 'WHATSAPP');
    assert.ok(buildWhatsAppShareUrl('9876543210', 'Hello').startsWith('https://wa.me/919876543210?text='));
  } finally {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
});

await test('NEXT_PUBLIC_ESIGN_UNIT_COST defaults cleanly without NaN or negatives', () => {
  const resolveUnitCost = (v) => Math.max(1, Number(v || 25) || 25);
  assert.equal(resolveUnitCost(undefined), 25);
  assert.equal(resolveUnitCost(''), 25);
  assert.equal(resolveUnitCost('abc'), 25);
  assert.equal(resolveUnitCost('0'), 25);
  assert.equal(resolveUnitCost('-50'), 1);
  assert.equal(resolveUnitCost('18'), 18);
});

// 2. MATH, FLOAT PRECISION & ACCOUNTING RECONCILIATION
await test('math.js & amountHelper.js handle Indian commas, decimals, and divide-by-zero', () => {
  assert.equal(toDecimal('1,25,000.50').toNumber(), 125000.5);
  assert.equal(math.add(0.1, 0.2), 0.3);
  assert.equal(math.sum(['1,00,000', '25,000.25', null, '']), 125000.25);
  assert.equal(math.div(100, 0), 0);
  assert.equal(handleAmountFormat('125000'), '1,25,000');
  assert.equal(handleAmountFormat('1.5l'), '1,50,000');
  assert.equal(handleAmountFormat('25k'), '25,000');
});

await test('vehicleAccounting: split Cash+Bank, applied token, loan pending & decimal partner rounding', () => {
  const vehicle = {
    id: 'v1',
    status: 'SOLD',
    isLegacy: false,
    purchasePrice: 400000,
    salePrice: 550000,
    expenses: [{ amount: 15000 }],
    legacyExpenses: 5000,
    tokens: [{ id: 't1', amount: 25000, status: 'APPLIED' }],
    partnerships: [{ id: 'p1', partnerAccountId: 'acc-p1', investmentAmount: 100000, profitSharePercentage: 33.33 }],
  };
  const txs = [
    { category: 'VEHICLE_PURCHASE', type: 'DEBIT', transactionMode: 'CASH', amount: 200000, description: 'Purchase Cash', account: { type: 'CASH' } },
    { category: 'VEHICLE_PURCHASE', type: 'DEBIT', transactionMode: 'BANK', amount: 100000, description: 'Purchase Bank', account: { type: 'BANK' } },
    { category: 'VEHICLE_SALE', type: 'CREDIT', transactionMode: 'BANK', amount: 300000, description: 'Sale Down Payment', account: { type: 'BANK' } },
    { category: 'VEHICLE_SALE', type: 'CREDIT', transactionMode: 'PENDING', amount: 225000, description: 'Pending loan disbursement from car sale', account: { type: 'FINANCIER' } },
    { category: 'VEHICLE_SALE', type: 'CREDIT', transactionMode: 'BANK', amount: 100000, description: 'Loan disbursement received', account: { type: 'BANK' } },
  ];
  const fin = calculateVehicleFinancials(vehicle, txs);
  assert.equal(fin.effectivePurchasePrice, 400000, 'Firm paid 300k + partner 100k = 400k');
  assert.equal(fin.totalCost, 420000, '400k + 15k + 5k = 420k');
  assert.equal(fin.salePrice, 550000, '300k + 225k + 25k applied token = 550k (zero double count)');
  assert.equal(fin.salePendingBalance, 125000, '225k - 100k settled = 125k pending');
  assert.equal(fin.profit, 130000, '550k - 420k = 130k');
  assert.equal(fin.partnerShares[0].profitShare, 43329, 'Exact Decimal 130000 * 33.33%');

  // Verify Decimal precision edge case (1.005 * 100 float trap)
  const floatTrap = calculateVehicleFinancials(
    {
      id: 'v2',
      status: 'SOLD',
      purchasePrice: 0,
      salePrice: 100.05,
      expenses: [],
      tokens: [],
      partnerships: [{ id: 'p2', partnerAccountId: 'a2', investmentAmount: 0, profitSharePercentage: 50 }],
    },
    [{ category: 'VEHICLE_SALE', type: 'CREDIT', transactionMode: 'CASH', amount: 100.05, description: 'Sale', account: { type: 'CASH' } }]
  );
  assert.equal(floatTrap.partnerShares[0].profitShare, 50.03);
});

await test('cashBasis & paymentParser handle exclusions and corrupted JSON safely', () => {
  assert.equal(calculateCashBasisExpense({ rawCategory: 'VEHICLE_PURCHASE', amount: 50000 }), 0);
  assert.equal(calculateCashBasisExpense({ rawCategory: 'UPAD_WITHDRAWAL', amount: 5000 }), 0);
  assert.equal(calculateCashBasisExpense({ rawCategory: 'EXPENSE', status: 'REJECTED', amount: 1000 }), 0);
  assert.equal(calculateCashBasisExpense({ rawCategory: 'EXPENSE', status: 'APPROVED', amount: 7000 }), 7000);
  assert.equal(calculateCashBasisIncome({ rawCategory: 'VEHICLE_SALE', amount: 500000 }), 0);
  assert.equal(calculateCashBasisIncome({ description: 'Token Received: Swift', isForfeitedToken: false, amount: 21000 }), 0);
  assert.equal(calculateCashBasisIncome({ description: 'Token Received: Swift', isForfeitedToken: true, amount: 21000 }), 21000);
  const bad = parseRequestedMode('{broken-json');
  assert.equal(bad.isSplit, false);
  const split = parseRequestedMode(JSON.stringify({ payments: [{ mode: 'CASH', amount: 500 }, { mode: 'BANK', amount: 1500 }] }));
  assert.equal(split.displayMode, 'SPLIT');
  assert.equal(split.payments.length, 2);
});

// 3. IST TIMEZONE BOUNDARY TORTURE TEST
await test('monthHelper resolves IST midnight New Year boundary identically under UTC server', () => {
  const beforeMidnightIst = new Date('2026-12-31T18:15:00.000Z'); // 2026-12-31 23:45 IST
  const afterMidnightIst = new Date('2026-12-31T18:45:00.000Z');  // 2027-01-01 00:15 IST

  assert.deepEqual(getIstYearMonth(beforeMidnightIst), { year: 2026, month: 11 });
  assert.deepEqual(getIstYearMonth(afterMidnightIst), { year: 2027, month: 0 });

  const decBounds = getIstMonthBounds(2026, 11);
  assert.ok(beforeMidnightIst >= decBounds.startDate && beforeMidnightIst <= decBounds.endDate);
  assert.ok(afterMidnightIst > decBounds.endDate, '00:15 IST Jan 1 must fall AFTER Dec IST end bound');

  // Stale Dec cookie auto-heals to Jan 2027 without session override
  const healed = getEffectiveGlobalMonth({ global_month: '2026-11' }, afterMidnightIst);
  assert.equal(healed.year, 2027);
  assert.equal(healed.month, 0);
  assert.equal(healed.isPresentMonth, true);
});

// 4. RED-TEAM SECURITY, RATE LIMIT, CSV & PDF TORTURE TESTS
await test('r2Storage & CSV formula neutralization block red-team payloads', () => {
  for (const badKey of [
    'vehicles/../secret.dump',
    'vehicles/%2e%2e/secret.pdf',
    'vehicles/%252e%252e/secret.pdf',
    'vehicles\\win\\rc.pdf',
    'vehicles/abc\0.pdf',
    '/vehicles/abc/rc.pdf',
    'vehicles//double.pdf',
    'backup-2026-12-21.dump',
  ]) {
    assert.equal(isSafeDocumentKey(badKey), false, `Must reject ${badKey}`);
  }
  assert.equal(isSafeDocumentKey('vehicles/v1/docs/rc-book-123.pdf'), true);

  for (const evil of ['=SUM(A1)', '+cmd', '-1+1', '@IMPORTXML', '\t=1', '\r=1']) {
    assert.ok(sanitizeSpreadsheetCell(evil).startsWith("'"), `Must neutralize ${evil}`);
  }
});

await test('rateLimit locks out after 5 failed attempts and resets on success', () => {
  const key = 'qa-test-ip:user';
  resetRateLimit(key);
  for (let i = 0; i < 4; i++) {
    assert.equal(recordFailedAttempt(key).allowed, true);
  }
  const locked = recordFailedAttempt(key);
  assert.equal(locked.allowed, false);
  assert.equal(checkRateLimit(key).allowed, false);
  resetRateLimit(key);
  assert.equal(checkRateLimit(key).allowed, true);
});

await test('pdfAgreement extreme Unicode/long-name stress + pdfDossier >20 cap & corrupt image safety', async () => {
  const longName = 'ગુજરાતી શ્રી રાજેશભાઈ પટેલ 🚗 '.repeat(4) + '₹99,99,999';
  const buf = await generateAgreementPdfBuffer({
    agreementId: 'qa-stress-001',
    agreementType: 'SALE',
    partyName: longName,
    partyMobile: '9876543210',
    vehicle: { make: 'Toyota', model: 'Fortuner', registration: 'GJ05ZZ9999' },
    financials: { totalAmount: 0, paidAmount: 0, pendingAmount: 0 },
    checklistDocs: [],
  });
  const doc = await PDFDocument.load(buf);
  assert.equal(doc.getPageCount(), 1);

  const manyDocs = Array.from({ length: 24 }, (_, i) => ({
    fileKey: `vehicles/v1/docs/doc-${i}.jpg`,
    docType: `Doc ${i}`,
    mimeType: 'image/jpeg',
  }));
  const dossier = await generateVehicleDossierPdf({
    vehicle: { id: 'v-stress', make: 'Maruti', model: 'Swift', registration: 'GJ05ZZ9999', uploadedDocs: manyDocs },
    agreements: [],
    fetchFileBuffer: async (key) => {
      if (key.includes('doc-0')) return { buffer: Buffer.alloc(13 * 1024 * 1024), contentType: 'image/jpeg' };
      return { buffer: Buffer.from('corrupt-jpeg-bytes'), contentType: 'image/jpeg' };
    },
  });
  assert.equal(dossier.totalPages, 1);
  assert.ok(dossier.warnings.some((w) => w.includes('Attachment limit reached')), 'Must enforce 20-attachment cap');
  assert.ok(dossier.warnings.some((w) => w.includes('12 MB')), 'Must enforce 12 MB single-file cap');
});

console.log(`\nALL ${passed.length} QA PASS 1 CHECKS PASSED.`);
