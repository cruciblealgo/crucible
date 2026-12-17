import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { provisionAuthenticatedUser } from '@/lib/auth-provisioning';
import { isSelfHosted, LOCAL_USER_ID } from '@/lib/self-hosted';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (isSelfHosted()) {
    return NextResponse.json({
      provisioned: true,
      self_hosted: true,
      userId: LOCAL_USER_ID,
    });
  }
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ provisioned: false, error: 'Unauthorized' }, { status: 401 });
    }

    let requestedUserId: unknown;
    let journeyId: string | null = null;
    try {
      const body: unknown = await request.json();
      if (body && typeof body === 'object' && !Array.isArray(body)) {
        const values = body as Record<string, unknown>;
        requestedUserId = values.userId ?? values.user_id;
        if (
          typeof values.journeyId === 'string' &&
          values.journeyId.length > 0 &&
          values.journeyId.length <= 200
        ) {
          journeyId = values.journeyId;
        }
      }
    } catch {
      // An empty body is valid; the session is the only source of identity.
    }

    if (
      requestedUserId !== undefined &&
      (typeof requestedUserId !== 'string' || requestedUserId !== user.id)
    ) {
      return NextResponse.json(
        { provisioned: false, error: 'Session user does not match requested user' },
        { status: 403 }
      );
    }

    const result = await provisionAuthenticatedUser(user, {
      flow: 'immediate_session',
      journeyId,
    });
    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { provisioned: false, error: 'Failed to provision authenticated user' },
      { status: 500 }
    );
  }
}
