import { NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';

const endpoint = process.env.R2_S3_ENDPOINT || 
  process.env.R2_ENDPOINT || 
  (process.env.R2_ACCOUNT_ID ? `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : 'https://e8b26c99596c31f389173a28c7f375e9.r2.cloudflarestorage.com');

const accessKeyId = process.env.AWS_ACCESS_KEY_ID || process.env.R2_ACCESS_KEY_ID || '74ff9e7ca585bb7390919b1b291469fd';
const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY || process.env.R2_SECRET_ACCESS_KEY || '98ef37b77434a3a2eec0d41d588f4d995d3b486cced89cb4a59bea472d4baa90';
const bucket = process.env.R2_BUCKET_NAME || 'hariram-motor-backups';

function getR2Client() {
  if (!accessKeyId || !secretAccessKey || !endpoint) {
    throw new Error('Cloudflare R2 backup storage credentials are not properly configured.');
  }
  return new S3Client({
    region: 'auto',
    endpoint,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });
}

export async function GET(request) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Unauthorized: Admin access required to download database snapshots.' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const key = searchParams.get('key');

    if (!key || !/^backup-[\w.-]+\.dump$/.test(key)) {
      return NextResponse.json({ error: 'Invalid snapshot key format.' }, { status: 400 });
    }

    const r2Client = getR2Client();
    const command = new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    });

    const response = await r2Client.send(command);

    // Stream the dump file to the browser
    const stream = response.Body.transformToWebStream();

    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${key}"`,
        'Content-Length': response.ContentLength ? response.ContentLength.toString() : '',
        'ETag': response.ETag || '',
        'Cache-Control': 'private, no-cache, no-store, must-revalidate',
      },
    });
  } catch (error) {
    console.error('Error downloading backup from R2:', error);
    return NextResponse.json({ error: 'Failed to retrieve backup file from secure storage.' }, { status: 500 });
  }
}
