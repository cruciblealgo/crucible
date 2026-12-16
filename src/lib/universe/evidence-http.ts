import { createHash } from 'node:crypto';

export class ProviderEvidenceError extends Error {
  constructor(readonly code: string, message: string) { super(message); }
}

/** A receipt of the actual response body, not a client-declared verification hash. */
export interface ProviderResponseEvidence {
  url: string;
  status: number;
  body: unknown;
  bodyText: string;
  bodySha256: string;
  startedAt: string;
  receivedAt: string;
}

export async function readProviderJson(input: {
  url: string;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: unknown;
  maxBytes?: number;
  timeoutMs?: number;
  requiredContentTypePrefix?: string;
}): Promise<ProviderResponseEvidence> {
  let parsedUrl: URL;
  try { parsedUrl = new URL(input.url); } catch { throw new ProviderEvidenceError('PROVIDER_URL_INVALID', 'Provider URL must be absolute HTTPS.'); }
  if (parsedUrl.protocol !== 'https:' || parsedUrl.username || parsedUrl.password) throw new ProviderEvidenceError('PROVIDER_URL_INVALID', 'Only credential-free HTTPS URLs are accepted.');
  const startedAt = new Date().toISOString();
  let response: Response;
  try {
    response = await fetch(parsedUrl, {
      method: input.method || 'GET',
      headers: { Accept: 'application/json', ...(input.body === undefined ? {} : { 'Content-Type': 'application/json' }), ...input.headers },
      body: input.body === undefined ? undefined : JSON.stringify(input.body),
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(input.timeoutMs || 20_000),
    });
  } catch (error) {
    throw new ProviderEvidenceError('PROVIDER_UNAVAILABLE', `Provider request failed without evidence: ${error instanceof Error ? error.message : String(error)}`);
  }
  const receivedAt = new Date().toISOString();
  const contentLength = Number(response.headers.get('content-length') || 0);
  const maxBytes = input.maxBytes || 12_000_000;
  if (contentLength > maxBytes) throw new ProviderEvidenceError('PROVIDER_RESPONSE_TOO_LARGE', `Provider response exceeds ${maxBytes} bytes.`);
  const bodyText = await response.text();
  if (Buffer.byteLength(bodyText, 'utf8') > maxBytes) throw new ProviderEvidenceError('PROVIDER_RESPONSE_TOO_LARGE', `Provider response exceeds ${maxBytes} bytes.`);
  const bodySha256 = `sha256:${createHash('sha256').update(bodyText, 'utf8').digest('hex')}`;
  if (input.requiredContentTypePrefix && !(response.headers.get('content-type') || '').toLowerCase().startsWith(input.requiredContentTypePrefix)) {
    throw new ProviderEvidenceError('PROVIDER_CONTENT_TYPE_INVALID', `Unexpected provider content type: ${response.headers.get('content-type') || 'missing'}.`);
  }
  let body: unknown;
  try { body = JSON.parse(bodyText); } catch {
    throw new ProviderEvidenceError('PROVIDER_JSON_INVALID', `Provider returned non-JSON content (HTTP ${response.status}).`);
  }
  if (!response.ok) {
    const code = response.status === 401 || response.status === 403 ? 'PROVIDER_AUTHORIZATION_REQUIRED' : response.status === 429 ? 'PROVIDER_RATE_LIMITED' : 'PROVIDER_REQUEST_FAILED';
    throw new ProviderEvidenceError(code, `Provider returned HTTP ${response.status}; no evidence was normalized.`);
  }
  return { url: parsedUrl.toString(), status: response.status, body, bodyText, bodySha256, startedAt, receivedAt };
}

export function providerSourceHashes(...responses: ProviderResponseEvidence[]): string[] {
  return responses.map(response => response.bodySha256).sort();
}
