import { NextResponse } from 'next/server';
import { jwtVerify } from 'jose';

const rawSecretKey = process.env.JWT_SECRET_KEY;
if (process.env.NODE_ENV === 'production' && (!rawSecretKey || rawSecretKey.length < 32)) {
  throw new Error('FATAL: JWT_SECRET_KEY environment variable is required in production.');
}
const secretKey = rawSecretKey || 'super-secret-key-for-development-mode-only';
const encodedKey = new TextEncoder().encode(secretKey);

const ADMIN_ROUTES = [
  '/profit',
  '/accounts',
  '/inventory',
  '/agreements',
  '/esign',
  '/history',
  '/users',
  '/export',
  '/health',
  '/tools',
];

export async function proxy(request) {
  const { pathname } = request.nextUrl;

  // Always allow public routes and non-API static assets
  const isApiPath = pathname.startsWith('/api/');
  if (
    pathname === '/login' ||
    pathname === '/agree' ||
    pathname === '/api/agree' ||
    pathname === '/~offline' ||
    pathname.startsWith('/store') ||
    pathname === '/api/ping' ||
    pathname === '/api/esign/webhook' ||
    (!isApiPath && (
      pathname === '/favicon.ico' ||
      pathname === '/manifest.webmanifest' ||
      pathname === '/sw.js' ||
      pathname.startsWith('/workbox-') ||
      pathname.startsWith('/icons') ||
      pathname === '/icon.svg' ||
      pathname === '/icon-192.png' ||
      pathname === '/icon-512.png' ||
      pathname === '/apple-icon.png' ||
      /\.(?:svg|png|jpg|jpeg|gif|webp|ico|json|woff2?|ttf|css|js|map)$/i.test(pathname)
    ))
  ) {
    // If user visits /login, check if they explicitly want to switch accounts or view login
    if (pathname === '/login') {
      const isSwitching = request.nextUrl.searchParams.has('switch') || request.nextUrl.searchParams.has('switched');
      if (isSwitching) {
        // Allow user to access login screen to switch credentials
        return NextResponse.next();
      }

      const sessionCookie = request.cookies.get('session')?.value;
      if (sessionCookie) {
        try {
          const { payload } = await jwtVerify(sessionCookie, encodedKey, { algorithms: ['HS256'] });
          if (payload && payload.userId) {
            // If they are visiting /login but didn't specify switch, let the login page render with active account switcher
            return NextResponse.next();
          }
        } catch (_) {
          // Token is invalid or expired -> wipe it cleanly
          const response = NextResponse.next();
          response.cookies.set('session', '', { path: '/', maxAge: 0, expires: new Date(0) });
          return response;
        }
      }
    }
    return NextResponse.next();
  }

  // Read session cookie
  const isApiRoute = pathname.startsWith('/api/');
  const unauthorizedApi = (clearCookie = false) => {
    const res = NextResponse.json(
      { error: 'Unauthorized: Please log in again.' },
      {
        status: 401,
        headers: {
          'Cache-Control': 'no-store, private',
          'X-Content-Type-Options': 'nosniff',
        },
      }
    );
    if (clearCookie) res.cookies.delete('session');
    return res;
  };

  const sessionCookie = request.cookies.get('session')?.value;
  if (!sessionCookie) {
    if (isApiRoute) return unauthorizedApi(false);
    const loginUrl = new URL('/login', request.url);
    return NextResponse.redirect(loginUrl);
  }

  let sessionPayload = null;
  try {
    const { payload } = await jwtVerify(sessionCookie, encodedKey, {
      algorithms: ['HS256'],
    });
    sessionPayload = payload;
  } catch (err) {
    // Invalid or expired token -> 401 JSON for APIs, redirect to login for pages
    if (isApiRoute) return unauthorizedApi(true);
    const loginUrl = new URL('/login', request.url);
    const response = NextResponse.redirect(loginUrl);
    response.cookies.delete('session');
    return response;
  }

  if (!sessionPayload || !sessionPayload.userId) {
    if (isApiRoute) return unauthorizedApi(false);
    const loginUrl = new URL('/login', request.url);
    return NextResponse.redirect(loginUrl);
  }

  // Root Dashboard (Executive financials) is restricted to ADMIN
  if (pathname === '/') {
    if (sessionPayload.role !== 'ADMIN') {
      return NextResponse.redirect(new URL('/expenses', request.url));
    }
  }

  // Restrict ADMIN-only APIs from STAFF with clean 403 JSON
  if (isApiRoute && sessionPayload.role !== 'ADMIN') {
    return NextResponse.json(
      { error: 'Forbidden: Admin access required.' },
      {
        status: 403,
        headers: {
          'Cache-Control': 'no-store, private',
          'X-Content-Type-Options': 'nosniff',
        },
      }
    );
  }

  // Restrict ADMIN-only sections from STAFF
  const isAdminRoute = ADMIN_ROUTES.some(route => pathname === route || pathname.startsWith(`${route}/`));
  if (isAdminRoute && sessionPayload.role !== 'ADMIN') {
    return NextResponse.redirect(new URL('/expenses', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Always run on /api/* (even if a path ends in a static extension).
     * Match all other request paths except _next/static, _next/image, and static assets.
     */
    '/api/:path*',
    '/((?!_next/static|_next/image|favicon\\.ico|manifest\\.webmanifest|sw\\.js|workbox-.*|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|json|woff2?|ttf|css|js|map)$).*)',
  ],
};
