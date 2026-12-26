'use server';

import prisma from '@/lib/prisma';
import bcrypt from 'bcryptjs';
import { createSession, deleteSession } from '@/lib/session';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { checkRateLimit, recordFailedAttempt, resetRateLimit } from '@/lib/rateLimit';
import { logAuditEvent } from '@/lib/auditLog';

// Valid 60-char bcrypt hash generated at module load for constant-time comparison on unknown usernames
const DUMMY_HASH = bcrypt.hashSync('hariram-timing-shield-placeholder', 10);

export async function login(prevStateOrFormData, maybeFormData) {
  const formData = maybeFormData instanceof FormData ? maybeFormData : (prevStateOrFormData instanceof FormData ? prevStateOrFormData : null);
  
  if (!formData) {
    return { success: false, error: 'Invalid form submission.' };
  }

  const username = formData.get('username')?.toString().trim();
  const password = formData.get('password')?.toString();
  const rememberMe = formData.get('rememberMe') === 'on' || formData.get('rememberMe') === 'true';

  if (!username || !password) {
    return { success: false, error: 'Username and password are required.' };
  }

  let clientIp = '127.0.0.1';
  try {
    const headerList = await headers();
    const forwarded = headerList.get('x-forwarded-for')?.split(',')[0]?.trim();
    const realIp = headerList.get('x-real-ip')?.trim();
    clientIp = (forwarded || realIp || '127.0.0.1').replace(/[^a-zA-Z0-9:._-]/g, '');
  } catch (_) {}

  const rateLimitKey = `${clientIp}:${username.toLowerCase()}`;

  // 1. Rate Limit Enforcement (Brute-force defense)
  const rateLimitStatus = checkRateLimit(rateLimitKey);
  if (!rateLimitStatus.allowed) {
    const minutes = Math.ceil((rateLimitStatus.lockoutSeconds || 900) / 60);
    logAuditEvent({ event: 'AUTH_LOGIN', target: username, outcome: 'LOCKED_OUT', meta: { ip: clientIp } });
    return {
      success: false,
      error: `Security Alert: Too many failed login attempts. Access is locked for ${minutes} minutes to protect your ledger.`
    };
  }

  try {
    const user = await prisma.user.findUnique({
      where: { username }
    });

    // 2. Timing attack mitigation: run bcrypt on dummy hash if user does not exist
    if (!user) {
      await bcrypt.compare(password, DUMMY_HASH);
      const attempt = recordFailedAttempt(rateLimitKey);
      logAuditEvent({ event: 'AUTH_LOGIN', target: username, outcome: 'FAILED_UNKNOWN_USER', meta: { ip: clientIp } });
      const remainingMsg = attempt.remainingAttempts > 0 
        ? ` (${attempt.remainingAttempts} attempt${attempt.remainingAttempts === 1 ? '' : 's'} remaining)`
        : ' (Account temporarily locked for 15 minutes)';
      return { success: false, error: `Invalid username or password.${remainingMsg}` };
    }

    // 3. Password Verification
    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) {
      const attempt = recordFailedAttempt(rateLimitKey);
      logAuditEvent({ event: 'AUTH_LOGIN', actor: user, target: username, outcome: 'FAILED_PASSWORD', meta: { ip: clientIp } });
      const remainingMsg = attempt.remainingAttempts > 0 
        ? ` (${attempt.remainingAttempts} attempt${attempt.remainingAttempts === 1 ? '' : 's'} remaining)`
        : ' (Account temporarily locked for 15 minutes)';
      return { success: false, error: `Invalid username or password.${remainingMsg}` };
    }

    // 4. Success -> Reset rate limit counters
    resetRateLimit(rateLimitKey);

    // 5. Create session with Remember Me lifespan preference
    await createSession(user, { rememberMe });
    logAuditEvent({ event: 'AUTH_LOGIN', actor: user, target: username, outcome: 'SUCCESS', meta: { ip: clientIp, rememberMe } });
    
    // 6. Role-based executive redirect
    if (user.role === 'ADMIN') {
      redirect('/profit');
    } else {
      redirect('/expenses');
    }
    
  } catch (error) {
    if (
      error?.message === 'NEXT_REDIRECT' ||
      (typeof error?.digest === 'string' && error.digest.startsWith('NEXT_REDIRECT'))
    ) {
      throw error;
    }

    console.error('Login error:', error);

    const errMsg = String(error?.message || '').toLowerCase();
    if (
      errMsg.includes('connection terminated unexpectedly') ||
      errMsg.includes("can't reach database server") ||
      errMsg.includes('connection timeout') ||
      errMsg.includes('timed out') ||
      errMsg.includes('econnrefused') ||
      errMsg.includes('etimedout')
    ) {
      return {
        success: false,
        error: 'Database connection failed. If using Render, your PostgreSQL database may be suspended or waking up. Please verify your Render database dashboard.'
      };
    }

    return { success: false, error: 'An unexpected error occurred. Please try again.' };
  }
}

export async function logout() {
  await deleteSession();
  redirect('/login');
}

export async function switchAccount() {
  await deleteSession();
  redirect('/login?switched=true');
}


