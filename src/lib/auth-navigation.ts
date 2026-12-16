const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

/**
 * Validate a browser-supplied post-auth destination before resolving it against
 * the current origin. Query strings and hashes are preserved verbatim.
 */
export function safeInternalPath(
  value: unknown,
  fallback = '/builder'
): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 8192) {
    return fallback;
  }

  try {
    const decoded = decodeURIComponent(value);
    if (
      !value.startsWith('/') ||
      value.startsWith('//') ||
      value.includes('\\') ||
      !decoded.startsWith('/') ||
      decoded.startsWith('//') ||
      decoded.includes('\\') ||
      CONTROL_CHARACTERS.test(value) ||
      CONTROL_CHARACTERS.test(decoded)
    ) {
      return fallback;
    }

    const url = new URL(value, 'https://auth-navigation.invalid');
    if (url.origin !== 'https://auth-navigation.invalid') return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

export const getSafeInternalPath = safeInternalPath;
export const getSafeRedirectPath = safeInternalPath;
export const sanitizeInternalPath = safeInternalPath;
export const sanitizeRedirectPath = safeInternalPath;
export const validateInternalPath = safeInternalPath;
export const getSafeNextPath = safeInternalPath;
