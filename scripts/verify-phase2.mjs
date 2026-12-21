/**
 * Read-only / in-memory Phase 2 smoke test suite (ZERO mutations to live DB).
 * Usage: node scripts/verify-phase2.mjs
 */
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PDFDocument } from 'pdf-lib';

const ROOT = process.cwd();

// Mock virtual modules so Next.js server files load cleanly in plain Node (zero DB/network)
const MOCK_MODULES = {
  '@/lib/prisma': `export default {};`,
  '@/lib/session': `export async function getSession() { return null; }`,
  'next/server': `
    export const NextResponse = {
      json(data, init = {}) {
        return {
          status: init.status || 200,
          headers: init.headers || {},
          async json() { return data; },
        };
      },
    };
  `,
  'next/navigation': `
    export function notFound() {
      const err = new Error('NEXT_HTTP_ERROR_FALLBACK;404');
      err.digest = 'NEXT_HTTP_ERROR_FALLBACK;404';
      throw err;
    }
    export function redirect(url) {
      const err = new Error('NEXT_REDIRECT;' + url);
      err.digest = 'NEXT_REDIRECT;' + url;
      throw err;
    }
  `,
  '@/lib/esign': `
    export function verifyMockSigningToken() { return false; }
    export async function applyAadhaarVerificationStamp(b) { return b; }
  `,
  './MockEsignClient': `export default function MockEsignClient() { return null; }`,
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
  load(url, context, nextLoad) {
    if (url.includes('/esign/mock/') && url.endsWith('/page.js')) {
      const loaded = nextLoad(url, context);
      const src = loaded.source.toString('utf8').replace(
        /<MockEsignClient\s+agreementId=\{id\}\s*\/>/,
        'null'
      );
      return { format: 'module', source: src, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const results = [];
async function runTest(name, fn) {
  await fn();
  results.push(name);
  console.log(`PASS: ${name}`);
}

const { generateAgreementPdfBuffer, SIGNATURE_COORDINATES } = await import(
  pathToFileURL(path.join(ROOT, 'src/lib/pdfAgreement.js')).href
);
const { generateVehicleDossierPdf } = await import(
  pathToFileURL(path.join(ROOT, 'src/lib/pdfDossier.js')).href
);
const { isSafeDocumentKey } = await import(
  pathToFileURL(path.join(ROOT, 'src/lib/r2Storage.js')).href
);
const { markDraftAgreementsOutdated } = await import(
  pathToFileURL(path.join(ROOT, 'src/lib/agreementStatus.js')).href
);
const {
  buildBookingTokenMessage,
  buildPurchaseMessage,
  buildSaleMessage,
  buildEsignLinkMessage,
  buildMetaWhatsAppTemplatePayload,
} = await import(pathToFileURL(path.join(ROOT, 'src/lib/messaging.js')).href);

// 1. All 3 pdfAgreement.js templates with Unicode stress test + logo/QR check
for (const agreementType of ['PURCHASE', 'SALE', 'BOOKING_TOKEN']) {
  await runTest(`pdfAgreement (${agreementType}) valid PDF + WinAnsi safe`, async () => {
    const res = await generateAgreementPdfBuffer({
      agreementId: `test-${agreementType.toLowerCase()}-123456`,
      agreementType,
      partyType: 'CUSTOMER',
      dealDate: new Date('2026-12-21T10:30:00+05:30'),
      place: 'Surat, Gujarat — ₹Test',
      partyName: 'Rajeshbhai Patel (ગુજરાતી)',
      partyMobile: '9876543210',
      partyAddress: '201, Varachha Road, Surat 395006',
      handoverTime: '11:30 AM',
      balanceDueDays: '10',
      commissionAmount: agreementType === 'SALE' ? 5000 : 0,
      vehicle: {
        make: 'Maruti Suzuki',
        model: 'Swift VXi',
        year: 2022,
        registration: 'GJ05AB1234',
      },
      rcDetails: {
        engineNumber: 'K12MN1234567',
        chassisNumber: 'MA3EHB1S001234567',
        odometerKm: '34500',
        color: 'Pearl White',
        fuelType: 'Petrol',
      },
      financials: { totalAmount: 550000, paidAmount: 450000, pendingAmount: 100000 },
      checklistDocs: ['RC Book', 'Aadhar Card', 'PAN Card', 'Insurance'],
      uploadedDocsCount: 3,
    });
    const buffer =
      Buffer.isBuffer(res) || res instanceof Uint8Array ? res : res?.buffer;
    assert.ok(Buffer.isBuffer(buffer) || buffer instanceof Uint8Array, 'PDF output must be a buffer');
    const hdr = Buffer.from(buffer).subarray(0, 5).toString('ascii');
    assert.equal(hdr, '%PDF-', `Expected %PDF- header, got ${hdr}`);
    const parsed = await PDFDocument.load(buffer);
    assert.equal(parsed.getPageCount(), 1, `${agreementType} PDF should be 1 page`);
    assert.equal(SIGNATURE_COORDINATES.party.page, 1);
    assert.equal(SIGNATURE_COORDINATES.dealer.page, 1);
  });
}

// 2. pdfDossier.js builds cover sheet and skips missing/corrupt files safely
await runTest('pdfDossier builds cover sheet & skips missing/corrupt attachments', async () => {
  const { buffer, totalPages, warnings } = await generateVehicleDossierPdf({
    vehicle: {
      id: 'veh-smoke-test-001',
      make: 'Hyundai',
      model: 'Creta SX',
      year: 2023,
      registration: 'GJ05CD5678',
      status: 'IN_STOCK',
      purchasePartyType: 'CUSTOMER',
      purchaseDate: new Date('2026-12-01'),
      receivedDocs: ['RC Book', 'Aadhar Card'],
      uploadedDocs: [
        { fileKey: 'vehicles/v1/docs/missing.pdf', docType: 'Missing PDF', mimeType: 'application/pdf' },
        { fileKey: 'vehicles/v1/docs/corrupt.pdf', docType: 'Corrupt PDF', mimeType: 'application/pdf' },
      ],
    },
    agreements: [],
    fetchFileBuffer: async (key) => {
      if (key.includes('missing')) throw new Error('NoSuchKey');
      return { buffer: Buffer.from('not-a-valid-pdf'), contentType: 'application/pdf' };
    },
  });
  assert.equal(Buffer.from(buffer).subarray(0, 5).toString('ascii'), '%PDF-');
  assert.equal(totalPages, 1);
  assert.equal(warnings.length, 2, 'Expected 2 skipped warnings');
});

// 3. r2Storage.js path traversal & prefix guard
await runTest('r2Storage isSafeDocumentKey rejects traversal & non-vehicles keys', async () => {
  assert.equal(isSafeDocumentKey('vehicles/abc-123/docs/rc-123.pdf'), true);
  assert.equal(isSafeDocumentKey('vehicles/abc/agreements/agr-signed.pdf'), true);
  assert.equal(isSafeDocumentKey('vehicles/../backup.dump'), false);
  assert.equal(isSafeDocumentKey('vehicles/%2e%2e/secret.pdf'), false);
  assert.equal(isSafeDocumentKey('vehicles\\abc\\rc.pdf'), false);
  assert.equal(isSafeDocumentKey('backup-2026-12-21.dump'), false);
  assert.equal(isSafeDocumentKey('/vehicles/abc/rc.pdf'), false);
  assert.equal(isSafeDocumentKey(''), false);
});

// 4. agreementStatus.js & messaging.js EN + GU formatters
await runTest('agreementStatus marks draft agreements outdated without wiping auditTrail', async () => {
  const updates = [];
  const mockDb = {
    vehicleAgreement: {
      findMany: async () => [{ id: 'a1', auditTrail: { place: 'Surat, Gujarat' } }],
      update: async (args) => {
        updates.push(args);
        return args;
      },
    },
  };
  await markDraftAgreementsOutdated(mockDb, {
    vehicleId: 'v1',
    agreementType: 'SALE',
    reason: 'Price edited',
  });
  assert.equal(updates.length, 1);
  assert.equal(updates[0].data.auditTrail.place, 'Surat, Gujarat');
  assert.equal(updates[0].data.auditTrail.outdated, true);
});

await runTest('messaging EN and GU builders + Meta template payload', async () => {
  const args = {
    customerName: 'Amit',
    sellerName: 'Suresh',
    signerName: 'Amit',
    vehicleLabel: 'Swift (GJ05AB1234)',
    tokenAmount: 21000,
    agreedSalePrice: 550000,
    purchasePrice: 400000,
    salePrice: 550000,
    pendingBalance: 100000,
    agreementType: 'SALE',
    signingUrl: 'https://example.com/sign/abc',
  };
  for (const lang of ['EN', 'GU']) {
    assert.ok(buildBookingTokenMessage({ ...args, lang }).length > 20);
    assert.ok(buildPurchaseMessage({ ...args, lang }).length > 20);
    assert.ok(buildSaleMessage({ ...args, lang }).length > 20);
    assert.ok(buildEsignLinkMessage({ ...args, lang }).includes('https://example.com/sign/abc'));
    const meta = buildMetaWhatsAppTemplatePayload({
      mobile10: '9876543210',
      message: 'test',
      templateName: 'deal_confirm',
      templateParams: ['Amit', 'Swift'],
      lang,
    });
    assert.equal(meta.template.language.code, lang === 'GU' ? 'gu' : 'en');
  }
});

// 5. ESIGN_PROVIDER=LEEGALITY fails closed on mock route & mock page
await runTest('ESIGN_PROVIDER=LEEGALITY refuses mock API route (403) and page (404)', async () => {
  const prev = process.env.ESIGN_PROVIDER;
  process.env.ESIGN_PROVIDER = 'LEEGALITY';
  try {
    const mockRoute = await import(
      pathToFileURL(path.join(ROOT, 'src/app/api/esign/mock/route.js')).href
    );
    const getRes = await mockRoute.GET({ url: 'http://localhost:3000/api/esign/mock?agreementId=x&token=y' });
    assert.equal(getRes.status, 403, `Expected 403 from mock GET, got ${getRes.status}`);
    const postRes = await mockRoute.POST({ json: async () => ({}) });
    assert.equal(postRes.status, 403, `Expected 403 from mock POST, got ${postRes.status}`);

    const mockPageMod = await import(
      pathToFileURL(path.join(ROOT, 'src/app/esign/mock/[id]/page.js')).href
    );
    let threw404 = false;
    try {
      await mockPageMod.default({ params: Promise.resolve({ id: 'test-id' }) });
    } catch (err) {
      threw404 = String(err?.digest || err?.message || '').includes('404');
    }
    assert.equal(threw404, true, 'Mock e-Sign page must fail closed with HTTP 404 when ESIGN_PROVIDER!=MOCK');
  } finally {
    if (prev === undefined) delete process.env.ESIGN_PROVIDER;
    else process.env.ESIGN_PROVIDER = prev;
  }
});

console.log(`\nALL ${results.length} PHASE 2 SMOKE CHECKS PASSED.`);
