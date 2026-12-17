import crypto from 'crypto';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { SIGNATURE_COORDINATES } from '@/lib/pdfAgreement';

function getHmacSecret() {
  return (
    process.env.ESIGN_WEBHOOK_SECRET ||
    process.env.JWT_SECRET_KEY ||
    'super-secret-key-for-development-mode-only'
  );
}

/**
 * Determines which e-Sign provider is active based on environment credentials.
 */
export function getConfiguredEsignProvider() {
  const forced = (process.env.ESIGN_PROVIDER || '').toUpperCase();
  if (forced === 'LEEGALITY' && process.env.LEEGALITY_AUTH_TOKEN) return 'LEEGALITY';
  if (forced === 'SIGNZY' && process.env.SIGNZY_API_KEY) return 'SIGNZY';
  if (process.env.LEEGALITY_AUTH_TOKEN && !forced) return 'LEEGALITY';
  if (process.env.SIGNZY_API_KEY && !forced) return 'SIGNZY';
  return 'MOCK';
}

export function generateMockSigningToken(agreementId) {
  return crypto
    .createHmac('sha256', getHmacSecret())
    .update(`mock-esign:${agreementId}`)
    .digest('hex');
}

export function verifyMockSigningToken(agreementId, token) {
  if (!agreementId || !token) return false;
  const expected = generateMockSigningToken(agreementId);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(String(token), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Creates a No-Email In-App Embedded Aadhaar e-Sign session.
 * Returns { provider, transactionId, signingUrl }.
 */
export async function createEmbeddedEsignSession({ agreement, pdfBuffer, baseUrl }) {
  const provider = getConfiguredEsignProvider();
  const cleanMobile = (agreement.signerMobile || '').replace(/[^\d]/g, '').slice(-10);
  const webhookUrl = `${baseUrl}/api/esign/webhook`;

  if (provider === 'LEEGALITY') {
    const endpoint = `${
      process.env.LEEGALITY_BASE_URL || 'https://app1.leegality.com/api/v3.0'
    }/sign/request`;

    const payload = {
      profileId: process.env.LEEGALITY_WORKFLOW_ID,
      file: {
        name: `${agreement.agreementType}-${agreement.id}.pdf`,
        file: pdfBuffer.toString('base64'),
      },
      invitees: [
        {
          name: agreement.signerName,
          phone: cleanMobile,
          notify: false, // Suppress email/SMS — embedded in-app signing
          appearances: [
            {
              x: SIGNATURE_COORDINATES.party.x,
              y: SIGNATURE_COORDINATES.party.y,
              width: SIGNATURE_COORDINATES.party.width,
              height: SIGNATURE_COORDINATES.party.height,
              page: SIGNATURE_COORDINATES.party.page,
            },
          ],
        },
      ],
      irn: agreement.id,
      callbackUrl: webhookUrl,
    };

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Auth-Token': process.env.LEEGALITY_AUTH_TOKEN,
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));
    const invitee = data?.data?.invitees?.[0];
    if (!res.ok || !invitee?.signUrl) {
      throw new Error(
        data?.messages?.[0]?.message ||
          data?.message ||
          'Leegality failed to create embedded e-Sign session.'
      );
    }

    return {
      provider: 'LEEGALITY',
      transactionId: data.data.documentId || `lg-${agreement.id}`,
      signingUrl: invitee.signUrl,
    };
  }

  if (provider === 'SIGNZY') {
    const endpoint = `${
      process.env.SIGNZY_BASE_URL || 'https://api-preproduction.signzy.app'
    }/api/v3/aadhaar-esign/create`;

    const payload = {
      pdfBase64: pdfBuffer.toString('base64'),
      signerName: agreement.signerName,
      signerMobile: cleanMobile,
      sendEmail: false,
      coordinates: SIGNATURE_COORDINATES.party,
      referenceId: agreement.id,
      webhookUrl,
      redirectUrl: `${baseUrl}/inventory?esign_done=${agreement.id}`,
    };

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: process.env.SIGNZY_API_KEY,
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));
    const result = data?.result || data?.data || data;
    const signingUrl = result?.signingUrl || result?.signUrl || result?.url;
    const transactionId = result?.transactionId || result?.requestId || result?.id;

    if (!res.ok || !signingUrl) {
      throw new Error(
        data?.error?.message ||
          data?.message ||
          'Signzy failed to create embedded e-Sign session.'
      );
    }

    return {
      provider: 'SIGNZY',
      transactionId: transactionId || `sz-${agreement.id}`,
      signingUrl,
    };
  }

  // Default MOCK / Sandbox In-App Embedded Flow (runs end-to-end without live KYB keys)
  const token = generateMockSigningToken(agreement.id);
  return {
    provider: 'MOCK',
    transactionId: `mock_${agreement.id}_${Date.now()}`,
    signingUrl: `${baseUrl}/esign/mock/${agreement.id}?token=${encodeURIComponent(token)}`,
  };
}

/**
 * Stamps cryptographic/e-Sign audit verification directly onto the reserved PDF signature boxes.
 */
export async function applyAadhaarVerificationStamp(
  pdfBuffer,
  { signerName, maskedAadhaar, signedAt, transactionId, provider = 'MOCK' }
) {
  const pdfDoc = await PDFDocument.load(pdfBuffer);
  const pages = pdfDoc.getPages();
  const page = pages[0];
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const green = rgb(0.06, 0.45, 0.22);
  const bg = rgb(0.93, 0.99, 0.95);
  const dark = rgb(0.06, 0.09, 0.16);
  const navy = rgb(0.05, 0.29, 0.41);

  const pBox = SIGNATURE_COORDINATES.party;
  const dBox = SIGNATURE_COORDINATES.dealer;
  const timeStr = new Date(signedAt || Date.now()).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });

  // Party e-Sign Stamp
  page.drawRectangle({
    x: pBox.x + 2,
    y: pBox.y + 2,
    width: pBox.width - 4,
    height: pBox.height - 4,
    color: bg,
    borderColor: green,
    borderWidth: 1.2,
  });

  const safeName = String(signerName || 'Customer')
    .replace(/[^\x20-\x7E]/g, ' ')
    .slice(0, 32);
  const safeAadhaar = String(maskedAadhaar || 'XXXX-XXXX-0000')
    .replace(/[^\x20-\x7E]/g, '')
    .slice(0, 20);
  const safeTx = String(transactionId || '')
    .replace(/[^\x20-\x7E]/g, '')
    .slice(0, 28);

  page.drawText(`[VERIFIED] AADHAAR OTP e-SIGN (${provider})`, {
    x: pBox.x + 8,
    y: pBox.y + pBox.height - 15,
    size: 7.3,
    font: fontBold,
    color: green,
  });
  page.drawText(`Signed by: ${safeName}`, {
    x: pBox.x + 8,
    y: pBox.y + pBox.height - 28,
    size: 8.2,
    font: fontBold,
    color: dark,
  });
  page.drawText(`Aadhaar: ${safeAadhaar} | ${timeStr} IST`, {
    x: pBox.x + 8,
    y: pBox.y + pBox.height - 41,
    size: 7,
    font: fontRegular,
    color: dark,
  });
  page.drawText(`Ref: ${safeTx}`, {
    x: pBox.x + 8,
    y: pBox.y + 8,
    size: 6.8,
    font: fontRegular,
    color: navy,
  });

  // Dealer Authorised Signatory Auto-Stamp
  page.drawRectangle({
    x: dBox.x + 2,
    y: dBox.y + 2,
    width: dBox.width - 4,
    height: dBox.height - 4,
    color: rgb(0.95, 0.98, 1),
    borderColor: navy,
    borderWidth: 1.2,
  });
  page.drawText('DIGITALLY VERIFIED BY DEALER', {
    x: dBox.x + 8,
    y: dBox.y + dBox.height - 15,
    size: 7.3,
    font: fontBold,
    color: navy,
  });
  page.drawText('HARIRAM MOTORS (Authorised Stamp)', {
    x: dBox.x + 8,
    y: dBox.y + dBox.height - 29,
    size: 8.2,
    font: fontBold,
    color: dark,
  });
  page.drawText(`Timestamp: ${timeStr} IST`, {
    x: dBox.x + 8,
    y: dBox.y + 10,
    size: 7.2,
    font: fontRegular,
    color: dark,
  });

  const outBytes = await pdfDoc.save();
  return Buffer.from(outBytes);
}

/**
 * Verifies inbound webhook authentication for Leegality, Signzy, or internal Mock callbacks.
 */
export function verifyEsignWebhookSecret(request) {
  const configured = process.env.ESIGN_WEBHOOK_SECRET;
  if (!configured) {
    return true; // Allow sandbox/unconfigured webhooks during initial setup
  }
  const headerToken =
    request.headers.get('x-webhook-secret') ||
    request.headers.get('x-esign-secret') ||
    request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');

  if (!headerToken) return false;
  const a = Buffer.from(configured, 'utf8');
  const b = Buffer.from(headerToken, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
