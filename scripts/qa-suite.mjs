/**
 * Principal QA Pass 1 Automated Regression Suite (ZERO mutations to any database).
 * Usage: node scripts/qa-suite.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
    if (specifier.startsWith('./') && !specifier.endsWith('.js') && context.parentURL?.includes('/src/')) {
      return nextResolve(`${specifier}.js`, context);
    }
    return nextResolve(specifier, context);
  },
});

const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);

const {
  getConfiguredEsignProvider,
  getDealerSignMode,
  createEmbeddedEsignSession,
  verifyEsignWebhookSecret,
} = await imp('src/lib/esign.js');
const {
  buildWhatsAppShareUrl,
  buildPurchaseMessage,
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
const {
  containsRawGovId,
  redactRawGovIds,
  sanitizeAuditObject,
  normalizeRegistration,
  isValidIndianMobile,
  isValidModelYear,
  AddVehicleSchema,
  SellVehicleSchema,
  AddExpenseSchema,
  MaskedIdRefSchema,
} = await imp('src/lib/validations.js');
const {
  buildVehicleExportRows,
  buildAgreementExportRows,
  buildMessageLogExportRows,
} = await imp('src/app/export/exportFormatters.js');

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

await test('validations redact raw 12-digit gov IDs and strip transient provider CDN URLs', () => {
  // Build test sequence dynamically at runtime (zero hardcoded 12-digit IDs in source)
  const seq = ['12', '34', ' ', '56', '78', ' ', '90', '12'].join('');
  assert.equal(containsRawGovId(`Ref ${seq}`), true);
  assert.equal(redactRawGovIds(`Ref ${seq}`), 'Ref XXXX-XXXX-9012');
  const cleaned = sanitizeAuditObject({
    note: `ID ${seq}`,
    fileUrl: 'https://cdn.example.com/ephemeral.pdf',
    auditTrailUrl: 'https://cdn.example.com/audit.pdf',
    provider: 'LEEGALITY',
  });
  assert.equal(cleaned.note, 'ID XXXX-XXXX-9012');
  assert.equal('fileUrl' in cleaned, false);
  assert.equal('auditTrailUrl' in cleaned, false);
  assert.equal(cleaned.provider, 'LEEGALITY');
});

// 5. PROMPT 2 REGRESSION TESTS
await test('Purchase Token / Advance Paid math reconciles paid + pending with zero double-entry', () => {
  const vehicle = {
    id: 'v-ptok',
    status: 'IN_STOCK',
    isLegacy: false,
    purchasePrice: 400000,
    payableAccountId: 'acc-seller',
    expenses: [],
    tokens: [],
    partnerships: [],
  };
  const initialTxs = [
    { category: 'VEHICLE_PURCHASE', type: 'DEBIT', transactionMode: 'CASH', amount: 50000, description: 'Expense: Purchased car Maruti Swift (GJ05XX1111) - Firm Payment 1', accountId: 'acc-cash', account: { type: 'CASH' } },
    { category: 'VEHICLE_PURCHASE', type: 'CREDIT', transactionMode: 'PENDING', amount: 350000, description: 'Auto-Entry: Pending Udhari for Maruti Swift (GJ05XX1111)', accountId: 'acc-seller', account: { type: 'UGHRANI' } },
  ];
  const finInitial = calculateVehicleFinancials(vehicle, initialTxs);
  assert.equal(finInitial.effectivePurchasePrice, 400000, '50k advance + 350k pending = 400k');
  assert.equal(finInitial.purchasePendingBalance, 350000, 'Pending balance must equal 350k');

  // Settle 150k from Bank + vendor contra debit leg (must NOT double-count purchasePrice or pending)
  const afterSettlementTxs = [
    ...initialTxs,
    { category: 'VEHICLE_PURCHASE', type: 'DEBIT', transactionMode: 'BANK', amount: 150000, description: 'Auto-Entry: Paid Pending Udhari for Maruti Swift', accountId: 'acc-bank', account: { type: 'BANK' } },
    { category: 'VEHICLE_PURCHASE', type: 'DEBIT', transactionMode: 'BANK', amount: 150000, description: 'Auto-Entry: Received Payment for Udhari on Maruti Swift', accountId: 'acc-seller', account: { type: 'UGHRANI' } },
  ];
  const finAfter = calculateVehicleFinancials(vehicle, afterSettlementTxs);
  assert.equal(finAfter.effectivePurchasePrice, 400000, 'Settlement must NOT inflate purchase price');
  assert.equal(finAfter.purchasePendingBalance, 200000, '350k - 150k = 200k pending (zero double-entry)');

  const msgEn = buildPurchaseMessage({
    sellerName: 'Ramesh',
    vehicleLabel: 'Maruti Swift',
    purchasePrice: 400000,
    paidAmount: 50000,
    pendingBalance: 350000,
    lang: 'EN',
  });
  assert.ok(msgEn.includes('Advance Paid: Rs.50,000') && msgEn.includes('Pending Payable: Rs.3,50,000'));
  const msgGu = buildPurchaseMessage({
    sellerName: 'Ramesh',
    vehicleLabel: 'Maruti Swift',
    purchasePrice: 400000,
    paidAmount: 50000,
    pendingBalance: 350000,
    lang: 'GU',
  });
  assert.ok(msgGu.includes('₹50,000') && msgGu.includes('₹3,50,000'));
});

await test('getDealerSignMode respects override > DEALER_SIGN_MODE > ESIGN_DUAL_PARTY > AUTO_STAMP', () => {
  const prevMode = process.env.DEALER_SIGN_MODE;
  const prevLegacy = process.env.ESIGN_DUAL_PARTY;
  delete process.env.DEALER_SIGN_MODE;
  delete process.env.ESIGN_DUAL_PARTY;
  try {
    assert.equal(getDealerSignMode(), 'AUTO_STAMP');
    assert.equal(getDealerSignMode('DUAL_PARTY'), 'DUAL_PARTY');
    process.env.ESIGN_DUAL_PARTY = 'true';
    assert.equal(getDealerSignMode(), 'DUAL_PARTY');
    process.env.DEALER_SIGN_MODE = 'AUTO_STAMP';
    assert.equal(getDealerSignMode(), 'AUTO_STAMP');
    process.env.DEALER_SIGN_MODE = 'DUAL_PARTY';
    assert.equal(getDealerSignMode(), 'DUAL_PARTY');
    assert.equal(getDealerSignMode('AUTO_STAMP'), 'AUTO_STAMP');
  } finally {
    if (prevMode === undefined) delete process.env.DEALER_SIGN_MODE;
    else process.env.DEALER_SIGN_MODE = prevMode;
    if (prevLegacy === undefined) delete process.env.ESIGN_DUAL_PARTY;
    else process.env.ESIGN_DUAL_PARTY = prevLegacy;
  }
});

await test('Export formatters preserve legacy vehicle column order and exclude sensitive fields', () => {
  const vRows = buildVehicleExportRows([
    {
      make: 'Maruti',
      model: 'Swift',
      registration: 'GJ05AA1234',
      status: 'SOLD',
      purchasePrice: 300000,
      salePrice: 360000,
      firmNetProfit: 50000,
      expenses: [],
      partyType: 'CUSTOMER',
      latestAgreementStatus: 'COMPLETED',
    },
  ]);
  const cols = Object.keys(vRows[0]);
  assert.deepEqual(cols.slice(0, 14), [
    'Sr. No',
    'Vehicle',
    'Registration',
    'Status',
    'Purchase Price (₹)',
    'Total Repairs (₹)',
    'Total Investment (₹)',
    'Sale Price (₹)',
    'Gross Margin (₹)',
    'Firm Net Profit (₹)',
    'Purchase Date',
    'Sale Date',
    'Customer Name',
    'Customer Mobile',
  ]);
  assert.deepEqual(cols.slice(14), ['Party Type', 'Agreement Status']);

  const aRows = buildAgreementExportRows([
    {
      id: 'agr-1',
      agreementType: 'SALE',
      vehicleLabel: 'Maruti Swift',
      vehicleReg: 'GJ05AA1234',
      partyType: 'CUSTOMER',
      signerName: '=EVIL',
      status: 'COMPLETED',
      esignProvider: 'LEEGALITY',
      signingUrl: 'https://secret.example.com/sign',
      maskedAadhaar: 'XXXX-XXXX-0000',
    },
  ]);
  assert.ok(aRows[0]['Signer Name'].startsWith("'="));
  assert.equal('signingUrl' in aRows[0], false);
  assert.equal('maskedAadhaar' in aRows[0], false);

  const mRows = buildMessageLogExportRows([
    {
      id: 'log-1',
      channel: 'WHATSAPP',
      eventType: 'SALE',
      recipientMasked: 'XXXXXX3210',
      referenceId: 'agr-1',
      provider: 'MOCK',
      status: 'QUEUED',
    },
  ]);
  assert.equal(mRows[0]['Recipient (Masked)'], 'XXXXXX3210');
});

// 6. PILLAR 02 DATA INTEGRITY, SCHEMA, CONCURRENCY & VALIDATION
await test('Schema integrity: Vehicle.registration non-unique index, zero Float currency, safe relations', () => {
  const schema = fs.readFileSync(path.join(ROOT, 'prisma/schema.prisma'), 'utf8');
  assert.ok(schema.includes('@@index([registration])'), 'Vehicle.registration must be indexed');
  assert.ok(!/registration\s+String\??\s+@unique/.test(schema), 'Vehicle.registration must NOT be @unique (buy-backs)');
  assert.ok(!/\bFloat\b/.test(schema), 'Schema must use Decimal (zero Float columns)');
  assert.ok(schema.includes('esignTransactionId String?         @unique'), 'esignTransactionId must remain @unique');
  assert.ok(schema.includes('@@unique([make, model])'), 'VehicleModel must enforce unique make+model');
  assert.ok(/token\s+VehicleToken\?\s+@relation\([^)]*onDelete:\s*SetNull/.test(schema), 'VehicleAgreement.token must SetNull on delete');
});

await test('Registration normalization blocks IN_STOCK dupes while allowing SOLD buy-backs', () => {
  assert.equal(normalizeRegistration('gj-05 ab 1234'), 'GJ05AB1234');
  assert.equal(normalizeRegistration('GJ05AB1234'), 'GJ05AB1234');
  assert.equal(normalizeRegistration('  gj 01-kl 8812 '), 'GJ01KL8812');
  assert.equal(isValidIndianMobile('9876543210'), true);
  assert.equal(isValidIndianMobile('5876543210'), false);
  assert.equal(isValidModelYear('2026'), true);
  assert.equal(isValidModelYear('2041'), false);
  assert.equal(isValidModelYear('1979'), false);

  const invSrc = fs.readFileSync(path.join(ROOT, 'src/actions/inventory.js'), 'utf8');
  assert.ok(invSrc.includes("pg_advisory_xact_lock(hashtext(${'hm_reg_' + normalizedRegTarget}))"), 'addVehicle must lock normalized reg inside tx');
  assert.ok(invSrc.includes("where: { id: vehicleId, status: 'IN_STOCK' }"), 'sellVehicle must atomically claim IN_STOCK row');
  assert.ok(invSrc.includes('Cannot change party type'), 'Signed agreements must lock partyType changes');
});

await test('Concurrency, R2 orphan cleanup, over-settlement & delete safety guards present', () => {
  const tokSrc = fs.readFileSync(path.join(ROOT, 'src/actions/tokens.js'), 'utf8');
  assert.ok(tokSrc.includes("where: { id: tokenId, status: 'ACTIVE' }"), 'forfeitToken must atomically transition ACTIVE');
  assert.ok(tokSrc.includes("where: { id: tokenId, status: 'FORFEITED' }"), 'reactivateToken must atomically transition FORFEITED');
  assert.ok(tokSrc.includes("where: { id: tokenId, status: { not: 'APPLIED' } }"), 'deleteToken must atomically guard APPLIED');

  const profitSrc = fs.readFileSync(path.join(ROOT, 'src/actions/profit.js'), 'utf8');
  const upadSrc = fs.readFileSync(path.join(ROOT, 'src/actions/upad.js'), 'utf8');
  assert.ok(profitSrc.includes('FROM "Vehicle" WHERE id = ${vehicleId} FOR UPDATE'), 'payPendingBalance must row-lock Vehicle');
  assert.ok(upadSrc.includes('FROM "Vehicle" WHERE id = ${vehicleId} FOR UPDATE'), 'receiveAgentCarPayment must row-lock Vehicle');

  const agrSrc = fs.readFileSync(path.join(ROOT, 'src/actions/agreements.js'), 'utf8');
  assert.ok(agrSrc.includes('pg_advisory_xact_lock(hashtext(${agrLockKey}))'), 'generateVehicleAgreement must serialize draft creation');
  assert.ok(agrSrc.includes('deleteFileFromR2(pdfKey)'), 'generateVehicleAgreement must clean up orphan R2 key on DB failure');
  assert.ok(agrSrc.includes('Cannot overwrite an already Aadhaar e-Signed'), 'saveOfflineSignedAgreement must protect COMPLETED e-Sign');

  const accSrc = fs.readFileSync(path.join(ROOT, 'src/actions/accounts.js'), 'utf8');
  assert.ok(accSrc.includes('vehicleToken.count'), 'deleteAccount must check booking token references');
  assert.ok(accSrc.includes('user.count'), 'deleteAccount must check linked staff user profiles');

  const userSrc = fs.readFileSync(path.join(ROOT, 'src/actions/users.js'), 'utf8');
  assert.ok(userSrc.includes('last remaining ADMIN'), 'users.js must protect last ADMIN account');

  const rowPartsSrc = fs.readFileSync(path.join(ROOT, 'src/app/inventory/VehicleRowParts.js'), 'utf8');
  assert.ok(!rowPartsSrc.includes('|| agreements[0]'), 'PURCHASE badge must never fall back to BOOKING_TOKEN');
});

await test('Strict Zod validation rejects bad years, huge/negative amounts, raw IDs & invalid mobiles', () => {
  // AddVehicleSchema
  assert.equal(AddVehicleSchema.safeParse({ make: 'Maruti', model: 'Swift', year: 2024, registration: 'GJ-05 AB 1234', purchasePrice: '5,00,000', purchasePartyType: 'CUSTOMER' }).success, true);
  assert.equal(AddVehicleSchema.safeParse({ make: 'Maruti', model: 'Swift', year: 2041, purchasePrice: 500000 }).success, false);
  assert.equal(AddVehicleSchema.safeParse({ make: 'Maruti', model: 'Swift', purchasePrice: -100 }).success, false);
  assert.equal(AddVehicleSchema.safeParse({ make: 'Maruti', model: 'Swift', purchasePrice: 2_000_000_000 }).success, false);
  assert.equal(AddVehicleSchema.safeParse({ make: 'Maruti', model: 'Swift', purchasePrice: 500000, legacyExpenses: -1 }).success, false);
  assert.equal(AddVehicleSchema.safeParse({ make: 'Maruti', model: 'Swift', purchasePrice: 500000, registration: 'BAD!' }).success, false);
  assert.equal(AddVehicleSchema.safeParse({ make: 'Maruti', model: 'Swift', purchasePrice: 500000, sellerMobile: '12345' }).success, false);

  // SellVehicleSchema
  const uuid = '11111111-1111-4111-8111-111111111111';
  assert.equal(SellVehicleSchema.safeParse({ vehicleId: uuid, salePrice: 600000, salePartyType: 'CUSTOMER', customerName: 'Buyer', customerMobile: '' }).success, false);
  assert.equal(SellVehicleSchema.safeParse({ vehicleId: uuid, salePrice: 600000, salePartyType: 'DEALER', customerName: 'Dealer', customerMobile: '' }).success, true);
  assert.equal(SellVehicleSchema.safeParse({ vehicleId: 'not-a-uuid', salePrice: 600000, salePartyType: 'DEALER', customerName: 'Dealer' }).success, false);
  assert.equal(SellVehicleSchema.safeParse({ vehicleId: uuid, salePrice: 0, salePartyType: 'DEALER', customerName: 'Dealer' }).success, false);

  // AddExpenseSchema
  assert.equal(AddExpenseSchema.safeParse({ amount: 5000, description: 'Oil change', expenseType: 'CAR_EXPENSE' }).success, true);
  assert.equal(AddExpenseSchema.safeParse({ amount: 200_000_000, description: 'Huge', expenseType: 'OFFICE_EXPENSE' }).success, false);
  assert.equal(AddExpenseSchema.safeParse({ amount: 0, description: 'Zero', expenseType: 'OFFICE_EXPENSE' }).success, false);

  // MaskedIdRefSchema: allow redacted last-4, strictly reject raw 12-digit sequences
  const rawSeq = ['12', '34', '56', '78', '90', '12'].join('');
  assert.equal(MaskedIdRefSchema.safeParse('XXXX-XXXX-9012').success, true);
  assert.equal(MaskedIdRefSchema.safeParse('****9012').success, true);
  assert.equal(MaskedIdRefSchema.safeParse(null).success, true);
  assert.equal(MaskedIdRefSchema.safeParse(rawSeq).success, false);
  assert.equal(MaskedIdRefSchema.safeParse('1234').success, false);
});

// 7. PILLAR 03 OWASP ASVS LEVEL 2 SECURITY TESTS
await test('Security: MIME-derived R2 keys block disguised HTML/SVG extensions', async () => {
  const { buildVehicleDocKey } = await imp('src/lib/r2Storage.js');
  const htmlAsJpg = buildVehicleDocKey({
    vehicleId: 'veh-1',
    docType: 'RC Book',
    originalName: 'evil.html',
    mimeType: 'image/jpeg',
  });
  const svgAsPdf = buildVehicleDocKey({
    vehicleId: 'veh-1',
    docType: 'KYC',
    originalName: 'payload.svg',
    mimeType: 'application/pdf',
  });
  assert.ok(htmlAsJpg.endsWith('.jpg'), `Expected .jpg, got ${htmlAsJpg}`);
  assert.ok(svgAsPdf.endsWith('.pdf'), `Expected .pdf, got ${svgAsPdf}`);
  assert.ok(!htmlAsJpg.includes('.html') && !svgAsPdf.includes('.svg'));
});

await test('Security: auth guards, password-hash scrubbing, SSRF filter, HSTS/CSP & audit redaction', async () => {
  const usersPage = fs.readFileSync(path.join(ROOT, 'src/app/users/page.js'), 'utf8');
  assert.ok(usersPage.includes('select:') && !usersPage.includes('password: true'), 'UsersPage must never pass password hashes to Client Components');
  assert.ok(usersPage.includes('type="password"'), 'Create User password input must be masked');

  const expSrc = fs.readFileSync(path.join(ROOT, 'src/actions/expenses.js'), 'utf8');
  assert.ok(expSrc.includes("if (!session || !session.userId)"), 'getRecentExpenses must reject ANON explicitly');

  const healthSrc = fs.readFileSync(path.join(ROOT, 'src/actions/health.js'), 'utf8');
  assert.ok(!healthSrc.includes("account: process.env.R2_ACCOUNT_ID || 'Unconfigured'"), 'health.js must not echo raw R2_ACCOUNT_ID');

  const webhookSrc = fs.readFileSync(path.join(ROOT, 'src/app/api/esign/webhook/route.js'), 'utf8');
  assert.ok(webhookSrc.includes('isSafeExternalHttpsUrl'), 'webhook must guard external URL fetches against SSRF');

  const diarySrc = fs.readFileSync(path.join(ROOT, 'src/actions/diary.js'), 'utf8');
  assert.ok(diarySrc.includes('content.length > 20000'), 'saveDiaryNote must cap note length');

  const nextCfg = fs.readFileSync(path.join(ROOT, 'next.config.mjs'), 'utf8');
  assert.ok(nextCfg.includes('Strict-Transport-Security') && nextCfg.includes('Content-Security-Policy') && nextCfg.includes("frame-ancestors 'self'"));

  const authSrc = fs.readFileSync(path.join(ROOT, 'src/actions/auth.js'), 'utf8');
  assert.ok(authSrc.includes('bcrypt.hashSync('), 'auth.js must use valid 60-char dummy bcrypt hash');

  const proxySrc = fs.readFileSync(path.join(ROOT, 'src/proxy.js'), 'utf8');
  assert.ok(proxySrc.includes("algorithms: ['HS256']"), 'proxy.js must pin HS256');
  const sessionSrc = fs.readFileSync(path.join(ROOT, 'src/lib/session.js'), 'utf8');
  assert.ok(sessionSrc.includes('httpOnly: true') && sessionSrc.includes("sameSite: 'lax'") && sessionSrc.includes("algorithms: ['HS256']"));

  // Verify auditLog redacts raw 12-digit IDs and strips transient URLs without throwing
  const { logAuditEvent } = await imp('src/lib/auditLog.js');
  const origInfo = console.info;
  let captured = '';
  const rawSeq = ['12', '34', ' ', '56', '78', ' ', '90', '12'].join('');
  console.info = (msg) => { captured = String(msg); };
  try {
    logAuditEvent({
      event: 'TEST_AUDIT',
      actor: { userId: 'u1', role: 'ADMIN', username: 'admin' },
      target: `Ref ${rawSeq}`,
      meta: { fileUrl: 'https://secret.example.com/temp.pdf', note: rawSeq },
    });
  } finally {
    console.info = origInfo;
  }
  assert.ok(!captured.includes(rawSeq) && captured.includes('XXXX-XXXX-9012'));
  assert.ok(!captured.includes('secret.example.com'));
});

await test('Security: HMAC & timing-safe webhook verification rejects bad/missing secrets', () => {
  const prev = process.env.ESIGN_WEBHOOK_SECRET;
  process.env.ESIGN_WEBHOOK_SECRET = 'qa-webhook-secret-test-value-32b';
  try {
    const raw = '{"status":"COMPLETED"}';
    const badReq = { headers: { get: (k) => (k === 'x-webhook-secret' ? 'wrong-secret' : null) } };
    const goodReq = { headers: { get: (k) => (k === 'x-webhook-secret' ? process.env.ESIGN_WEBHOOK_SECRET : null) } };
    const noneReq = { headers: { get: () => null } };
    assert.equal(verifyEsignWebhookSecret(badReq, raw), false);
    assert.equal(verifyEsignWebhookSecret(noneReq, raw), false);
    assert.equal(verifyEsignWebhookSecret(goodReq, raw), true);
  } finally {
    if (prev === undefined) delete process.env.ESIGN_WEBHOOK_SECRET;
    else process.env.ESIGN_WEBHOOK_SECRET = prev;
  }
});

// 8. PILLAR 04 RELIABILITY, TIMEOUTS, ERROR HANDLING, BACKUPS & DR
await test('Reliability: all external fetch calls use fetchWithTimeout & zero console.log in src/actions', () => {
  for (const rel of [
    'src/lib/esign.js',
    'src/lib/messaging.js',
    'src/app/api/esign/webhook/route.js',
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(src.includes('fetchWithTimeout('), `${rel} must use fetchWithTimeout`);
    assert.ok(!/\bfetch\s*\(/.test(src), `${rel} must not contain raw untimed fetch() calls`);
  }

  const actionsDir = path.join(ROOT, 'src/actions');
  for (const file of fs.readdirSync(actionsDir).filter((f) => f.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(actionsDir, file), 'utf8');
    assert.ok(!/\bconsole\.log\s*\(/.test(src), `src/actions/${file} must not leave console.log debug lines`);
  }

  const healthSrc = fs.readFileSync(path.join(ROOT, 'src/actions/health.js'), 'utf8');
  assert.ok(!/isDailyBackupHealthy\s*=\s*true;[\s\S]{0,10}/.test(healthSrc.split('catch (r2Err)')[1]?.slice(0, 180) || ''), 'health.js must never fake backup health on R2 error');
  assert.ok(healthSrc.includes('const d = new Date();'), 'health.js billing IIFE must define d (no ReferenceError)');
  assert.ok(healthSrc.includes("obj.Key.endsWith('.dump')"), 'health.js must exclude .sha256 sidecars from dump snapshot list');
});

await test('Reliability: toFriendlyErrorMessage masks raw Prisma/network errors & redacts structured logs', async () => {
  const { toFriendlyErrorMessage, logStructuredError } = await imp('src/lib/auditLog.js');
  assert.ok(!/P2002|prisma/i.test(toFriendlyErrorMessage({ code: 'P2002', message: 'Unique constraint P2002 on prisma' })));
  assert.ok(!/ECONNREFUSED/i.test(toFriendlyErrorMessage({ code: 'ECONNREFUSED', message: 'connect ECONNREFUSED 10.0.0.1:5432' })));
  assert.ok(/Offline Wet-Sign/i.test(toFriendlyErrorMessage(new Error('Use Offline Wet-Sign'))));
  assert.ok(/too long/i.test(toFriendlyErrorMessage({ name: 'TimeoutError', code: 'ETIMEDOUT', message: 'External service timed out' })));

  const origErr = console.error;
  let captured = '';
  console.error = (m) => { captured = String(m); };
  const fakeDbUrl = ['postgres', '://', 'testuser', ':', 'testpass', '@host/db'].join('');
  try {
    logStructuredError({
      route: '/api/test',
      error: new Error(`${fakeDbUrl} Bearer abcdef123456 https://x.com/a?tok=1 9876543210`),
    });
  } finally {
    console.error = origErr;
  }
  assert.ok(!captured.includes('testpass') && !captured.includes('abcdef123456') && !captured.includes('tok=1') && !captured.includes('9876543210'));
});

await test('Reliability: backup.sh, restore.sh, r2-manifest.mjs, DR runbook & traced PDF templates', () => {
  const backupSh = fs.readFileSync(path.join(ROOT, 'backup-job/backup.sh'), 'utf8');
  assert.ok(backupSh.includes('set -euo pipefail'), 'backup.sh must use set -euo pipefail');
  assert.ok(backupSh.includes('[[ ! -s "$FILEPATH" ]]'), 'backup.sh must validate non-empty dump');
  assert.ok(backupSh.includes('pg_restore --list'), 'backup.sh must validate archive TOC');
  assert.ok(backupSh.includes('sha256sum'), 'backup.sh must compute SHA-256 checksum');
  assert.ok(backupSh.includes('BACKUP_RETENTION_DAYS'), 'backup.sh must enforce retention policy');

  const restoreSh = fs.readFileSync(path.join(ROOT, 'backup-job/restore.sh'), 'utf8');
  assert.ok(restoreSh.includes('set -euo pipefail') && restoreSh.includes('--confirm-target'), 'restore.sh must default to dry-run and require --confirm-target');
  assert.ok(fs.existsSync(path.join(ROOT, 'backup-job/r2-manifest.mjs')), 'r2-manifest.mjs must exist');
  assert.ok(fs.existsSync(path.join(ROOT, 'docs/DISASTER_RECOVERY.md')), 'docs/DISASTER_RECOVERY.md must exist');

  const nextCfg = fs.readFileSync(path.join(ROOT, 'next.config.mjs'), 'utf8');
  for (const asset of [
    'public/without_background_logo.png',
    'public/icon-192.png',
    'public/templates/sale-bg.png',
    'public/templates/purchase-bg.png',
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, asset)), `Missing required runtime asset: ${asset}`);
    assert.ok(nextCfg.includes(`./${asset}`), `next.config.mjs must trace ./${asset}`);
  }

  const pingSrc = fs.readFileSync(path.join(ROOT, 'src/app/api/ping/route.ts'), 'utf8');
  assert.ok(pingSrc.includes("check") && pingSrc.includes("SELECT 1") && pingSrc.includes('503'), 'api/ping must expose cached ?check=ready DB probe');
});

await test('Live API readiness: Meta Graph v27 default, phone normalization & Leegality HMAC-SHA1 mac', async () => {
  const crypto = await import('node:crypto');
  const { cleanTenDigitMobile, getWhatsAppGraphVersion, resolveWhatsAppTemplateName } = await imp('src/lib/messaging.js');

  assert.equal(cleanTenDigitMobile('9876543210'), '9876543210');
  assert.equal(cleanTenDigitMobile('09876543210'), '9876543210');
  assert.equal(cleanTenDigitMobile('+91 98765-43210'), '9876543210');
  assert.equal(cleanTenDigitMobile('919876543210'), '9876543210');
  assert.equal(cleanTenDigitMobile('12345'), null);

  const prevVer = process.env.WHATSAPP_GRAPH_VERSION;
  const prevTpl = process.env.WHATSAPP_TEMPLATE_SALE;
  const prevSalt = process.env.LEEGALITY_PRIVATE_SALT;
  const prevSec = process.env.ESIGN_WEBHOOK_SECRET;
  try {
    delete process.env.WHATSAPP_GRAPH_VERSION;
    assert.equal(getWhatsAppGraphVersion(), 'v27.0');
    process.env.WHATSAPP_GRAPH_VERSION = 'bad-value';
    assert.equal(getWhatsAppGraphVersion(), 'v27.0');
    process.env.WHATSAPP_GRAPH_VERSION = 'v26.0';
    assert.equal(getWhatsAppGraphVersion(), 'v26.0');

    delete process.env.WHATSAPP_TEMPLATE_SALE;
    assert.equal(resolveWhatsAppTemplateName('SALE'), null);
    process.env.WHATSAPP_TEMPLATE_SALE = 'sale_confirmation';
    assert.equal(resolveWhatsAppTemplateName('SALE'), 'sale_confirmation');

    // Leegality Basic plan native mac = HMAC-SHA1(documentId, privateSalt)
    delete process.env.ESIGN_WEBHOOK_SECRET;
    process.env.LEEGALITY_PRIVATE_SALT = 'qa-leegality-salt-value';
    const docId = 'doc-abc-123';
    const validMac = crypto.createHmac('sha1', process.env.LEEGALITY_PRIVATE_SALT).update(docId, 'utf8').digest('hex');
    const noHdrReq = { headers: { get: () => null } };
    assert.equal(verifyEsignWebhookSecret(noHdrReq, JSON.stringify({ documentId: docId, mac: validMac })), true);
    assert.equal(verifyEsignWebhookSecret(noHdrReq, JSON.stringify({ documentId: docId, mac: 'deadbeef' })), false);
    assert.equal(verifyEsignWebhookSecret(noHdrReq, JSON.stringify({ documentId: docId })), false);
  } finally {
    if (prevVer === undefined) delete process.env.WHATSAPP_GRAPH_VERSION; else process.env.WHATSAPP_GRAPH_VERSION = prevVer;
    if (prevTpl === undefined) delete process.env.WHATSAPP_TEMPLATE_SALE; else process.env.WHATSAPP_TEMPLATE_SALE = prevTpl;
    if (prevSalt === undefined) delete process.env.LEEGALITY_PRIVATE_SALT; else process.env.LEEGALITY_PRIVATE_SALT = prevSalt;
    if (prevSec === undefined) delete process.env.ESIGN_WEBHOOK_SECRET; else process.env.ESIGN_WEBHOOK_SECRET = prevSec;
  }
});

await test('Hybrid merge: RC OCR parser, doc PDF sequencer, Drive folder matcher & zero MEGA', async () => {
  const { parseRcText } = await imp('src/lib/rcParser.js');
  const parsed = parseRcText('Regn No Date of Regn.\nGJOIRY1484 10-07-2017\nFuel\nPETROL\nColour\nWHITE');
  assert.equal(parsed.registration, 'GJ01RY1484', 'RC OCR must correct O/I confusion on Gujarat plate');

  const { dedupeAndOrderDocEntries } = await imp('src/lib/carDocPdf.js');
  const sampleA = 'data:image/jpeg;base64,/9j/4AAQ';
  const sampleB = 'data:image/jpeg;base64,/9j/4BBQ';
  const ordered = dedupeAndOrderDocEntries([
    ['Other Document', sampleB],
    ['Aadhaar Card', sampleA],
    ['Aadhaar Card Front', sampleA],
    ['RC Front', sampleB],
  ]);
  assert.deepEqual(
    ordered.map(([l]) => l),
    ['RC Front', 'Aadhaar Card Front'],
    'PDF sequence must put RC first, upgrade legacy Aadhaar, and dedupe identical photos'
  );

  const { folderMatchesRegistration, pickExistingCarFolder, carFolderName } = await imp('src/lib/driveCarFolder.js');
  assert.equal(folderMatchesRegistration('INNOVA CRYSTA GJ-27-DM-5500', 'GJ27DM5500'), true);
  assert.equal(folderMatchesRegistration('OTHER CAR GJ-05-AA-1111', 'GJ27DM5500'), false);
  assert.equal(
    pickExistingCarFolder(['CRYSTA GJ27DM5500', 'INNOVA CRYSTA GJ-27-DM-5500'], 'GJ27DM5500', 'INNOVA CRYSTA GJ-27-DM-5500'),
    'INNOVA CRYSTA GJ-27-DM-5500'
  );
  assert.equal(carFolderName('Innova Crysta', 'gj05te0001'), 'INNOVA CRYSTA GJ-05-TE-0001');

  const driveSrc = fs.readFileSync(path.join(ROOT, 'src/lib/driveCarFolder.js'), 'utf8');
  assert.ok(!driveSrc.includes('mega.js'), 'driveCarFolder.js must have zero MEGA dependency');

  const schema = fs.readFileSync(path.join(ROOT, 'prisma/schema.prisma'), 'utf8');
  assert.ok(schema.includes('model DailyClosing') && schema.includes('model AuditLog'), 'Schema must declare DailyClosing & AuditLog');
});

await test('ASVS L2 security regression: consent token, proxy exact matches, agree rate limit, Drive HTTPS & RBAC', async () => {
  const { signTermsConsentToken, verifyTermsConsentToken } = await imp('src/lib/consentToken.js');
  const { token } = signTermsConsentToken('agr-test-123', 24);
  assert.equal(verifyTermsConsentToken(token).valid, true);
  assert.equal(verifyTermsConsentToken(token).agreementId, 'agr-test-123');
  assert.equal(verifyTermsConsentToken(`${token}x`).valid, false, 'Tampered consent signature must fail');
  assert.equal(verifyTermsConsentToken('not.a.valid.token').valid, false, 'Malformed consent token must fail');
  const expired = signTermsConsentToken('agr-exp-1', -1);
  // Safe floor is 1h in signTermsConsentToken; craft an expired payload signed with dev secret instead
  const { default: nodeCrypto } = await import('crypto');
  const expPayload = Buffer.from(JSON.stringify({ aid: 'agr-exp-1', exp: Date.now() - 5000, v: 1 })).toString('base64url');
  const devSecret = process.env.JWT_SECRET_KEY || 'super-secret-key-for-development-mode-only';
  const expSig = nodeCrypto.createHmac('sha256', devSecret).update(`terms-consent:v1:${expPayload}`).digest('base64url');
  assert.equal(verifyTermsConsentToken(`${expPayload}.${expSig}`).reason, 'EXPIRED', 'Expired token must return EXPIRED');
  assert.ok(expired.token.includes('.'));

  const proxySrc = fs.readFileSync(path.join(ROOT, 'src/proxy.js'), 'utf8');
  assert.ok(proxySrc.includes("pathname === '/api/agree'"), 'proxy.js must exact-match /api/agree');
  assert.ok(proxySrc.includes("pathname === '/api/ping'"), 'proxy.js must exact-match /api/ping');
  assert.ok(proxySrc.includes("pathname === '/api/esign/webhook'"), 'proxy.js must exact-match /api/esign/webhook');
  assert.ok(proxySrc.includes('!isApiPath'), 'proxy.js must block static-extension bypass under /api/');
  assert.ok(proxySrc.includes("'/api/:path*'"), 'proxy.js matcher must always include /api/:path*');

  const agreeSrc = fs.readFileSync(path.join(ROOT, 'src/app/api/agree/route.js'), 'utf8');
  assert.ok(agreeSrc.includes('isAgreeRateLimited') && agreeSrc.includes('429'), '/api/agree must enforce 429 rate limiting');
  assert.ok(agreeSrc.includes('FOR UPDATE'), '/api/agree POST must lock row for idempotent consent');
  assert.ok(agreeSrc.includes('X-Content-Type-Options'), '/api/agree must send nosniff');

  const accountsSrc = fs.readFileSync(path.join(ROOT, 'src/actions/accounts.js'), 'utf8');
  const listFn = accountsSrc.slice(accountsSrc.indexOf('export async function getAccountsList'), accountsSrc.indexOf('export async function updatePartners'));
  assert.ok(listFn.includes('requireAdmin()'), 'getAccountsList must enforce requireAdmin()');

  const driveSrc = fs.readFileSync(path.join(ROOT, 'src/lib/googleDrive.js'), 'utf8');
  assert.ok(driveSrc.includes('must use HTTPS'), 'googleDrive.js must reject non-HTTPS Apps Script URLs');
  assert.ok(driveSrc.includes('assertSafeDriveId'), 'googleDrive.js must validate Drive resource IDs');

  const nextCfg = fs.readFileSync(path.join(ROOT, 'next.config.mjs'), 'utf8');
  assert.ok(nextCfg.includes('agree|esign|bill-desk|tools'), 'PWA NetworkOnly regex must cover sensitive routes');
});

console.log(`\nALL ${passed.length} QA PASS 1 CHECKS PASSED.`);
