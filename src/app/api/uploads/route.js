import { NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import {
  buildVehicleDocKey,
  uploadFileToR2,
  deleteFileFromR2,
  isSafeDocumentKey,
} from '@/lib/r2Storage';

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

export async function POST(request) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Admin access required.' },
        { status: 401 }
      );
    }

    const formData = await request.formData();
    const file = formData.get('file');
    const vehicleId = formData.get('vehicleId')?.toString().trim() || '';
    const docType = formData.get('docType')?.toString().trim() || 'Document';

    if (!file || typeof file === 'string') {
      return NextResponse.json(
        { success: false, error: 'No file provided.' },
        { status: 400 }
      );
    }

    if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { success: false, error: 'File size must be between 1 byte and 10 MB.' },
        { status: 400 }
      );
    }

    const rawMime = (file.type || '').toLowerCase();
    const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return NextResponse.json(
        {
          success: false,
          error: 'Unsupported file type. Upload JPEG, PNG, WebP, or PDF.',
        },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    if (!matchesMagicBytes(buffer, mimeType)) {
      return NextResponse.json(
        {
          success: false,
          error: 'File content does not match declared MIME type.',
        },
        { status: 400 }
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

    return NextResponse.json({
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
    console.error('Upload error:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to upload document.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Admin access required.' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const key = searchParams.get('key');

    if (!key || !isSafeDocumentKey(key)) {
      return NextResponse.json(
        { success: false, error: 'Invalid document key.' },
        { status: 400 }
      );
    }

    await deleteFileFromR2(key);
    return NextResponse.json({ success: true, key });
  } catch (error) {
    console.error('Delete upload error:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to delete document.' },
      { status: 500 }
    );
  }
}
