import crypto from 'crypto';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { verifyTermsConsentToken } from '@/lib/consentToken';
import { logAuditEvent } from '@/lib/auditLog';

function getAgreementPublicSummary(agreement) {
  const prevTrail =
    agreement.auditTrail && typeof agreement.auditTrail === 'object' && !Array.isArray(agreement.auditTrail)
      ? agreement.auditTrail
      : {};
  const consent = prevTrail.termsConsent?.agreed ? prevTrail.termsConsent : null;
  const v = agreement.vehicle || {};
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
  };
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
  const token = new URL(request.url).searchParams.get('token') || '';
  const check = verifyTermsConsentToken(token);
  if (!check.valid) {
    const status = check.reason === 'EXPIRED' ? 410 : 400;
    const error =
      check.reason === 'EXPIRED'
        ? 'This consent link has expired. Please request a fresh link from Hariram Motors.'
        : 'Invalid consent link. Please open the link sent by Hariram Motors.';
    return NextResponse.json({ ok: false, error, reason: check.reason }, { status });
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
      return NextResponse.json({ ok: false, error: 'Agreement not found.' }, { status: 404 });
    }
    return NextResponse.json(
      { ok: true, summary: getAgreementPublicSummary(agreement) },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err) {
    console.error('agree GET error:', err?.message);
    return NextResponse.json({ ok: false, error: 'Unable to load agreement terms right now.' }, { status: 500 });
  }
}

/**
 * POST /api/agree
 * Records verified customer consent into PostgreSQL (VehicleAgreement.auditTrail.termsConsent + AuditLog).
 * Idempotent: clicking twice keeps the original agreedAt timestamp.
 */
export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request body.' }, { status: 400 });
  }

  const token = String(body?.token || '');
  const check = verifyTermsConsentToken(token);
  if (!check.valid) {
    const status = check.reason === 'EXPIRED' ? 410 : 400;
    const error =
      check.reason === 'EXPIRED'
        ? 'This consent link has expired. Please request a fresh link from Hariram Motors.'
        : 'Invalid consent link.';
    return NextResponse.json({ ok: false, error, reason: check.reason }, { status });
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
        auditTrail: true,
        vehicle: {
          select: { make: true, model: true, year: true, registration: true },
        },
      },
    });
    if (!agreement) {
      return NextResponse.json({ ok: false, error: 'Agreement not found.' }, { status: 404 });
    }

    const prevTrail =
      agreement.auditTrail && typeof agreement.auditTrail === 'object' && !Array.isArray(agreement.auditTrail)
        ? agreement.auditTrail
        : {};

    if (prevTrail.termsConsent?.agreed) {
      return NextResponse.json({
        ok: true,
        agreed: true,
        alreadyAgreed: true,
        agreedAt: prevTrail.termsConsent.agreedAt,
      });
    }

    const agreedAt = new Date().toISOString();
    const userAgent = String(request.headers.get('user-agent') || '').slice(0, 180);
    const termsConsent = {
      agreed: true,
      agreedAt,
      ipHash: getClientIpHash(request),
      userAgent,
      method: 'HMAC_SIGNED_CONSENT_LINK',
      version: 1,
    };

    await prisma.vehicleAgreement.update({
      where: { id: agreement.id },
      data: {
        auditTrail: {
          ...prevTrail,
          termsConsent,
        },
      },
    });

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

    return NextResponse.json({ ok: true, agreed: true, agreedAt });
  } catch (err) {
    console.error('agree POST error:', err?.message);
    return NextResponse.json({ ok: false, error: 'Could not record agreement. Please try again.' }, { status: 500 });
  }
}
