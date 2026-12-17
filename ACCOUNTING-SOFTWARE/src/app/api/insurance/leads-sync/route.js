import { NextResponse } from 'next/server';
import crypto from 'crypto';
import prisma from '@/lib/prisma';
import { cleanTenDigitMobile } from '@/lib/messaging';

function verifySyncSecret(request) {
  const secret = process.env.INTERNAL_SYNC_SECRET;
  if (!secret) return true;
  const header =
    request.headers.get('x-sync-secret') ||
    request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ||
    '';
  const a = Buffer.from(secret, 'utf8');
  const b = Buffer.from(header, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function POST(request) {
  try {
    if (!verifySyncSecret(request)) {
      return NextResponse.json({ error: 'Unauthorized sync request.' }, { status: 401 });
    }

    const body = await request.json();
    const externalLeadId = body?.externalLeadId ? String(body.externalLeadId) : null;
    const customerName = String(body?.ownerName || body?.customerName || '').trim();
    const customerMobile = cleanTenDigitMobile(body?.phone || body?.customerMobile);
    const registration = body?.registrationNumber
      ? String(body.registrationNumber).trim().toUpperCase()
      : null;
    const makeModel = [body?.carBrand, body?.carModel].filter(Boolean).join(' ').trim() || null;
    const policyType = body?.policyType ? String(body.policyType).trim() : 'Comprehensive';
    const expiryDate = body?.expiryDate ? new Date(body.expiryDate) : null;
    const validExpiry = expiryDate && !Number.isNaN(expiryDate.getTime()) ? expiryDate : null;
    const notes = body?.notes ? String(body.notes).trim() : null;

    if (!customerName || !customerMobile) {
      return NextResponse.json(
        { error: 'Valid customer name and 10-digit mobile are required.' },
        { status: 400 }
      );
    }

    const data = {
      source: 'WEBSITE_LEAD',
      customerName,
      customerMobile,
      registration,
      makeModel,
      policyType,
      expiryDate: validExpiry,
      status: 'LEAD',
      notes,
    };

    let policy;
    if (externalLeadId) {
      policy = await prisma.insurancePolicy.upsert({
        where: { externalLeadId },
        update: data,
        create: {
          ...data,
          externalLeadId,
        },
      });
    } else {
      policy = await prisma.insurancePolicy.create({ data });
    }

    return NextResponse.json({ success: true, policyId: policy.id });
  } catch (error) {
    console.error('Insurance lead sync error:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Lead sync failed.' },
      { status: 500 }
    );
  }
}
