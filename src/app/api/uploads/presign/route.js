import { NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import {
  ALLOWED_UPLOAD_MIME_TYPES,
  MAX_UPLOAD_BYTES,
  buildVehicleDocKey,
  getPresignedUploadUrl,
} from '@/lib/r2Storage';

function privateJson(data, status = 200) {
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
      return privateJson({ success: false, error: 'Unauthorized: Admin access required.' }, 401);
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return privateJson({ success: false, error: 'Invalid JSON request body.' }, 400);
    }

    const docType = String(body.docType || 'Document').trim().slice(0, 48) || 'Document';
    const rawVehicleId = String(body.vehicleId || '').trim();
    const vehicleId = rawVehicleId && /^[a-zA-Z0-9_-]{1,80}$/.test(rawVehicleId) ? rawVehicleId : '';
    const fileName = String(body.fileName || 'document').trim().slice(0, 80);

    const rawMime = String(body.contentType || '').toLowerCase().trim();
    const contentType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    if (!ALLOWED_UPLOAD_MIME_TYPES.has(contentType)) {
      return privateJson(
        { success: false, error: 'Unsupported file type. Upload WebP, JPEG, PNG, or PDF.' },
        400
      );
    }

    const sizeBytes = Number(body.sizeBytes || 0);
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > MAX_UPLOAD_BYTES) {
      return privateJson(
        { success: false, error: 'File size must be between 1 byte and 10 MB.' },
        400
      );
    }

    const key = buildVehicleDocKey({
      vehicleId: vehicleId || null,
      docType,
      originalName: fileName,
      mimeType: contentType,
    });

    const presigned = await getPresignedUploadUrl({
      key,
      contentType,
      contentLength: sizeBytes,
      expiresInSeconds: 180,
    });

    return privateJson({
      success: true,
      uploadUrl: presigned.uploadUrl,
      key: presigned.key,
      contentType: presigned.contentType,
      expiresIn: presigned.expiresIn,
    });
  } catch (error) {
    if (error?.code === 'R2_FREE_TIER_LIMIT' || error?.status === 507) {
      return privateJson({ success: false, error: error.message }, 507);
    }
    console.error('Presign upload error:', error?.message || 'Unknown error');
    return privateJson(
      { success: false, error: 'Could not initialize direct upload.' },
      500
    );
  }
}
