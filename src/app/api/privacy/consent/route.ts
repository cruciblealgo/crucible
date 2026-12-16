import { NextResponse } from 'next/server';
import {
  ANALYTICS_CONSENT_COOKIE,
  ANALYTICS_CONSENT_MAX_AGE_SECONDS,
  createAnalyticsConsentCookie,
} from '@/lib/analytics-consent';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const MAX_BODY_BYTES = 1024;

export async function POST(request: Request) {
  try {
    const contentLength = Number(request.headers.get('content-length') || 0);
    if (contentLength > MAX_BODY_BYTES) {
      return NextResponse.json({ accepted: false }, { status: 413 });
    }
    const body: unknown = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ accepted: false }, { status: 400 });
    }
    const choice = (body as Record<string, unknown>).choice;
    if (choice !== 'all' && choice !== 'essential') {
      return NextResponse.json({ accepted: false }, { status: 400 });
    }

    const value = createAnalyticsConsentCookie(choice);
    const response = NextResponse.json({ accepted: true, choice });
    response.cookies.set(ANALYTICS_CONSENT_COOKIE, value, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: ANALYTICS_CONSENT_MAX_AGE_SECONDS,
    });
    return response;
  } catch {
    // Do not expose whether a service key exists or any signing configuration.
    return NextResponse.json(
      { accepted: false, error: 'Consent preference could not be saved' },
      { status: 503 }
    );
  }
}
