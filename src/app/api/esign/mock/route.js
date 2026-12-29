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
import { logStructuredError, toFriendlyErrorMessage } from '@/lib/auditLog';
import {
  sendAutoDealNotification,
  buildBookingTokenMessage,
  buildPurchaseMessage,
  buildSaleMessage,
} from '@/lib/messaging';

function noStoreJson(data, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: {
      'Cache-Control': 'no-store, private',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function GET(request) {
  try {
    if (process.env.ESIGN_PROVIDER !== 'MOCK') {
      return noStoreJson({ error: 'Mock e-Sign endpoint disabled.' }, 403);
    }
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      return noStoreJson({ error: 'Unauthorized: Admin session required.' }, 401);
    }

    const { searchParams } = new URL(request.url);
    const agreementId = searchParams.get('agreementId');
    const token = searchParams.get('token');

    if (!verifyMockSigningToken(agreementId, token)) {
      return noStoreJson({ error: 'Invalid or expired signing link.' }, 401);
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
      return noStoreJson({ error: 'Agreement not found.' }, 404);
    }

    return noStoreJson({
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
    return noStoreJson({ error: 'Failed to load agreement.' }, 500);
  }
}

export async function POST(request) {
  try {
    if (process.env.ESIGN_PROVIDER !== 'MOCK') {
      return noStoreJson({ error: 'Mock e-Sign endpoint disabled.' }, 403);
    }
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      return noStoreJson({ error: 'Unauthorized: Admin session required.' }, 401);
    }

    const body = await request.json();
    const { agreementId, token, aadhaarLast4, otp } = body || {};

    if (!verifyMockSigningToken(agreementId, token)) {
      return noStoreJson({ error: 'Invalid or expired signing token.' }, 401);
    }

    const cleanLast4 = String(aadhaarLast4 || '').replace(/[^\d]/g, '').slice(-4);
    if (cleanLast4.length !== 4) {
      return noStoreJson({ error: 'Enter the last 4 digits of Aadhaar number.' }, 400);
    }

    const cleanOtp = String(otp || '').replace(/[^\d]/g, '');
    if (cleanOtp.length !== 6) {
      return noStoreJson({ error: 'Enter the 6-digit OTP (demo: 123456).' }, 400);
    }

    const agreement = await prisma.vehicleAgreement.findUnique({
      where: { id: agreementId },
      include: { vehicle: true, token: true },
    });

    if (!agreement) {
      return noStoreJson({ error: 'Agreement not found.' }, 404);
    }

    if (agreement.status === 'COMPLETED' && agreement.signedPdfKey) {
      return noStoreJson({
        success: true,
        alreadyCompleted: true,
        agreementId: agreement.id,
        status: agreement.status,
      });
    }

    if (!agreement.unsignedPdfKey) {
      return noStoreJson({ error: 'Unsigned PDF draft missing.' }, 400);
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
      agreementType: agreement.agreementType,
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

    const prevTrail =
      agreement.auditTrail &&
      typeof agreement.auditTrail === 'object' &&
      !Array.isArray(agreement.auditTrail)
        ? agreement.auditTrail
        : {};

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
          ...prevTrail,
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

      await sendAutoDealNotification({
        eventType: agreement.agreementType,
        mobile: agreement.signerMobile,
        referenceId: agreement.id,
        buildMessage: (lang) => {
          if (agreement.agreementType === 'BOOKING_TOKEN') {
            return buildBookingTokenMessage({
              customerName: agreement.signerName,
              vehicleLabel,
              tokenAmount: agreement.token?.amount || agreement.dealAmount,
              agreedSalePrice: agreement.token?.agreedSalePrice,
              lang,
            });
          }
          if (agreement.agreementType === 'PURCHASE') {
            return buildPurchaseMessage({
              sellerName: agreement.signerName,
              vehicleLabel,
              purchasePrice: agreement.dealAmount,
              lang,
            });
          }
          return buildSaleMessage({
            customerName: agreement.signerName,
            vehicleLabel,
            salePrice: agreement.dealAmount,
            pendingBalance: agreement.vehicle.salePendingBalance,
            lang,
          });
        },
      });
    }

    return noStoreJson({
      success: true,
      agreementId: updated.id,
      status: updated.status,
      maskedAadhaar,
    });
  } catch (error) {
    logStructuredError({ route: 'POST /api/esign/mock', error });
    return noStoreJson(
      { error: toFriendlyErrorMessage(error, 'Failed to complete sandbox signing.') },
      500
    );
  }
}
