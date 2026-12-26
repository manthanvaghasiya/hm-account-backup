import { redactRawGovIds, sanitizeAuditObject } from './validations.js';

/**
 * Lightweight structured, PII-redacted security & mutation audit logger.
 * Emits single-line JSON entries captured permanently by Render / container logs
 * with zero schema changes or risk of leaking secrets/passwords/raw government IDs.
 */
export function logAuditEvent({
  event,
  actor = null,
  target = null,
  outcome = 'SUCCESS',
  meta = null,
}) {
  try {
    const timestampIst = new Date().toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });

    const record = {
      kind: 'AUDIT',
      ts: new Date().toISOString(),
      tsIst: `${timestampIst} IST`,
      event: String(event || 'UNKNOWN').slice(0, 80),
      outcome: String(outcome || 'SUCCESS').slice(0, 24),
      actorId: actor?.userId || actor?.id || null,
      actorRole: actor?.role || null,
      actorUsername: actor?.username ? redactRawGovIds(String(actor.username)).slice(0, 64) : null,
      target: target ? redactRawGovIds(String(target)).slice(0, 120) : null,
      ...(meta && typeof meta === 'object' ? { meta: sanitizeAuditObject(meta) } : {}),
    };

    console.info(JSON.stringify(record));
  } catch {
    // Audit logging must never break primary transaction flow
  }
}

/**
 * Redacts phone numbers, bearer tokens, URL query strings, and raw 12-digit gov IDs
 * from free-text error messages before structured logging.
 */
function redactErrorText(raw) {
  return redactRawGovIds(String(raw || 'Unknown error'))
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, 'postgresql://[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/(https?:\/\/[^\s?#]+)\?[^\s'"]+/gi, '$1?[REDACTED]')
    .replace(/\b(?:\+?91[-\s]?)?[6-9]\d{9}\b/g, 'XXXXXX[PHONE]')
    .slice(0, 320);
}

/**
 * Emits a single-line structured JSON error log safe for Render/container ingestion.
 * Strictly omits stack traces, credentials, phones, tokens, and raw government IDs.
 */
export function logStructuredError({
  route = null,
  action = null,
  requestId = null,
  error = null,
  meta = null,
} = {}) {
  try {
    const code =
      error?.code ||
      error?.name ||
      (typeof error?.$metadata?.httpStatusCode === 'number'
        ? `HTTP_${error.$metadata.httpStatusCode}`
        : 'ERR_UNKNOWN');

    const record = {
      kind: 'ERROR',
      ts: new Date().toISOString(),
      requestId: requestId || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      ...(route ? { route: String(route).slice(0, 80) } : {}),
      ...(action ? { action: String(action).slice(0, 80) } : {}),
      code: String(code).slice(0, 40),
      message: redactErrorText(error?.message || error),
      ...(meta && typeof meta === 'object' ? { meta: sanitizeAuditObject(meta) } : {}),
    };

    console.error(JSON.stringify(record));
  } catch {
    // Error logging must never crash callers
  }
}

/**
 * Converts low-level Prisma/network/runtime errors into plain business language
 * so raw codes like P2002 / ECONNREFUSED / SQL stacks are never shown to users.
 */
export function toFriendlyErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  const code = String(error?.code || '');
  const msg = String(error?.message || '');

  if (code === 'P2002') {
    return 'A record with these details already exists. Please refresh and check.';
  }
  if (code === 'P2003') {
    return 'This record is linked to other entries and cannot be modified right now.';
  }
  if (code === 'P2025') {
    return 'The requested record could not be found. It may have been updated or removed.';
  }
  if (code === 'P2024' || code === 'P1001' || code === 'P1002' || /ECONNREFUSED|ECONNRESET|ENOTFOUND/i.test(msg)) {
    return 'Database connection is temporarily busy. Please try again in a few seconds.';
  }
  if (code === 'ETIMEDOUT' || error?.name === 'TimeoutError' || /timed out/i.test(msg)) {
    return 'The external service took too long to respond. Please try again shortly.';
  }
  if (/prisma|invocation|stack|syntaxerror|typeerror|referenceerror|select\s+.*\s+from/i.test(msg)) {
    return fallback;
  }
  if (msg && msg.length <= 220 && !/password|secret|token|database_url|postgresql:\/\//i.test(msg)) {
    return msg;
  }
  return fallback;
}
