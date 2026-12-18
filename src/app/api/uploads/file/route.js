import { NextResponse } from 'next/server';
import path from 'path';
import { getSession } from '@/lib/session';
import { getFileStreamFromR2, isSafeDocumentKey } from '@/lib/r2Storage';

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
    const key = searchParams.get('key');
    const isDownload = searchParams.get('download') === '1';

    if (!key || !isSafeDocumentKey(key)) {
      return NextResponse.json(
        { error: 'Invalid document key.' },
        { status: 400 }
      );
    }

    const { stream, contentType, contentLength, etag } = await getFileStreamFromR2(key);
    const filename = path.basename(key).replace(/["\r\n]/g, '');
    const disposition = isDownload ? 'attachment' : 'inline';

    const headers = {
      'Content-Type': contentType,
      'Content-Disposition': `${disposition}; filename="${filename}"`,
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
