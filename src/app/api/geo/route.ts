import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export interface GeoLocationResponse {
  success: boolean;
  country: string;
  countryName: string;
  marketRegime: 'INDIA' | 'US';
  flag: string;
  ip: string;
  source: string;
}

function isPrivateIp(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4) return true;
  return (
    parts[0] === 10 ||
    (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
    (parts[0] === 192 && parts[1] === 168) ||
    parts[0] === 127
  );
}

export async function GET(req: NextRequest) {
  try {
    // 1. Inspect EDGE / CDN request headers (Cloudflare/Vercel set these — NOT user-controllable)
    const cfCountry = req.headers.get('cf-ipcountry');
    const vercelCountry = req.headers.get('x-vercel-ip-country');

    // IMPORTANT: x-country-code and x-country are user-controllable headers.
    // We do NOT trust them for geo resolution. Only CDN-set headers are valid.

    const clientIp =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('x-real-ip') ||
      '127.0.0.1';

    let resolvedCountry = (cfCountry || vercelCountry || '').toUpperCase().trim();
    let source = 'cdn_header';

    // 2. If running locally or headers not present, probe fast geo-ip service
    if (!resolvedCountry || resolvedCountry === 'XX' || resolvedCountry === 'T1') {
      try {
        const countrySignal = AbortSignal.timeout(1500);
        const geoUrl = clientIp && !isPrivateIp(clientIp)
          ? `https://api.country.is/${clientIp}`
          : 'https://api.country.is/';

        const res = await fetch(geoUrl, { signal: countrySignal });
        if (res.ok) {
          const data = await res.json();
          if (data.country) {
            resolvedCountry = String(data.country).toUpperCase().trim();
            source = 'geo_ip_service';
          }
        }
      } catch {
        // Ignore network timeout and fall back
      }
    }

    // 3. Fallback to safe default
    if (!resolvedCountry) {
      resolvedCountry = 'IN';
      source = 'fallback_default';
    }

    // 4. Determine market regime and country metadata
    const isIndia = resolvedCountry === 'IN';
    const marketRegime: 'INDIA' | 'US' = isIndia ? 'INDIA' : 'US';
    const flag = isIndia ? '🇮🇳' : '🇺🇸';
    const countryName = isIndia
      ? 'India'
      : resolvedCountry === 'US'
      ? 'United States'
      : resolvedCountry;

    const responseData: GeoLocationResponse = {
      success: true,
      country: resolvedCountry,
      countryName,
      marketRegime,
      flag,
      ip: clientIp,
      source,
    };

    return NextResponse.json(responseData, {
      headers: {
        'Cache-Control': 'public, max-age=300, stale-while-revalidate=600',
      },
    });
  } catch (err) {
    console.error('[Geo API Error]:', err);
    return NextResponse.json({
      success: true,
      country: 'IN',
      countryName: 'India',
      marketRegime: 'INDIA',
      flag: '🇮🇳',
      ip: '127.0.0.1',
      source: 'error_fallback',
    });
  }
}