import { NextResponse, type NextRequest } from 'next/server';
import { safeInternalPath } from '@/lib/auth-navigation';
import {
  COGNITO_COOKIE_NAMES,
  refreshCognitoTokenEdge,
  verifyCognitoTokenEdge,
} from '@/lib/aws/cognito-edge';
import { isSelfHosted, LOCAL_USER } from '@/lib/self-hosted';

export async function updateSession(request: NextRequest) {
  const response = NextResponse.next({ request });
  const selfHosted = isSelfHosted();

  let user: { id: string; email?: string } | null = null;

  if (selfHosted) {
    user = { id: LOCAL_USER.id, email: LOCAL_USER.email };
  } else {
    const idToken = request.cookies.get(COGNITO_COOKIE_NAMES.idToken)?.value;
    const refreshToken = request.cookies.get(COGNITO_COOKIE_NAMES.refreshToken)?.value;

    if (idToken) {
      const payload = await verifyCognitoTokenEdge(idToken);
      if (payload?.sub) {
        user = {
          id: String(payload.sub),
          email: typeof payload.email === 'string' ? payload.email : undefined,
        };
      }
    }

    if (!user && refreshToken) {
      const refreshed = await refreshCognitoTokenEdge(refreshToken);
      if (refreshed?.IdToken) {
        const payload = await verifyCognitoTokenEdge(refreshed.IdToken);
        if (payload?.sub) {
          user = {
            id: String(payload.sub),
            email: typeof payload.email === 'string' ? payload.email : undefined,
          };
          const isProd = process.env.NODE_ENV === 'production';
          const ttl = refreshed.ExpiresIn || 3600;
          response.cookies.set(COGNITO_COOKIE_NAMES.idToken, refreshed.IdToken, {
            httpOnly: true,
            secure: isProd,
            sameSite: 'lax',
            path: '/',
            maxAge: ttl,
          });
          if (refreshed.AccessToken) {
            response.cookies.set(COGNITO_COOKIE_NAMES.accessToken, refreshed.AccessToken, {
              httpOnly: true,
              secure: isProd,
              sameSite: 'lax',
              path: '/',
              maxAge: ttl,
            });
          }
        }
      }
    }
  }

  // Redirects created after session refresh must retain refreshed auth cookies.
  const redirect = (url: URL | string, status?: number) => {
    const res = NextResponse.redirect(url, status);
    response.cookies.getAll().forEach((cookie) => {
      res.cookies.set(cookie);
    });
    return res;
  };

  const path = request.nextUrl.pathname;
  const host =
    request.headers.get('x-forwarded-host')?.split(',')[0].trim() ||
    request.headers.get('host') ||
    '';

  if (!selfHosted && (host === 'cruciblealgo.com' || host.startsWith('cruciblealgo.com:')) && path !== '/api/auth/callback') {
    const canonicalUrl = new URL(request.url);
    canonicalUrl.host = 'www.cruciblealgo.com';
    canonicalUrl.port = '';
    canonicalUrl.protocol = 'https:';
    return redirect(canonicalUrl, 301);
  }

  const isAppSubdomain =
    host.startsWith('app.') ||
    host.startsWith('desk.') ||
    host.startsWith('trade.') ||
    host.startsWith('terminal.');
  const wantsAppDirect = request.nextUrl.searchParams.get('app') === 'true';
  const wantsLanding =
    request.nextUrl.searchParams.get('landing') === 'true' ||
    request.nextUrl.searchParams.get('preview') === 'true';

  if ((isAppSubdomain || wantsAppDirect) && path === '/') {
    return redirect(new URL('/builder', request.url));
  }

  if (path === '/' && user && !wantsLanding) {
    return redirect(new URL('/builder', request.url));
  }

  const isAuthRoute =
    path === '/login' ||
    path === '/register' ||
    path === '/forgot-password' ||
    path === '/onboarding';

  if (isAuthRoute && user) {
    const next = safeInternalPath(request.nextUrl.searchParams.get('next'));
    const redirectTo = safeInternalPath(request.nextUrl.searchParams.get('redirectTo'), next);
    return redirect(new URL(redirectTo, request.url));
  }

  const protectedPrefixes = [
    '/terminal',
    '/chart',
    '/billing',
    '/settings/brokers',
    '/settings/notifications',
    '/settings/security',
    '/admin',
    '/checkout',
    '/more',
  ];
  const isProtectedRoute = protectedPrefixes.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`)
  );

  if (isProtectedRoute && !user) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('next', safeInternalPath(path + request.nextUrl.search));
    loginUrl.searchParams.set('reason', 'auth_required');
    return redirect(loginUrl);
  }

  return response;
}
