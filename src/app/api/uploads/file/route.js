import { NextResponse } from 'next/server';
import path from 'path';
import { getSession } from '@/lib/session';
import { getFileStreamFromR2, isSafeDocumentKey } from '@/lib/r2Storage';

const ALLOWED_SERVE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

export async function GET(request) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      return NextResponse.json(
        { error: 'Unauthorized: Admin access required.' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const rawKey = searchParams.get('key');
    const isDownload = searchParams.get('download') === '1';

    if (!rawKey || !isSafeDocumentKey(rawKey)) {
      return NextResponse.json(
        { error: 'Invalid document key.' },
        { status: 400 }
      );
    }

    const { stream, contentType, contentLength, etag } = await getFileStreamFromR2(rawKey);
    const filename = path.basename(rawKey).replace(/["\r\n]/g, '');
    const normalizedType = (contentType || '').toLowerCase().split(';')[0].trim();
    const safeContentType = ALLOWED_SERVE_MIME_TYPES.has(normalizedType)
      ? normalizedType
      : 'application/octet-stream';
    const disposition = isDownload || safeContentType === 'application/octet-stream'
      ? 'attachment'
      : 'inline';

    const headers = {
      'Content-Type': safeContentType,
      'Content-Disposition': `${disposition}; filename="${filename}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-cache, no-store, must-revalidate',
    };
    if (contentLength !== undefined && contentLength !== null) {
      headers['Content-Length'] = contentLength.toString();
    }
    if (etag) {
      headers.ETag = etag;
    }

    return new Response(stream, { status: 200, headers });
  } catch (error) {
    console.error('Document fetch error:', error);
    return NextResponse.json(
      { error: 'Failed to retrieve document from cloud storage.' },
      { status: 500 }
    );
  }
}
