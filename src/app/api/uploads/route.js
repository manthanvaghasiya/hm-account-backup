import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/session';
import {
  buildVehicleDocKey,
  uploadFileToR2,
  deleteFileFromR2,
  isSafeDocumentKey,
} from '@/lib/r2Storage';
import { logStructuredError, toFriendlyErrorMessage } from '@/lib/auditLog';

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

function matchesMagicBytes(buffer, mimeType) {
  if (!buffer || buffer.length < 4) return false;
  if (mimeType === 'application/pdf') {
    return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function noStoreJson(data, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: {
      'Cache-Control': 'no-store, private',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function POST(request) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      return noStoreJson({ success: false, error: 'Unauthorized: Admin access required.' }, 401);
    }

    const formData = await request.formData();
    const file = formData.get('file');
    const vehicleId = formData.get('vehicleId')?.toString().trim() || '';
    const docType = formData.get('docType')?.toString().trim() || 'Document';

    if (!file || typeof file === 'string') {
      return noStoreJson({ success: false, error: 'No file provided.' }, 400);
    }

    if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
      return noStoreJson(
        { success: false, error: 'File size must be between 1 byte and 10 MB.' },
        400
      );
    }

    const rawMime = (file.type || '').toLowerCase();
    const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return noStoreJson(
        {
          success: false,
          error: 'Unsupported file type. Upload JPEG, PNG, WebP, or PDF.',
        },
        400
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    if (!matchesMagicBytes(buffer, mimeType)) {
      return noStoreJson(
        {
          success: false,
          error: 'File content does not match declared MIME type.',
        },
        400
      );
    }
    const key = buildVehicleDocKey({
      vehicleId: vehicleId || null,
      docType,
      originalName: file.name,
      mimeType,
    });

    await uploadFileToR2({
      buffer,
      key,
      contentType: mimeType,
      metadata: {
        doctype: docType.replace(/[^\w\s-]/g, ''),
        uploadedby: session.username || session.userId || 'admin',
      },
    });

    return noStoreJson({
      success: true,
      document: {
        docType,
        fileKey: key,
        fileName: file.name || 'document',
        mimeType,
        size: file.size,
        uploadedAt: new Date().toISOString(),
        viewUrl: `/api/uploads/file?key=${encodeURIComponent(key)}`,
      },
    });
  } catch (error) {
    if (error?.code === 'R2_FREE_TIER_LIMIT' || error?.status === 507) {
      return noStoreJson({ success: false, error: error.message }, 507);
    }
    logStructuredError({ route: 'POST /api/uploads', error });
    return noStoreJson(
      { success: false, error: toFriendlyErrorMessage(error, 'Failed to upload document.') },
      500
    );
  }
}

export async function DELETE(request) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      return noStoreJson({ success: false, error: 'Unauthorized: Admin access required.' }, 401);
    }

    const { searchParams } = new URL(request.url);
    const key = searchParams.get('key');

    if (!key || !isSafeDocumentKey(key)) {
      return noStoreJson({ success: false, error: 'Invalid document key.' }, 400);
    }

    // Protect finalized legal agreements (COMPLETED / OFFLINE_SIGNED) from accidental deletion
    const lockedAgreement = await prisma.vehicleAgreement.findFirst({
      where: {
        status: { in: ['COMPLETED', 'OFFLINE_SIGNED'] },
        OR: [{ signedPdfKey: key }, { unsignedPdfKey: key }],
      },
      select: { id: true, status: true, agreementType: true },
    });
    if (lockedAgreement) {
      return noStoreJson(
        {
          success: false,
          error: `Protected legal record: cannot delete PDF attached to a ${lockedAgreement.status} ${lockedAgreement.agreementType} agreement.`,
        },
        409
      );
    }

    await deleteFileFromR2(key);
    return noStoreJson({ success: true, key });
  } catch (error) {
    logStructuredError({ route: 'DELETE /api/uploads', error });
    return noStoreJson(
      { success: false, error: toFriendlyErrorMessage(error, 'Failed to delete document.') },
      500
    );
  }
}
