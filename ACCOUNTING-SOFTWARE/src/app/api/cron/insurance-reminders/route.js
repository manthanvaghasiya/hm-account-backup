import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { runInsuranceReminderCycle } from '@/lib/insuranceReminders';

function verifyCronSecret(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true;
  const authHeader =
    request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ||
    request.headers.get('x-cron-secret') ||
    '';
  const a = Buffer.from(secret, 'utf8');
  const b = Buffer.from(authHeader, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function handleCron(request) {
  try {
    if (!verifyCronSecret(request)) {
      return NextResponse.json({ error: 'Unauthorized cron trigger.' }, { status: 401 });
    }
    const { searchParams } = new URL(request.url);
    const dryRun = searchParams.get('dryRun') === '1';
    const result = await runInsuranceReminderCycle({ dryRun });
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error('Insurance reminder cron error:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Cron execution failed.' },
      { status: 500 }
    );
  }
}

export async function GET(request) {
  return handleCron(request);
}

export async function POST(request) {
  return handleCron(request);
}
