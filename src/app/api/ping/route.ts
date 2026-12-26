import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getConfiguredEsignProvider } from '@/lib/esign';
import { isSmsLiveConfigured, isWhatsAppLiveConfigured } from '@/lib/messaging';

const READY_CACHE_MS = 5_000;
let cachedReady = { ts: 0, status: 200, body: null };

async function checkDatabaseUp() {
  let timer;
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('DB ping timeout')), 3_000);
      }),
    ]);
    return true;
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  if (searchParams.get('check') !== 'ready') {
    return new NextResponse('OK', {
      status: 200,
      headers: {
        'Content-Type': 'text/plain',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  const now = Date.now();
  if (cachedReady.body && now - cachedReady.ts < READY_CACHE_MS) {
    return NextResponse.json(cachedReady.body, {
      status: cachedReady.status,
      headers: {
        'Cache-Control': 'no-store, private',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  const dbUp = await checkDatabaseUp();
  const r2Configured = Boolean(
    (process.env.AWS_ACCESS_KEY_ID || process.env.R2_ACCESS_KEY_ID) &&
      (process.env.AWS_SECRET_ACCESS_KEY || process.env.R2_SECRET_ACCESS_KEY) &&
      (process.env.R2_S3_ENDPOINT || process.env.R2_ENDPOINT || process.env.R2_ACCOUNT_ID)
  );
  const esignMode = getConfiguredEsignProvider() || 'UNCONFIGURED';
  const messagingMode =
    isWhatsAppLiveConfigured() || isSmsLiveConfigured() ? 'LIVE' : 'DRY_RUN';

  const body = {
    ok: dbUp,
    db: dbUp ? 'up' : 'down',
    r2Configured,
    esignMode,
    messagingMode,
    ts: new Date().toISOString(),
  };
  const status = dbUp ? 200 : 503;
  cachedReady = { ts: now, status, body };

  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store, private',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function HEAD() {
  return new NextResponse(null, {
    status: 200,
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
