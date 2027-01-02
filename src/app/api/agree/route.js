import crypto from 'crypto';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { verifyTermsConsentToken } from '@/lib/consentToken';
import { logAuditEvent } from '@/lib/auditLog';

function safeSigningUrl(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  if (
    process.env.NODE_ENV !== 'production' &&
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(trimmed)
  ) {
    return trimmed;
  }
  return null;
}

function getAgreementPublicSummary(agreement) {
  const prevTrail =
    agreement.auditTrail && typeof agreement.auditTrail === 'object' && !Array.isArray(agreement.auditTrail)
      ? agreement.auditTrail
      : {};
  const consent = prevTrail.termsConsent?.agreed ? prevTrail.termsConsent : null;
  const v = agreement.vehicle || {};
  const isCompleted = ['COMPLETED', 'OFFLINE_SIGNED'].includes(agreement.status);
  const validSigningUrl = safeSigningUrl(agreement.signingUrl);
  return {
    agreementType: agreement.agreementType,
    status: agreement.status,
    signerName: agreement.signerName || 'Customer',
    dealAmount: Number(agreement.dealAmount || 0),
    vehicleLabel: [v.make, v.model, v.year ? `(${v.year})` : ''].filter(Boolean).join(' '),
    registration: v.registration || '',
    place: prevTrail.place || 'Surat, Gujarat',
    agreed: Boolean(consent),
    agreedAt: consent?.agreedAt || null,
    isCompleted,
    hasSigningUrl: Boolean(validSigningUrl),
    // Security gate: only reveal the Leegality signing URL AFTER Terms are accepted
    signingUrl: consent && !isCompleted ? validSigningUrl : null,
  };
}

const RATE_WINDOW_MS = 60_000;
const agreeRateBuckets = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of agreeRateBuckets.entries()) {
    if (now - v.start > RATE_WINDOW_MS) agreeRateBuckets.delete(k);
  }
}, 5 * 60_000).unref?.();

function isAgreeRateLimited(bucketKey, maxReq) {
  const now = Date.now();
  const entry = agreeRateBuckets.get(bucketKey);
  if (!entry || now - entry.start > RATE_WINDOW_MS) {
    agreeRateBuckets.set(bucketKey, { start: now, count: 1 });
    return false;
  }
  entry.count += 1;
  return entry.count > maxReq;
}

function agreeJson(data, status = 200, extraHeaders = {}) {
  return NextResponse.json(data, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  });
}

function getClientIpHash(request) {
  const forwarded = request.headers.get('x-forwarded-for') || '';
  const ip = forwarded.split(',')[0].trim() || request.headers.get('x-real-ip') || 'unknown';
  return crypto.createHash('sha256').update(`hm-consent-ip:${ip}`).digest('hex').slice(0, 16);
}

/**
 * GET /api/agree?token=<hmac-signed-token>
 * Returns minimal, non-sensitive summary for the customer Terms & Conditions consent screen.
 * No mobile numbers, no addresses, no Aadhaar/PAN, no financial account data exposed.
 */
export async function GET(request) {
  const ipHash = getClientIpHash(request);
  if (isAgreeRateLimited(`get:${ipHash}`, 20)) {
    return agreeJson(
      { ok: false, error: 'Too many requests. Please wait a minute and try again.' },
      429,
      { 'Retry-After': '60' }
    );
  }

  const token = new URL(request.url).searchParams.get('token') || '';
  const check = verifyTermsConsentToken(token);
  if (!check.valid) {
    const status = check.reason === 'EXPIRED' ? 410 : 400;
    const error =
      check.reason === 'EXPIRED'
        ? 'This consent link has expired. Please request a fresh link from Hariram Motors.'
        : 'Invalid consent link. Please open the link sent by Hariram Motors.';
    return agreeJson({ ok: false, error, reason: check.reason }, status);
  }

  try {
    const agreement = await prisma.vehicleAgreement.findUnique({
      where: { id: check.agreementId },
      select: {
        id: true,
        agreementType: true,
        status: true,
        signerName: true,
        dealAmount: true,
        signingUrl: true,
        auditTrail: true,
        vehicle: {
          select: {
            make: true,
            model: true,
            year: true,
            registration: true,
          },
        },
      },
    });
    if (!agreement) {
      return agreeJson({ ok: false, error: 'Agreement not found.' }, 404);
    }
    return agreeJson({ ok: true, summary: getAgreementPublicSummary(agreement) }, 200);
  } catch (err) {
    console.error('agree GET error:', err?.message);
    return agreeJson({ ok: false, error: 'Unable to load agreement terms right now.' }, 500);
  }
}

/**
 * POST /api/agree
 * Records verified customer consent into PostgreSQL (VehicleAgreement.auditTrail.termsConsent + AuditLog).
 * Idempotent & concurrency-safe: locks the agreement row so double-taps keep the original agreedAt timestamp.
 */
export async function POST(request) {
  const ipHash = getClientIpHash(request);
  if (isAgreeRateLimited(`post:${ipHash}`, 10)) {
    return agreeJson(
      { ok: false, error: 'Too many attempts. Please wait a minute and try again.' },
      429,
      { 'Retry-After': '60' }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return agreeJson({ ok: false, error: 'Invalid request body.' }, 400);
  }

  const token = String(body?.token || '');
  const check = verifyTermsConsentToken(token);
  if (!check.valid) {
    const status = check.reason === 'EXPIRED' ? 410 : 400;
    const error =
      check.reason === 'EXPIRED'
        ? 'This consent link has expired. Please request a fresh link from Hariram Motors.'
        : 'Invalid consent link.';
    return agreeJson({ ok: false, error, reason: check.reason }, status);
  }

  try {
    const userAgent = String(request.headers.get('user-agent') || '').slice(0, 180);
    const txResult = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "VehicleAgreement" WHERE "id" = ${check.agreementId} FOR UPDATE`;
      const agreement = await tx.vehicleAgreement.findUnique({
        where: { id: check.agreementId },
        select: {
          id: true,
          agreementType: true,
          status: true,
          signerName: true,
          dealAmount: true,
          signingUrl: true,
          auditTrail: true,
          vehicle: {
            select: { make: true, model: true, year: true, registration: true },
          },
        },
      });
      if (!agreement) return { notFound: true };

      const prevTrail =
        agreement.auditTrail && typeof agreement.auditTrail === 'object' && !Array.isArray(agreement.auditTrail)
          ? agreement.auditTrail
          : {};
      const isCompleted = ['COMPLETED', 'OFFLINE_SIGNED'].includes(agreement.status);
      const validSigningUrl = !isCompleted ? safeSigningUrl(agreement.signingUrl) : null;

      if (prevTrail.termsConsent?.agreed) {
        return {
          alreadyAgreed: true,
          agreedAt: prevTrail.termsConsent.agreedAt,
          signingUrl: validSigningUrl,
          isCompleted,
        };
      }

      const agreedAt = new Date().toISOString();
      const termsConsent = {
        agreed: true,
        agreedAt,
        ipHash,
        userAgent,
        method: 'HMAC_SIGNED_CONSENT_LINK',
        version: 1,
      };

      await tx.vehicleAgreement.update({
        where: { id: agreement.id },
        data: {
          auditTrail: {
            ...prevTrail,
            termsConsent,
          },
        },
      });

      return { alreadyAgreed: false, agreedAt, agreement, signingUrl: validSigningUrl, isCompleted };
    });

    if (txResult.notFound) {
      return agreeJson({ ok: false, error: 'Agreement not found.' }, 404);
    }

    if (txResult.alreadyAgreed) {
      return agreeJson({
        ok: true,
        agreed: true,
        alreadyAgreed: true,
        agreedAt: txResult.agreedAt,
        signingUrl: txResult.signingUrl || null,
        isCompleted: Boolean(txResult.isCompleted),
      });
    }

    const { agreement, agreedAt, signingUrl, isCompleted } = txResult;

    await prisma.auditLog
      .create({
        data: {
          actor: 'CUSTOMER_CONSENT_LINK',
          action: 'TERMS_CONSENT_AGREED',
          entity: 'VehicleAgreement',
          entityId: agreement.id,
          detail: `${agreement.agreementType} terms agreed by ${agreement.signerName || 'Customer'} (${agreement.vehicle?.registration || 'UNREG'})`,
        },
      })
      .catch(() => {});

    logAuditEvent({
      event: 'TERMS_CONSENT_AGREED',
      target: `VehicleAgreement:${agreement.id}`,
      outcome: 'SUCCESS',
      meta: {
        agreementType: agreement.agreementType,
        registration: agreement.vehicle?.registration || 'UNREG',
        method: 'HMAC_SIGNED_CONSENT_LINK',
      },
    });

    return agreeJson({
      ok: true,
      agreed: true,
      agreedAt,
      signingUrl: signingUrl || null,
      isCompleted: Boolean(isCompleted),
    });
  } catch (err) {
    console.error('agree POST error:', err?.message);
    return agreeJson({ ok: false, error: 'Could not record agreement. Please try again.' }, 500);
  }
}
