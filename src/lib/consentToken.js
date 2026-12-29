import crypto from 'crypto';

function getSigningSecret() {
  const raw = process.env.JWT_SECRET_KEY;
  if (process.env.NODE_ENV === 'production' && (!raw || raw.length < 32)) {
    throw new Error('JWT_SECRET_KEY is required in production to sign consent tokens.');
  }
  return raw || 'super-secret-key-for-development-mode-only';
}

function toBase64Url(buf) {
  return Buffer.from(buf).toString('base64url');
}

function signPayload(payloadB64) {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(`terms-consent:v1:${payloadB64}`)
    .digest('base64url');
}

/**
 * Generates an expiring, HMAC-SHA256-signed consent link token bound to a single VehicleAgreement.
 * Zero in-memory state; verifiable across server restarts and multiple instances.
 */
export function signTermsConsentToken(agreementId, ttlHours = 72) {
  if (!agreementId || typeof agreementId !== 'string') {
    throw new Error('Valid agreementId is required.');
  }
  const safeHours = Math.max(1, Math.min(24 * 14, Number(ttlHours) || 72));
  const exp = Date.now() + safeHours * 60 * 60 * 1000;
  const payload = JSON.stringify({ aid: agreementId, exp, v: 1 });
  const payloadB64 = toBase64Url(payload);
  const sigB64 = signPayload(payloadB64);
  return {
    token: `${payloadB64}.${sigB64}`,
    expiresAt: new Date(exp).toISOString(),
  };
}

/**
 * Verifies an HMAC-SHA256-signed consent token using constant-time comparison.
 */
export function verifyTermsConsentToken(token) {
  if (!token || typeof token !== 'string') {
    return { valid: false, reason: 'MISSING' };
  }
  const parts = token.split('.');
  if (parts.length !== 2) {
    return { valid: false, reason: 'MALFORMED' };
  }
  const [payloadB64, providedSig] = parts;
  if (!payloadB64 || !providedSig) {
    return { valid: false, reason: 'MALFORMED' };
  }

  let expectedSig;
  try {
    expectedSig = signPayload(payloadB64);
  } catch {
    return { valid: false, reason: 'CONFIG_ERROR' };
  }

  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: 'INVALID_SIGNATURE' };
  }

  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return { valid: false, reason: 'MALFORMED' };
  }

  if (!parsed?.aid || typeof parsed.aid !== 'string' || typeof parsed.exp !== 'number') {
    return { valid: false, reason: 'MALFORMED' };
  }
  if (Date.now() > parsed.exp) {
    return { valid: false, reason: 'EXPIRED', agreementId: parsed.aid };
  }

  return { valid: true, agreementId: parsed.aid, expiresAt: new Date(parsed.exp).toISOString() };
}
