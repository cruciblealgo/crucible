/**
 * Proxy to the authenticated backtest runner.
 *
 * Do not fail over between different backend implementations: their storage and
 * tenant-authentication contracts are not interchangeable.
 */

export async function fetchBackend(endpointPath: string, init?: RequestInit): Promise<Response> {
  const cleanPath = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`;

  const candidates = [
    process.env.BACKTEST_RUNNER_URL || 'http://127.0.0.1:8080',
  ];

  let lastError: any = null;

  for (const base of candidates) {
    const trimmedBase = base.trim().replace(/^["']|["']$/g, '').replace(/\/+$/, '');
    const targetUrl = `${trimmedBase}${cleanPath}`;
    try {
      const resp = await fetch(targetUrl, {
        ...init,
        // 30s timeout for AI multi-agent computation and backtests
        signal: init?.signal || AbortSignal.timeout(30000),
      });
      return resp;
    } catch (err: any) {
      lastError = err;
      // Try next candidate
    }
  }

  throw lastError || new Error(`Failed to connect to backend service across candidates: ${candidates.join(', ')}`);
}
