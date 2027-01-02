import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const MOCK_MODULES = {
  '@/lib/prisma': 'export default {};',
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
      const target = path.join(root, 'src', specifier.slice(2));
      const withExt = target.endsWith('.js') ? target : `${target}.js`;
      return { url: pathToFileURL(withExt).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const load = (rel) => import(pathToFileURL(path.join(root, rel)).href);

const esignMod = await load('src/lib/esign.js');
const {
  hasValidPdfSignature,
  isAgreementTrulyCompleted,
  verifyEsignWebhookSecret,
} = esignMod;

const fakeUnsignedPdf = Buffer.from(`%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\n${'x'.repeat(200)}\n%%EOF`);
const fakeSignedPdf = Buffer.from(`%PDF-1.7\n1 0 obj << /Type /Sig /ByteRange [0 100 200 50] /SubFilter /adbe.pkcs7.detached >> endobj\n${'x'.repeat(200)}\n%%EOF`);
const fakeGarbage = Buffer.from('<html>error</html>');

// 1. Cryptographic signature presence check
assert.equal(hasValidPdfSignature(fakeUnsignedPdf), false, 'Unsigned PDF must fail signature check');
assert.equal(hasValidPdfSignature(fakeSignedPdf), true, 'Signed PDF with /ByteRange + /Type /Sig must pass');
assert.equal(hasValidPdfSignature(fakeGarbage), false, 'HTML/non-PDF payload must fail');
assert.equal(hasValidPdfSignature(null), false, 'null buffer must fail');
console.log('PASS 1: hasValidPdfSignature rejects unsigned/HTML/null PDFs & accepts /ByteRange+/Sig PDFs');

// 2. SCORPIO-N regression: Leegality status=SENT with unsigned PDF bytes must NEVER be marked COMPLETED
assert.equal(
  isAgreementTrulyCompleted({
    provider: 'LEEGALITY',
    providerStatus: 'SENT',
    invitationsSummary: { totalSigners: 1, signedCount: 0, allSigned: false },
    pdfBuffer: fakeUnsignedPdf,
  }),
  false,
  'SCORPIO-N BUG: SENT + unsigned PDF must return false'
);
assert.equal(
  isAgreementTrulyCompleted({
    provider: 'LEEGALITY',
    providerStatus: 'SENT',
    invitationsSummary: { totalSigners: 1, signedCount: 0, allSigned: false },
    pdfBuffer: fakeSignedPdf,
  }),
  false,
  'SENT status must return false even if PDF bytes contain /Sig'
);
console.log('PASS 2: Leegality SENT status can NEVER falsely complete (Scorpio-N & Seltos regression fixed)');

// 3. Partial dual-party sign regression: COMPLETED status with 1/2 signed must NOT complete
assert.equal(
  isAgreementTrulyCompleted({
    provider: 'LEEGALITY',
    providerStatus: 'COMPLETED',
    invitationsSummary: { totalSigners: 2, signedCount: 1, allSigned: false },
    pdfBuffer: fakeSignedPdf,
  }),
  false,
  'Partial dual-party signing (1/2) must NOT be treated as completed'
);
console.log('PASS 3: Dual-party partial sign (1/2) blocked cleanly');

// 4. Unsigned bytes even if status claims COMPLETED must be rejected
assert.equal(
  isAgreementTrulyCompleted({
    provider: 'LEEGALITY',
    providerStatus: 'COMPLETED',
    invitationsSummary: { totalSigners: 1, signedCount: 1, allSigned: true },
    pdfBuffer: fakeUnsignedPdf,
  }),
  false,
  'COMPLETED with missing /ByteRange + /Sig must be rejected'
);
console.log('PASS 4: Tampered/unsigned PDF with COMPLETED status rejected');

// 5. Genuine WR-V style completed Leegality PDF must PASS
assert.equal(
  isAgreementTrulyCompleted({
    provider: 'LEEGALITY',
    providerStatus: 'COMPLETED',
    invitationsSummary: { totalSigners: 1, signedCount: 1, allSigned: true },
    pdfBuffer: fakeSignedPdf,
  }),
  true,
  'Genuine WR-V COMPLETED + allSigned + /ByteRange+/Sig PDF must pass'
);
console.log('PASS 5: Genuine Leegality COMPLETED + allSigned + signed PDF passes');

// 6. Signzy completion check rejects PENDING/SENT and unsigned PDFs
assert.equal(
  isAgreementTrulyCompleted({ provider: 'SIGNZY', providerStatus: 'PENDING', pdfBuffer: fakeSignedPdf }),
  false
);
assert.equal(
  isAgreementTrulyCompleted({ provider: 'SIGNZY', providerStatus: 'COMPLETED', pdfBuffer: fakeUnsignedPdf }),
  false
);
assert.equal(
  isAgreementTrulyCompleted({ provider: 'SIGNZY', providerStatus: 'COMPLETED', pdfBuffer: fakeSignedPdf }),
  true
);
console.log('PASS 6: Signzy completion guard rejects PENDING/unsigned & accepts genuine COMPLETED');

// 7. Webhook MAC verification (Leegality HMAC-SHA1 in body + nested data.document.id + x-leegality-mac header)
const prevSalt = process.env.LEEGALITY_PRIVATE_SALT;
const prevSecret = process.env.ESIGN_WEBHOOK_SECRET;
try {
  process.env.LEEGALITY_PRIVATE_SALT = 'test_salt_12345';
  delete process.env.ESIGN_WEBHOOK_SECRET;
  const docId = '01TESTDOC123';
  const mac = crypto.createHmac('sha1', 'test_salt_12345').update(docId, 'utf8').digest('hex');

  const mkReq = (hdrs = {}) => ({ headers: { get: (k) => hdrs[k.toLowerCase()] || null } });

  assert.equal(
    verifyEsignWebhookSecret(mkReq(), JSON.stringify({ documentId: docId, mac })),
    true,
    'Top-level Leegality MAC must verify'
  );
  assert.equal(
    verifyEsignWebhookSecret(mkReq(), JSON.stringify({ data: { document: { id: docId } }, mac })),
    true,
    'Nested data.document.id Leegality MAC must verify'
  );
  assert.equal(
    verifyEsignWebhookSecret(mkReq({ 'x-leegality-mac': mac }), JSON.stringify({ data: { document: { id: docId } } })),
    true,
    'Header x-leegality-mac must verify'
  );
  assert.equal(
    verifyEsignWebhookSecret(mkReq(), JSON.stringify({ documentId: docId, mac: 'deadbeef' })),
    false,
    'Wrong MAC must fail closed'
  );
} finally {
  if (prevSalt === undefined) delete process.env.LEEGALITY_PRIVATE_SALT;
  else process.env.LEEGALITY_PRIVATE_SALT = prevSalt;
  if (prevSecret === undefined) delete process.env.ESIGN_WEBHOOK_SECRET;
  else process.env.ESIGN_WEBHOOK_SECRET = prevSecret;
}
console.log('PASS 7: Leegality MAC verification works for flat, nested, and header forms & rejects invalid MAC');

// 8. Static architecture guards across agreements.js, webhook/route.js, esign.js, AgreementPreviewModal.js
const agreementsSrc = fs.readFileSync(path.join(root, 'src/actions/agreements.js'), 'utf8');
const webhookSrc = fs.readFileSync(path.join(root, 'src/app/api/esign/webhook/route.js'), 'utf8');
const esignSrc = fs.readFileSync(path.join(root, 'src/lib/esign.js'), 'utf8');
const modalSrc = fs.readFileSync(path.join(root, 'src/app/inventory/AgreementPreviewModal.js'), 'utf8');

assert.ok(agreementsSrc.includes('isAgreementTrulyCompleted('), 'agreements.js must use isAgreementTrulyCompleted');
assert.ok(agreementsSrc.includes("status: { notIn: ['COMPLETED', 'OFFLINE_SIGNED'] }"), 'agreements.js must use atomic completion claim');
assert.ok(agreementsSrc.includes('reusedExisting: true'), 'initiateInAppEsign must reuse existing PENDING_SIGN session to avoid double credit burn');
assert.ok(agreementsSrc.includes('sendAutoDealNotification('), 'POLL_V33 must fall back to text confirmation when PDF template unavailable (e.g. BOOKING_TOKEN)');
assert.ok(
  webhookSrc.includes('TERMINAL_SUCCESS_EXACT') && webhookSrc.includes('TERMINAL_FAIL_EXACT'),
  'webhook must use exact terminal status allowlists (no SMS_FAILED or UNSIGNED substring bugs)'
);
assert.ok(
  webhookSrc.includes('STALE_TRANSACTION'),
  'webhook must reject stale events from replaced e-Sign transactions'
);
assert.ok(webhookSrc.includes('isAgreementTrulyCompleted('), 'webhook must verify provider completion & signature');
assert.ok(webhookSrc.includes("status: { notIn: ['COMPLETED', 'OFFLINE_SIGNED'] }"), 'webhook must use atomic completion claim');
assert.ok(esignSrc.includes('item?.invitationUrl'), 'esign.js must extract Leegality v3.3 invitationUrl');
assert.ok(esignSrc.includes('readyToDownload'), 'esign.js must NOT download unsigned file while SENT');
assert.ok(modalSrc.includes('Check e-Sign Status Now'), 'AgreementPreviewModal must provide manual force-sync button');
assert.ok(modalSrc.includes('Auto-Send Signed PDF on WhatsApp'), 'AgreementPreviewModal must provide direct Meta WhatsApp PDF send');
assert.ok(modalSrc.includes('canEmbedSigningUrl'), 'AgreementPreviewModal must NEVER iframe cross-origin SAMEORIGIN providers like app1.leegality.com');
assert.ok(modalSrc.includes('Open e-Sign Page'), 'AgreementPreviewModal must provide direct new-tab e-Sign CTA');
assert.ok(webhookSrc.includes('revalidatePath('), 'Webhook must revalidate cached Next.js pages on completion');
const agreeRouteSrc = fs.readFileSync(path.join(root, 'src/app/api/agree/route.js'), 'utf8');
assert.ok(
  agreeRouteSrc.includes('consent && !isCompleted ? validSigningUrl : null'),
  '/api/agree GET must NEVER expose signingUrl before customer accepts Terms'
);
console.log('PASS 8: Static architecture guards verify every P0/P1 e-Sign safeguard');

// 9. Prevent Meta #132000: text-only WhatsApp calls must NEVER use DOCUMENT-header signed PDF templates
const prevSaleTpl = process.env.WHATSAPP_TEMPLATE_SALE;
const prevPurchTpl = process.env.WHATSAPP_TEMPLATE_PURCHASE;
try {
  process.env.WHATSAPP_TEMPLATE_SALE = 'sell_signed_document_v2';
  process.env.WHATSAPP_TEMPLATE_PURCHASE = 'purchase_signed_document_v2';
  const msgMod = await load('src/lib/messaging.js');
  assert.equal(
    msgMod.resolveTextWhatsAppTemplateName('SALE'),
    null,
    'Text-only SALE call must NOT use DOCUMENT-header sell_signed_document_v2'
  );
  assert.equal(
    msgMod.resolveTextWhatsAppTemplateName('PURCHASE'),
    null,
    'Text-only PURCHASE call must NOT use DOCUMENT-header purchase_signed_document_v2'
  );
  assert.deepEqual(
    msgMod.resolveSignedDocumentTemplateCandidates('SALE')[0],
    'sell_signed_document_v2',
    'Document sender must STILL resolve sell_signed_document_v2'
  );
  assert.deepEqual(
    msgMod.resolveSignedDocumentTemplateCandidates('PURCHASE')[0],
    'purchase_signed_document_v2',
    'Document sender must STILL resolve purchase_signed_document_v2'
  );
} finally {
  if (prevSaleTpl === undefined) delete process.env.WHATSAPP_TEMPLATE_SALE;
  else process.env.WHATSAPP_TEMPLATE_SALE = prevSaleTpl;
  if (prevPurchTpl === undefined) delete process.env.WHATSAPP_TEMPLATE_PURCHASE;
  else process.env.WHATSAPP_TEMPLATE_PURCHASE = prevPurchTpl;
}
console.log('PASS 9: Text-only WhatsApp calls never send DOCUMENT-header templates (Meta #132000 permanently fixed)');

console.log('\nALL 9 E-SIGN END-TO-END REGRESSION TESTS PASSED!');
