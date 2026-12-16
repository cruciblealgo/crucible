/**
 * Resolve the origin on which the browser initiated authentication. Keeping the
 * callback on this origin is required for host-scoped PKCE storage.
 *
 * Non-auth apex-to-www redirects remain in middleware; this utility deliberately
 * does not canonicalize hosts.
 */
export const PRODUCTION_PRIMARY_DOMAIN = 'https://www.cruciblealgo.com';

function isLocalHostname(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '[::1]' ||
    hostname === '::1' ||
    hostname.endsWith('.localhost')
  );
}

function normalizedOrigin(origin: string): string | null {
  try {
    const url = new URL(origin);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.origin;
  } catch {
    return null;
  }
}

function requestOrigin(request: Request): string | null {
  const forwardedHost = request.headers
    .get('x-forwarded-host')
    ?.split(',')[0]
    .trim();
  const host = forwardedHost || request.headers.get('host')?.trim() || '';

  if (host) {
    try {
      // A Host header contains no scheme, userinfo, path, query, or fragment.
      const hostUrl = new URL(`https://${host}`);
      if (hostUrl.host === host && hostUrl.pathname === '/') {
        const forwardedProtocol = request.headers
          .get('x-forwarded-proto')
          ?.split(',')[0]
          .trim()
          .replace(/:$/, '')
          .toLowerCase();
        const protocol =
          forwardedProtocol === 'http' || forwardedProtocol === 'https'
            ? forwardedProtocol
            : isLocalHostname(hostUrl.hostname)
              ? 'http'
              : 'https';
        return `${protocol}://${hostUrl.host}`;
      }
    } catch {
      // An invalid forwarded host is ignored in favor of the URL origin.
    }
  }

  // This also supports local test requests that carry only a Request URL.
  return normalizedOrigin(request.url);
}

export function getCanonicalOrigin(
  requestOrHost?: Request | string | null
): string {
  if (typeof window !== 'undefined') {
    return normalizedOrigin(window.location.origin) || PRODUCTION_PRIMARY_DOMAIN;
  }

  if (requestOrHost && typeof requestOrHost !== 'string') {
    return requestOrigin(requestOrHost) || PRODUCTION_PRIMARY_DOMAIN;
  }

  if (typeof requestOrHost === 'string' && requestOrHost.trim()) {
    const value = requestOrHost.trim();
    const origin = normalizedOrigin(value);
    if (origin) return origin;

    try {
      const url = new URL(`https://${value}`);
      if (url.host === value && url.pathname === '/') {
        return `${isLocalHostname(url.hostname) ? 'http' : 'https'}://${url.host}`;
      }
    } catch {
      // Fall through to the production-only, no-request fallback.
    }
  }

  return PRODUCTION_PRIMARY_DOMAIN;
}

/**
 * Resolve the external-facing application origin for server-side redirects and
 * OAuth callback construction. In production, local/loopback hostnames are never
 * returned — falling back to NEXT_PUBLIC_APP_URL or PRODUCTION_PRIMARY_DOMAIN.
 */
export const CANONICAL_BASE_URL: string = (
  process.env.NEXT_PUBLIC_APP_URL || 'https://www.cruciblealgo.com'
)
  .trim()
  .replace(/^https?:\/\/cruciblealgo\.com/i, 'https://www.cruciblealgo.com')
  .replace(/\/+$/, '');

export function getPublicAppOrigin(request: Request): string {
  const origin = getCanonicalOrigin(request);
  try {
    const parsed = new URL(origin);
    if (process.env.NODE_ENV === 'production' && isLocalHostname(parsed.hostname)) {
      const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
      if (configured) {
        const normalized = normalizedOrigin(configured);
        if (normalized) return normalized;
      }
      return PRODUCTION_PRIMARY_DOMAIN;
    }
  } catch {
    // Fall through to origin
  }
  return origin;
}
