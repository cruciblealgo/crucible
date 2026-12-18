'use client';

import type { CrucibleSession, CrucibleUser } from '@/lib/aws/cognito';

export type AuthChangeEvent =
  | 'INITIAL_SESSION'
  | 'SIGNED_IN'
  | 'SIGNED_OUT'
  | 'TOKEN_REFRESHED'
  | 'USER_UPDATED';

type AuthListener = (event: AuthChangeEvent, session: CrucibleSession | null) => void;
const listeners = new Set<AuthListener>();

function notifyListeners(event: AuthChangeEvent, session: CrucibleSession | null) {
  for (const cb of listeners) {
    try {
      cb(event, session);
    } catch {
      // Ignore listener errors
    }
  }
}

async function callAuthApi<T = any>(action: string, payload?: any): Promise<T> {
  const res = await fetch('/api/aws-auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ action, payload }),
  });
  return res.json();
}

export interface BrowserQueryResult<T = any> {
  data: T;
  error: { message: string; code?: string; details?: string } | null;
  count?: number | null;
}

class BrowserQueryBuilder<T = any> implements PromiseLike<BrowserQueryResult<T>> {
  private table: string;
  private operations: Array<{ method: string; args: any[] }> = [];

  constructor(table: string) {
    this.table = table;
  }

  private push(method: string, ...args: any[]) {
    this.operations.push({ method, args });
    return this;
  }

  select(...args: any[]) { return this.push('select', ...args); }
  insert(...args: any[]) { return this.push('insert', ...args); }
  update(...args: any[]) { return this.push('update', ...args); }
  upsert(...args: any[]) { return this.push('upsert', ...args); }
  delete(...args: any[]) { return this.push('delete', ...args); }
  eq(...args: any[]) { return this.push('eq', ...args); }
  neq(...args: any[]) { return this.push('neq', ...args); }
  gt(...args: any[]) { return this.push('gt', ...args); }
  gte(...args: any[]) { return this.push('gte', ...args); }
  lt(...args: any[]) { return this.push('lt', ...args); }
  lte(...args: any[]) { return this.push('lte', ...args); }
  in(...args: any[]) { return this.push('in', ...args); }
  is(...args: any[]) { return this.push('is', ...args); }
  ilike(...args: any[]) { return this.push('ilike', ...args); }
  like(...args: any[]) { return this.push('like', ...args); }
  contains(...args: any[]) { return this.push('contains', ...args); }
  not(...args: any[]) { return this.push('not', ...args); }
  match(...args: any[]) { return this.push('match', ...args); }
  filter(...args: any[]) { return this.push('filter', ...args); }
  or(...args: any[]) { return this.push('or', ...args); }
  order(...args: any[]) { return this.push('order', ...args); }
  limit(...args: any[]) { return this.push('limit', ...args); }
  range(...args: any[]) { return this.push('range', ...args); }
  single() { return this.push('single'); }
  maybeSingle() { return this.push('maybeSingle'); }

  then<TResult1 = BrowserQueryResult<T>, TResult2 = never>(
    onfulfilled?: ((value: BrowserQueryResult<T>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return fetch('/api/aws-db', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ table: this.table, operations: this.operations }),
    })
      .then((r) => r.json())
      .then(onfulfilled, onrejected);
  }
}

export interface CrucibleBrowserClient {
  from: <T = any>(table: string) => BrowserQueryBuilder<T>;
  rpc: <T = any>(rpcName: string, rpcArgs?: Record<string, any>) => Promise<BrowserQueryResult<T>>;
  auth: {
    getUser: () => Promise<{ data: { user: CrucibleUser | null }; error: { message: string } | null }>;
    getSession: () => Promise<{ data: { session: CrucibleSession | null }; error: { message: string } | null }>;
    signInWithPassword: (payload: { email: string; password: string }) => Promise<{
      data: { user: CrucibleUser | null; session: CrucibleSession | null };
      error: { message: string } | null;
    }>;
    signUp: (payload: any) => Promise<{
      data: { user: CrucibleUser | null; session: CrucibleSession | null };
      error: { message: string } | null;
    }>;
    signOut: () => Promise<{ error: { message: string } | null }>;
    refreshSession: () => Promise<{
      data: { user: CrucibleUser | null; session: CrucibleSession | null };
      error: { message: string } | null;
    }>;
    resetPasswordForEmail: (email: string, options?: any) => Promise<{ data: any; error: { message: string } | null }>;
    signInWithOAuth: (payload: any) => Promise<{ data: any; error: { message: string } | null }>;
    updateUser: (payload: any) => Promise<{ data: { user: CrucibleUser | null }; error: { message: string } | null }>;
    verifyOtp: (payload: any) => Promise<{ data: any; error: { message: string } | null }>;
    resend: (payload: any) => Promise<{ data: any; error: { message: string } | null }>;
    onAuthStateChange: (callback: AuthListener) => {
      data: { subscription: { unsubscribe: () => void } };
    };
  };
}

export function createBrowserClient(): CrucibleBrowserClient {
  return createClient();
}

export function createClient(): CrucibleBrowserClient {
  return {
    from<T = any>(table: string) {
      return new BrowserQueryBuilder<T>(table);
    },
    async rpc<T = any>(rpcName: string, rpcArgs?: Record<string, any>): Promise<BrowserQueryResult<T>> {
      const res = await fetch('/api/aws-db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ rpcName, rpcArgs }),
      });
      return res.json();
    },
    auth: {
      getUser: () => callAuthApi('getUser'),
      getSession: () => callAuthApi('getSession'),
      signInWithPassword: async (payload: { email: string; password: string }) => {
        const res = await callAuthApi<{
          data: { user: CrucibleUser | null; session: CrucibleSession | null };
          error: { message: string } | null;
        }>('signInWithPassword', payload);
        if (res?.data?.session) notifyListeners('SIGNED_IN', res.data.session);
        return res;
      },
      signUp: (payload: any) => callAuthApi('signUp', payload),
      signOut: async () => {
        const res = await callAuthApi<{ error: { message: string } | null }>('signOut');
        notifyListeners('SIGNED_OUT', null);
        return res;
      },
      refreshSession: () => callAuthApi('refreshSession'),
      resetPasswordForEmail: (email: string, _options?: any) => callAuthApi('resetPasswordForEmail', { email }),
      signInWithOAuth: async (payload: any) => {
        const googleClientId = (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '').trim();
        if (googleClientId && typeof window !== 'undefined') {
          const rawRedirect = String(payload?.options?.redirectTo || `${window.location.origin}/api/auth/callback`);
          let callbackUrl = `${window.location.origin}/api/auth/callback`;
          try {
            const parsed = new URL(rawRedirect, window.location.origin);
            const nextParam = parsed.searchParams.get('next');
            if (nextParam) {
              document.cookie = `crucible_auth_redirect=${encodeURIComponent(nextParam)}; path=/; max-age=600; SameSite=Lax`;
            }
            callbackUrl = `${parsed.origin}${parsed.pathname}`;
          } catch {
            // Keep default callbackUrl
          }
          const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
          authUrl.searchParams.set('client_id', googleClientId);
          authUrl.searchParams.set('redirect_uri', callbackUrl);
          authUrl.searchParams.set('response_type', 'code');
          authUrl.searchParams.set('scope', 'openid email profile');
          authUrl.searchParams.set('prompt', 'select_account');
          window.location.assign(authUrl.toString());
          return { data: { provider: 'google', url: authUrl.toString() }, error: null };
        }
        return {
          data: { provider: 'google', url: null },
          error: {
            message: 'Google OAuth client ID is not configured. Please sign in with email and password.',
          },
        };
      },
      updateUser: (payload: any) => callAuthApi('updateUser', payload),
      verifyOtp: (payload: any) => callAuthApi('verifyOtp', payload),
      resend: (payload: any) => callAuthApi('resend', payload),
      onAuthStateChange(callback: AuthListener) {
        listeners.add(callback);
        callAuthApi<{ data: { session: CrucibleSession | null } }>('getSession')
          .then((res) => {
            callback('INITIAL_SESSION', res?.data?.session || null);
          })
          .catch(() => {});
        return {
          data: {
            subscription: {
              unsubscribe: () => {
                listeners.delete(callback);
              },
            },
          },
        };
      },
    },
  };
}

let _browserClient: CrucibleBrowserClient | null = null;
export function getSupabaseBrowser(): CrucibleBrowserClient {
  if (!_browserClient) {
    _browserClient = createClient();
  }
  return _browserClient;
}

export const supabase: CrucibleBrowserClient = new Proxy({} as CrucibleBrowserClient, {
  get(_, prop) {
    return (getSupabaseBrowser() as any)[prop];
  },
});
