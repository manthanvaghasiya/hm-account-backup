import { NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { getR2Client } from '@/lib/r2Storage';
import { logAuditEvent } from '@/lib/auditLog';

const bucket = process.env.R2_BUCKET_NAME || 'hariram-motor-backups';

function privateError(error, status) {
  return NextResponse.json(
    { error },
    {
      status,
      headers: {
        'Cache-Control': 'no-store, private',
        'X-Content-Type-Options': 'nosniff',
      },
    }
  );
}

export async function GET(request) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      return privateError('Unauthorized: Admin access required to download database snapshots.', 401);
    }

    const { searchParams } = new URL(request.url);
    const key = searchParams.get('key');

    if (!key || !/^backup-[\w.-]+\.dump$/.test(key)) {
      return privateError('Invalid snapshot key format.', 400);
    }

    const r2Client = getR2Client();
    const command = new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    });

    const response = await r2Client.send(command);

    // Stream the dump file to the browser
    const stream = response.Body.transformToWebStream();
    logAuditEvent({ event: 'BACKUP_DOWNLOAD', actor: session, target: key, outcome: 'SUCCESS' });

    const headers = {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${key}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-cache, no-store, must-revalidate',
    };
    if (response.ContentLength !== undefined && response.ContentLength !== null) {
      headers['Content-Length'] = response.ContentLength.toString();
    }
    if (response.ETag) {
      headers.ETag = response.ETag;
    }

    return new Response(stream, {
      status: 200,
      headers,
    });
  } catch (error) {
    console.error('Error downloading backup from R2:', error?.message || 'Unknown error');
    return privateError('Failed to retrieve backup file from secure storage.', 500);
  }
}
