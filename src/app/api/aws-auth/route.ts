import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createCognitoAuthAdapter } from '@/lib/aws/cognito';
import { isSelfHosted, LOCAL_SESSION, LOCAL_USER } from '@/lib/self-hosted';

export async function GET() {
  if (isSelfHosted()) {
    return NextResponse.json({
      data: { session: LOCAL_SESSION, user: LOCAL_USER },
      error: null,
    });
  }

  const cookieStore = await cookies();
  const pendingCookies: Array<{ name: string; value: string; options?: Record<string, any> }> = [];
  const auth = createCognitoAuthAdapter({
    get: (name) => cookieStore.get(name)?.value,
    set: (name, value, options) => pendingCookies.push({ name, value, options }),
  });

  const sessionRes = await auth.getSession();
  const res = NextResponse.json(sessionRes);
  for (const c of pendingCookies) res.cookies.set(c.name, c.value, c.options);
  return res;
}

export async function POST(req: NextRequest) {
  if (isSelfHosted()) {
    const body = await req.json().catch(() => ({}));
    const action = body?.action;
    if (action === 'signOut') {
      return NextResponse.json({ error: null });
    }
    return NextResponse.json({
      data: { user: LOCAL_USER, session: LOCAL_SESSION },
      error: null,
    });
  }

  const cookieStore = await cookies();
  const pendingCookies: Array<{ name: string; value: string; options?: Record<string, any> }> = [];
  const auth = createCognitoAuthAdapter({
    get: (name) => cookieStore.get(name)?.value,
    set: (name, value, options) => pendingCookies.push({ name, value, options }),
  });

  const body = await req.json().catch(() => ({}));
  const { action, payload } = body as { action?: string; payload?: any };

  let result: any;
  switch (action) {
    case 'getUser':
      result = await auth.getUser();
      break;
    case 'getSession':
      result = await auth.getSession();
      break;
    case 'signInWithPassword':
      result = await auth.signInWithPassword(payload);
      break;
    case 'signUp':
      result = await auth.signUp(payload);
      break;
    case 'signOut':
      result = await auth.signOut();
      break;
    case 'refreshSession':
      result = await auth.refreshSession();
      break;
    case 'resetPasswordForEmail':
      result = await auth.resetPasswordForEmail(payload?.email);
      break;
    case 'updateUser':
      result = await auth.updateUser(payload || {});
      break;
    case 'verifyOtp':
      result = await auth.verifyOtp(payload || {});
      break;
    case 'resend':
      result = await auth.resend(payload || {});
      break;
    default:
      return NextResponse.json({ error: { message: `Unsupported auth action: ${action}` } }, { status: 400 });
  }

  const res = NextResponse.json(result);
  for (const c of pendingCookies) res.cookies.set(c.name, c.value, c.options);
  return res;
}
