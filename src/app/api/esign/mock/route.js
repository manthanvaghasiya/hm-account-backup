import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/session';
import {
  verifyMockSigningToken,
  applyAadhaarVerificationStamp,
} from '@/lib/esign';
import {
  getFileBufferFromR2,
  buildAgreementPdfKey,
  uploadFileToR2,
} from '@/lib/r2Storage';
import {
  sendDealNotification,
  buildBookingTokenMessage,
  buildPurchaseMessage,
  buildSaleMessage,
} from '@/lib/messaging';

export async function GET(request) {
  try {
    if (process.env.ESIGN_PROVIDER !== 'MOCK') {
      return NextResponse.json({ error: 'Mock e-Sign endpoint disabled.' }, { status: 403 });
    }
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Unauthorized: Admin session required.' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const agreementId = searchParams.get('agreementId');
    const token = searchParams.get('token');

    if (!verifyMockSigningToken(agreementId, token)) {
      return NextResponse.json({ error: 'Invalid or expired signing link.' }, { status: 401 });
    }

    const agreement = await prisma.vehicleAgreement.findUnique({
      where: { id: agreementId },
      include: {
        vehicle: {
          select: { make: true, model: true, year: true, registration: true },
        },
      },
    });

    if (!agreement) {
      return NextResponse.json({ error: 'Agreement not found.' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      agreement: {
        id: agreement.id,
        agreementType: agreement.agreementType,
        signerName: agreement.signerName,
        signerMobile: agreement.signerMobile,
        dealAmount: Number(agreement.dealAmount || 0),
        status: agreement.status,
        signedAt: agreement.signedAt,
        vehicle: agreement.vehicle,
      },
    });
  } catch (error) {
    console.error('Mock e-Sign fetch error:', error);
    return NextResponse.json({ error: 'Failed to load agreement.' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    if (process.env.ESIGN_PROVIDER !== 'MOCK') {
      return NextResponse.json({ error: 'Mock e-Sign endpoint disabled.' }, { status: 403 });
    }
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Unauthorized: Admin session required.' }, { status: 401 });
    }

    const body = await request.json();
    const { agreementId, token, aadhaarLast4, otp } = body || {};

    if (!verifyMockSigningToken(agreementId, token)) {
      return NextResponse.json({ error: 'Invalid or expired signing token.' }, { status: 401 });
    }

    const cleanLast4 = String(aadhaarLast4 || '').replace(/[^\d]/g, '').slice(-4);
    if (cleanLast4.length !== 4) {
      return NextResponse.json(
        { error: 'Enter the last 4 digits of Aadhaar number.' },
        { status: 400 }
      );
    }

    const cleanOtp = String(otp || '').replace(/[^\d]/g, '');
    if (cleanOtp.length !== 6) {
      return NextResponse.json(
        { error: 'Enter the 6-digit OTP (demo: 123456).' },
        { status: 400 }
      );
    }

    const agreement = await prisma.vehicleAgreement.findUnique({
      where: { id: agreementId },
      include: { vehicle: true, token: true },
    });

    if (!agreement) {
      return NextResponse.json({ error: 'Agreement not found.' }, { status: 404 });
    }

    if (!agreement.unsignedPdfKey) {
      return NextResponse.json({ error: 'Unsigned PDF draft missing.' }, { status: 400 });
    }

    const { buffer: unsignedBuffer } = await getFileBufferFromR2(agreement.unsignedPdfKey);
    const maskedAadhaar = `XXXX-XXXX-${cleanLast4}`;
    const signedAt = new Date();
    const transactionId = agreement.esignTransactionId || `mock_${agreement.id}`;

    const stampedPdfBuffer = await applyAadhaarVerificationStamp(unsignedBuffer, {
      signerName: agreement.signerName,
      maskedAadhaar,
      signedAt,
      transactionId,
      provider: 'MOCK-SANDBOX',
    });

    const signedPdfKey = buildAgreementPdfKey({
      vehicleId: agreement.vehicleId,
      agreementId: agreement.id,
      signed: true,
    });

    await uploadFileToR2({
      buffer: stampedPdfBuffer,
      key: signedPdfKey,
      contentType: 'application/pdf',
      metadata: {
        agreementtype: agreement.agreementType,
        vehicleid: agreement.vehicleId,
        signed: 'true',
      },
    });

    const updated = await prisma.vehicleAgreement.update({
      where: { id: agreement.id },
      data: {
        signedPdfKey,
        maskedAadhaar,
        esignProvider: 'MOCK',
        esignTransactionId: transactionId,
        status: 'COMPLETED',
        signedAt,
        failureReason: null,
        auditTrail: {
          provider: 'MOCK',
          maskedAadhaar,
          signedAt: signedAt.toISOString(),
          ip: request.headers.get('x-forwarded-for') || 'local',
        },
      },
    });

    if (agreement.signerMobile && agreement.vehicle) {
      const vehicleLabel = `${agreement.vehicle.make} ${agreement.vehicle.model}${
        agreement.vehicle.registration ? ` (${agreement.vehicle.registration})` : ''
      }`;
      let msg = '';
      if (agreement.agreementType === 'BOOKING_TOKEN') {
        msg = buildBookingTokenMessage({
          customerName: agreement.signerName,
          vehicleLabel,
          tokenAmount: agreement.token?.amount || agreement.dealAmount,
          agreedSalePrice: agreement.token?.agreedSalePrice,
        });
      } else if (agreement.agreementType === 'PURCHASE') {
        msg = buildPurchaseMessage({
          sellerName: agreement.signerName,
          vehicleLabel,
          purchasePrice: agreement.dealAmount,
        });
      } else {
        msg = buildSaleMessage({
          customerName: agreement.signerName,
          vehicleLabel,
          salePrice: agreement.dealAmount,
          pendingBalance: agreement.vehicle.salePendingBalance,
        });
      }

      await sendDealNotification({
        channel: 'SMS',
        eventType: agreement.agreementType,
        mobile: agreement.signerMobile,
        message: msg,
        referenceId: agreement.id,
      });
    }

    return NextResponse.json({
      success: true,
      agreementId: updated.id,
      status: updated.status,
      maskedAadhaar,
    });
  } catch (error) {
    console.error('Mock e-Sign submit error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to complete sandbox signing.' },
      { status: 500 }
    );
  }
}
