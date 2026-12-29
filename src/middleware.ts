import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getJwtSecret } from '@/lib/runtime-config';

const JWT_SECRET = getJwtSecret();
const COOKIE_NAME = 'meezab_session';

function base64UrlDecode(str: string): string {
  let b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) {
    b64 += '=';
  }
  return atob(b64);
}

async function verifyToken(token: string) {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    const [header, payload, signature] = parts;
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      enc.encode(JWT_SECRET),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const dataToVerify = enc.encode(`${header}.${payload}`);
    const expectedSigRaw = base64UrlDecode(signature);
    const expectedSigBuf = new Uint8Array(expectedSigRaw.length);
    for (let i = 0; i < expectedSigRaw.length; i++) {
      expectedSigBuf[i] = expectedSigRaw.charCodeAt(i);
    }

    const isValid = await crypto.subtle.verify('HMAC', key, expectedSigBuf, dataToVerify);
    if (!isValid) return null;

    const decodedPayload = JSON.parse(base64UrlDecode(payload));
    if (decodedPayload.exp && decodedPayload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }

    // Tokens issued before user IDs were embedded are no longer accepted:
    // without an ID there is no way to check the account still exists.
    if (!decodedPayload.id || !decodedPayload.email) return null;

    return decodedPayload;
  } catch (err) {
    return null;
  }
}

// Short-lived cache so the account check does not hit the database on every
// request. A deleted or deactivated account is blocked within this window.
const accountCheckCache = new Map<string, { ok: boolean; role: string; at: number }>();
const ACCOUNT_CHECK_TTL_MS = 30_000;

async function accountStillActive(request: NextRequest, user: { id: string; email: string }) {
  const cached = accountCheckCache.get(user.id);
  if (cached && Date.now() - cached.at < ACCOUNT_CHECK_TTL_MS) return cached;

  let result = { ok: false, role: '', at: Date.now() };
  try {
    // Prisma cannot run in middleware, so ask the session-check route,
    // which verifies the account against the database.
    const res = await fetch(new URL('/api/auth/session-check', request.url), {
      headers: { cookie: `${COOKIE_NAME}=${request.cookies.get(COOKIE_NAME)?.value ?? ''}` },
      cache: 'no-store',
    });
    if (res.ok) {
      const data = await res.json();
      if (data.ok) result = { ok: true, role: data.role, at: Date.now() };
    }
  } catch {
    // Fail closed: if the account cannot be verified, do not let the
    // session through on signature alone.
    result = { ok: false, role: '', at: Date.now() };
  }
  accountCheckCache.set(user.id, result);
  return result;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const method = request.method;

  // 1. Allow static assets and login page without authentication
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api/auth') ||
    pathname === '/login' ||
    pathname === '/favicon.ico' ||
    pathname.includes('.')
  ) {
    return NextResponse.next();
  }

  // 2. Retrieve session for protected routes
  const sessionCookie = request.cookies.get(COOKIE_NAME)?.value;
  const user = sessionCookie ? await verifyToken(sessionCookie) : null;

  // 3. If not authenticated, redirect to login (or return 401 for API)
  if (!user) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('callbackUrl', pathname);
    return NextResponse.redirect(loginUrl);
  }

  // 4. The account must still exist and be active. Deleting or
  // deactivating a team account ends its existing sessions, including
  // sessions on phones where the app is already installed/logged in.
  const account = await accountStillActive(request, user);
  if (!account.ok) {
    if (pathname.startsWith('/api/')) {
      const res = NextResponse.json({ error: 'Session no longer valid' }, { status: 401 });
      res.cookies.delete(COOKIE_NAME);
      return res;
    }
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('callbackUrl', pathname);
    const res = NextResponse.redirect(loginUrl);
    res.cookies.delete(COOKIE_NAME);
    return res;
  }
  user.role = account.role;

  // 5. Only allow ADMIN or COUNSELOR roles
  if (user.role !== 'ADMIN' && user.role !== 'COUNSELOR') {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }
    const homeUrl = new URL('/', request.url);
    homeUrl.searchParams.set('error', 'access_denied');
    return NextResponse.redirect(homeUrl);
  }

  // 6. Authenticated and authorized – allow request to proceed
  return NextResponse.next();
}


export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
};
