import {
  CognitoIdentityProviderClient,
  InitiateAuthCommand,
  SignUpCommand,
  ConfirmSignUpCommand,
  ResendConfirmationCodeCommand,
  ForgotPasswordCommand,
  ConfirmForgotPasswordCommand,
  GlobalSignOutCommand,
  AdminGetUserCommand,
  AdminUpdateUserAttributesCommand,
  AdminSetUserPasswordCommand,
  AdminCreateUserCommand,
  AdminConfirmSignUpCommand,
  ListUsersCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { createRemoteJWKSet, jwtVerify, SignJWT, type JWTPayload } from 'jose';
import { getPgPool } from './postgres';

export const COGNITO_COOKIE_NAMES = {
  idToken: 'crucible_id_token',
  accessToken: 'crucible_access_token',
  refreshToken: 'crucible_refresh_token',
} as const;

export interface CrucibleUser {
  id: string;
  aud: string;
  email?: string;
  phone?: string;
  email_confirmed_at?: string | null;
  created_at: string;
  updated_at?: string;
  last_sign_in_at?: string | null;
  user_metadata: Record<string, any>;
  app_metadata: Record<string, any>;
  role?: string;
}

export interface CrucibleSession {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  expires_at?: number;
  token_type: 'bearer';
  user: CrucibleUser;
}

function getCognitoConfig() {
  const region =
    process.env.AWS_COGNITO_REGION ||
    process.env.COGNITO_REGION ||
    process.env.AWS_REGION ||
    process.env.REGION ||
    'ap-south-1';
  const userPoolId = process.env.NEXT_PUBLIC_COGNITO_USER_POOL_ID || process.env.COGNITO_USER_POOL_ID;
  const clientId = process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID || process.env.COGNITO_CLIENT_ID;
  if (!userPoolId || !clientId) {
    throw new Error(
      'Missing AWS Cognito configuration: NEXT_PUBLIC_COGNITO_USER_POOL_ID and NEXT_PUBLIC_COGNITO_CLIENT_ID must be set.'
    );
  }
  return { region, userPoolId, clientId };
}

let _cognitoClient: CognitoIdentityProviderClient | null = null;
export function getCognitoClient(): CognitoIdentityProviderClient {
  if (_cognitoClient) return _cognitoClient;
  const { region } = getCognitoConfig();
  const accessKeyId = (process.env.AWS_ACCESS_KEY_ID || process.env.ACCESS_KEY_ID)?.trim();
  const secretAccessKey = (process.env.AWS_SECRET_ACCESS_KEY || process.env.SECRET_ACCESS_KEY)?.trim();
  _cognitoClient = new CognitoIdentityProviderClient({
    region,
    ...(accessKeyId && secretAccessKey ? { credentials: { accessKeyId, secretAccessKey } } : {}),
  });
  return _cognitoClient;
}

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function getJwks(region: string, userPoolId: string) {
  const issuer = `https://cognito-idp.${region}.amazonaws.com/${userPoolId}`;
  let jwks = jwksCache.get(issuer);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));
    jwksCache.set(issuer, jwks);
  }
  return { jwks, issuer };
}

function getOAuthSessionSecret(): Uint8Array | null {
  const secret = (process.env.KILLSWITCH_SECRET || process.env.ENCRYPTION_KEY || '').trim();
  return secret ? new TextEncoder().encode(secret) : null;
}

export async function verifyCognitoToken(token: string): Promise<JWTPayload | null> {
  try {
    const { region, userPoolId } = getCognitoConfig();
    const { jwks, issuer } = getJwks(region, userPoolId);
    const { payload } = await jwtVerify(token, jwks, { issuer });
    return payload;
  } catch {
    const secret = getOAuthSessionSecret();
    if (!secret) return null;
    try {
      const { payload } = await jwtVerify(token, secret, { issuer: 'crucible-google-oauth' });
      return payload;
    } catch {
      return null;
    }
  }
}

function mapRowToCrucibleUser(row: any, fallbackEmail?: string): CrucibleUser {
  return {
    id: row.id,
    aud: 'authenticated',
    email: row.email || fallbackEmail,
    email_confirmed_at: row.email_confirmed_at ? new Date(row.email_confirmed_at).toISOString() : null,
    created_at: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updated_at: row.updated_at ? new Date(row.updated_at).toISOString() : undefined,
    last_sign_in_at: row.last_sign_in_at ? new Date(row.last_sign_in_at).toISOString() : null,
    user_metadata: row.raw_user_meta_data || {},
    app_metadata: row.raw_app_meta_data || {},
    role: 'authenticated',
  };
}

export async function resolveCanonicalUser(claims: JWTPayload): Promise<CrucibleUser> {
  const cognitoSub = String(claims.sub || '');
  const email = typeof claims.email === 'string' ? claims.email : undefined;
  const pool = getPgPool();

  // Look up existing user by cognito_sub or email (preserves migrated Supabase UUIDs)
  const res = await pool.query(
    `SELECT id, email, raw_user_meta_data, raw_app_meta_data, email_confirmed_at, created_at, updated_at, last_sign_in_at, cognito_sub
     FROM auth.users
     WHERE cognito_sub = $1 OR ($2::text IS NOT NULL AND LOWER(email) = LOWER($2))
     LIMIT 1`,
    [cognitoSub, email || null]
  );

  if (res.rows.length > 0) {
    const row = res.rows[0];
    if (cognitoSub && row.cognito_sub !== cognitoSub) {
      await pool.query(
        `UPDATE auth.users SET cognito_sub = $1, last_sign_in_at = now(), updated_at = now() WHERE id = $2`,
        [cognitoSub, row.id]
      );
    }
    return mapRowToCrucibleUser(row, email);
  }

  // Brand-new Cognito user: insert into auth.users using cognitoSub as id
  const meta = {
    email,
    name: typeof claims.name === 'string' ? claims.name : undefined,
  };
  const ins = await pool.query(
    `INSERT INTO auth.users (id, cognito_sub, email, raw_user_meta_data, raw_app_meta_data, email_confirmed_at, created_at, updated_at, last_sign_in_at)
     VALUES ($1::uuid, $1::uuid, $2, $3::jsonb, '{}'::jsonb, now(), now(), now(), now())
     ON CONFLICT (id) DO UPDATE SET last_sign_in_at = now()
     RETURNING id, email, raw_user_meta_data, raw_app_meta_data, email_confirmed_at, created_at, updated_at, last_sign_in_at`,
    [cognitoSub, email || `${cognitoSub}@cognito.local`, JSON.stringify(meta)]
  );
  return mapRowToCrucibleUser(ins.rows[0], email);
}

export async function refreshCognitoSession(refreshToken: string) {
  const { clientId } = getCognitoConfig();
  const client = getCognitoClient();
  const res = await client.send(
    new InitiateAuthCommand({
      AuthFlow: 'REFRESH_TOKEN_AUTH',
      ClientId: clientId,
      AuthParameters: {
        REFRESH_TOKEN: refreshToken,
      },
    })
  );
  return res.AuthenticationResult || null;
}

export interface CookieAdapter {
  get: (name: string) => string | undefined;
  set: (name: string, value: string, options?: Record<string, any>) => void;
  remove?: (name: string, options?: Record<string, any>) => void;
}

export function createCognitoAuthAdapter(cookies: CookieAdapter) {
  const isProd = process.env.NODE_ENV === 'production';
  const cookieOpts = (maxAgeSeconds: number) => ({
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: maxAgeSeconds,
  });

  const persistTokens = (authResult: {
    IdToken?: string;
    AccessToken?: string;
    RefreshToken?: string;
    ExpiresIn?: number;
  }) => {
    const ttl = authResult.ExpiresIn || 3600;
    if (authResult.IdToken) {
      cookies.set(COGNITO_COOKIE_NAMES.idToken, authResult.IdToken, cookieOpts(ttl));
    }
    if (authResult.AccessToken) {
      cookies.set(COGNITO_COOKIE_NAMES.accessToken, authResult.AccessToken, cookieOpts(ttl));
    }
    if (authResult.RefreshToken) {
      cookies.set(COGNITO_COOKIE_NAMES.refreshToken, authResult.RefreshToken, cookieOpts(60 * 60 * 24 * 30));
    }
  };

  const clearTokens = () => {
    const expired = { path: '/', maxAge: 0 };
    cookies.set(COGNITO_COOKIE_NAMES.idToken, '', expired);
    cookies.set(COGNITO_COOKIE_NAMES.accessToken, '', expired);
    cookies.set(COGNITO_COOKIE_NAMES.refreshToken, '', expired);
  };

  const getUser = async (): Promise<{ data: { user: CrucibleUser | null }; error: { message: string } | null }> => {
    const idToken = cookies.get(COGNITO_COOKIE_NAMES.idToken);
    const refreshToken = cookies.get(COGNITO_COOKIE_NAMES.refreshToken);

    if (idToken) {
      const payload = await verifyCognitoToken(idToken);
      if (payload?.sub) {
        const user = await resolveCanonicalUser(payload);
        return { data: { user }, error: null };
      }
    }

    if (refreshToken) {
      try {
        const refreshed = await refreshCognitoSession(refreshToken);
        if (refreshed?.IdToken) {
          persistTokens(refreshed);
          const payload = await verifyCognitoToken(refreshed.IdToken);
          if (payload?.sub) {
            const user = await resolveCanonicalUser(payload);
            return { data: { user }, error: null };
          }
        }
      } catch {
        // Refresh failed or expired
      }
    }

    return { data: { user: null }, error: null };
  };

  return {
    getUser,

    async getSession(): Promise<{ data: { session: CrucibleSession | null }; error: { message: string } | null }> {
      const { data, error } = await getUser();
      if (!data.user) return { data: { session: null }, error };
      const accessToken = cookies.get(COGNITO_COOKIE_NAMES.accessToken) || cookies.get(COGNITO_COOKIE_NAMES.idToken) || '';
      const refreshToken = cookies.get(COGNITO_COOKIE_NAMES.refreshToken);
      return {
        data: {
          session: {
            access_token: accessToken,
            refresh_token: refreshToken,
            expires_in: 3600,
            token_type: 'bearer',
            user: data.user,
          },
        },
        error: null,
      };
    },

    async signInWithPassword({ email, password }: { email: string; password: string }) {
      try {
        const { clientId } = getCognitoConfig();
        const client = getCognitoClient();
        const res = await client.send(
          new InitiateAuthCommand({
            AuthFlow: 'USER_PASSWORD_AUTH',
            ClientId: clientId,
            AuthParameters: {
              USERNAME: email.trim().toLowerCase(),
              PASSWORD: password,
            },
          })
        );
        if (!res.AuthenticationResult?.IdToken) {
          return { data: { user: null, session: null }, error: { message: 'Authentication challenge required' } };
        }
        persistTokens(res.AuthenticationResult);
        const payload = await verifyCognitoToken(res.AuthenticationResult.IdToken);
        if (!payload?.sub) {
          return { data: { user: null, session: null }, error: { message: 'Invalid Cognito token' } };
        }
        const user = await resolveCanonicalUser(payload);
        return {
          data: {
            user,
            session: {
              access_token: res.AuthenticationResult.AccessToken || res.AuthenticationResult.IdToken,
              refresh_token: res.AuthenticationResult.RefreshToken,
              expires_in: res.AuthenticationResult.ExpiresIn || 3600,
              token_type: 'bearer' as const,
              user,
            },
          },
          error: null,
        };
      } catch (err: any) {
        return {
          data: { user: null, session: null },
          error: { message: err?.message || 'Invalid login credentials' },
        };
      }
    },

    async signUp({ email, password, options }: { email: string; password: string; options?: { data?: Record<string, any> } }) {
      try {
        const { clientId } = getCognitoConfig();
        const client = getCognitoClient();
        const cleanEmail = email.trim().toLowerCase();
        const userAttributes = [{ Name: 'email', Value: cleanEmail }];
        if (options?.data?.full_name || options?.data?.name) {
          userAttributes.push({ Name: 'name', Value: String(options.data.full_name || options.data.name) });
        }
        const res = await client.send(
          new SignUpCommand({
            ClientId: clientId,
            Username: cleanEmail,
            Password: password,
            UserAttributes: userAttributes,
          })
        );
        const pool = getPgPool();
        const sub = res.UserSub!;
        await pool.query(
          `INSERT INTO auth.users (id, cognito_sub, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
           VALUES ($1::uuid, $1::uuid, $2, $3::jsonb, '{}'::jsonb, now(), now())
           ON CONFLICT (email) DO UPDATE SET cognito_sub = $1::uuid, updated_at = now()`,
          [sub, cleanEmail, JSON.stringify(options?.data || {})]
        );
        return {
          data: {
            user: {
              id: sub,
              aud: 'authenticated',
              email: cleanEmail,
              created_at: new Date().toISOString(),
              user_metadata: options?.data || {},
              app_metadata: {},
            },
            session: null,
          },
          error: null,
        };
      } catch (err: any) {
        return { data: { user: null, session: null }, error: { message: err?.message || 'Sign up failed' } };
      }
    },

    async signOut() {
      try {
        const accessToken = cookies.get(COGNITO_COOKIE_NAMES.accessToken);
        if (accessToken) {
          await getCognitoClient().send(new GlobalSignOutCommand({ AccessToken: accessToken })).catch(() => {});
        }
      } finally {
        clearTokens();
      }
      return { error: null };
    },

    async refreshSession() {
      const refreshToken = cookies.get(COGNITO_COOKIE_NAMES.refreshToken);
      if (!refreshToken) {
        return { data: { user: null, session: null }, error: { message: 'No refresh token' } };
      }
      try {
        const refreshed = await refreshCognitoSession(refreshToken);
        if (!refreshed?.IdToken) {
          return { data: { user: null, session: null }, error: { message: 'Refresh failed' } };
        }
        persistTokens(refreshed);
        const payload = await verifyCognitoToken(refreshed.IdToken);
        const user = payload?.sub ? await resolveCanonicalUser(payload) : null;
        return {
          data: {
            user,
            session: user
              ? {
                  access_token: refreshed.AccessToken || refreshed.IdToken,
                  refresh_token: refreshToken,
                  token_type: 'bearer' as const,
                  user,
                }
              : null,
          },
          error: null,
        };
      } catch (err: any) {
        return { data: { user: null, session: null }, error: { message: err?.message || 'Refresh failed' } };
      }
    },

    async resetPasswordForEmail(email: string) {
      try {
        const { clientId } = getCognitoConfig();
        await getCognitoClient().send(
          new ForgotPasswordCommand({
            ClientId: clientId,
            Username: email.trim().toLowerCase(),
          })
        );
        return { data: {}, error: null };
      } catch (err: any) {
        return { data: null, error: { message: err?.message || 'Failed to send reset code' } };
      }
    },

    async updateUser({ password, data: metaData }: { password?: string; data?: Record<string, any> }) {
      const { data: userRes } = await getUser();
      if (!userRes.user) return { data: { user: null }, error: { message: 'Not authenticated' } };
      try {
        const { userPoolId } = getCognitoConfig();
        const client = getCognitoClient();
        if (password) {
          await client.send(
            new AdminSetUserPasswordCommand({
              UserPoolId: userPoolId,
              Username: userRes.user.email || userRes.user.id,
              Password: password,
              Permanent: true,
            })
          );
        }
        if (metaData) {
          const pool = getPgPool();
          await pool.query(
            `UPDATE auth.users
             SET raw_user_meta_data = COALESCE(raw_user_meta_data, '{}'::jsonb) || $1::jsonb,
                 updated_at = now()
             WHERE id = $2::uuid`,
            [JSON.stringify(metaData), userRes.user.id]
          );
        }
        const { data: updated } = await getUser();
        return { data: { user: updated.user }, error: null };
      } catch (err: any) {
        return { data: { user: null }, error: { message: err?.message || 'Failed to update user' } };
      }
    },

    async verifyOtp({ email, token, type }: { email?: string; token: string; type?: string }) {
      try {
        const { clientId } = getCognitoConfig();
        const client = getCognitoClient();
        if (!email) return { data: { user: null, session: null }, error: { message: 'Email required' } };
        if (type === 'signup') {
          await client.send(
            new ConfirmSignUpCommand({
              ClientId: clientId,
              Username: email.trim().toLowerCase(),
              ConfirmationCode: token,
            })
          );
        }
        return { data: { user: null, session: null }, error: null };
      } catch (err: any) {
        return { data: { user: null, session: null }, error: { message: err?.message || 'OTP verification failed' } };
      }
    },

    async resend({ email }: { type?: string; email: string }) {
      try {
        const { clientId } = getCognitoConfig();
        await getCognitoClient().send(
          new ResendConfirmationCodeCommand({
            ClientId: clientId,
            Username: email.trim().toLowerCase(),
          })
        );
        return { data: {}, error: null };
      } catch (err: any) {
        return { data: null, error: { message: err?.message || 'Resend failed' } };
      }
    },

    async exchangeCodeForSession(code?: string, redirectUri?: string) {
      if (!code) {
        return { data: { user: null, session: null }, error: { message: 'Missing authorization code' } };
      }

      const googleClientId = (process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '').trim();
      const googleClientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
      if (!googleClientId || !googleClientSecret) {
        return {
          data: { user: null, session: null },
          error: { message: 'Google OAuth client credentials are not configured on the server.' },
        };
      }

      try {
        const origin = (process.env.NEXT_PUBLIC_APP_URL || 'https://www.cruciblealgo.com').replace(/\/+$/, '');
        const resolvedRedirectUri = redirectUri || `${origin}/api/auth/callback`;

        // 1. Exchange authorization code directly with Google OAuth
        const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            code,
            client_id: googleClientId,
            client_secret: googleClientSecret,
            redirect_uri: resolvedRedirectUri,
            grant_type: 'authorization_code',
          }).toString(),
          cache: 'no-store',
        });

        const tokenJson = await tokenRes.json().catch(() => ({}));
        if (!tokenRes.ok || !tokenJson.id_token) {
          return {
            data: { user: null, session: null },
            error: { message: tokenJson.error_description || tokenJson.error || 'Google token exchange failed' },
          };
        }

        // 2. Verify Google ID token
        const infoRes = await fetch(
          `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(String(tokenJson.id_token))}`,
          { cache: 'no-store' }
        );
        const info = await infoRes.json().catch(() => ({}));
        if (!infoRes.ok || info.aud !== googleClientId || info.email_verified !== 'true' || !info.email) {
          return {
            data: { user: null, session: null },
            error: { message: 'Unverified or invalid Google account token.' },
          };
        }

        const cleanEmail = String(info.email).trim().toLowerCase();
        const displayName = typeof info.name === 'string' ? info.name.trim() : undefined;

        // 3. Find or create user in AWS Cognito User Pool without overwriting any existing password
        const { userPoolId } = getCognitoConfig();
        const client = getCognitoClient();
        let cognitoSub = '';

        try {
          const existing = await client.send(
            new AdminGetUserCommand({ UserPoolId: userPoolId, Username: cleanEmail })
          );
          cognitoSub =
            existing.UserAttributes?.find((a) => a.Name === 'sub')?.Value || existing.Username || '';
        } catch {
          // Check by email filter in case the Cognito Username is a UUID
          try {
            const listed = await client.send(
              new ListUsersCommand({
                UserPoolId: userPoolId,
                Filter: `email = "${cleanEmail.replace(/"/g, '')}"`,
                Limit: 1,
              })
            );
            const matched = listed.Users?.[0];
            if (matched) {
              cognitoSub =
                matched.Attributes?.find((a) => a.Name === 'sub')?.Value || matched.Username || '';
            }
          } catch {
            // Proceed to create
          }

          if (!cognitoSub) {
            const created = await client.send(
              new AdminCreateUserCommand({
                UserPoolId: userPoolId,
                Username: cleanEmail,
                MessageAction: 'SUPPRESS',
                UserAttributes: [
                  { Name: 'email', Value: cleanEmail },
                  { Name: 'email_verified', Value: 'true' },
                  ...(displayName ? [{ Name: 'name', Value: displayName }] : []),
                ],
              })
            );
            cognitoSub =
              created.User?.Attributes?.find((a) => a.Name === 'sub')?.Value || created.User?.Username || '';
          }
        }

        if (!cognitoSub) {
          return { data: { user: null, session: null }, error: { message: 'Could not resolve Cognito user.' } };
        }

        // 4. Resolve canonical PostgreSQL user & mint signed 7-day session token
        const claims: JWTPayload = {
          sub: cognitoSub,
          email: cleanEmail,
          ...(displayName ? { name: displayName } : {}),
        };
        const user = await resolveCanonicalUser(claims);

        const secret = getOAuthSessionSecret();
        if (!secret) {
          return { data: { user: null, session: null }, error: { message: 'Session signing secret missing.' } };
        }

        const ttlSeconds = 60 * 60 * 24 * 7;
        const sessionJwt = await new SignJWT({ sub: cognitoSub, email: cleanEmail, name: displayName })
          .setProtectedHeader({ alg: 'HS256' })
          .setIssuer('crucible-google-oauth')
          .setIssuedAt()
          .setExpirationTime('7d')
          .sign(secret);

        persistTokens({
          IdToken: sessionJwt,
          ExpiresIn: ttlSeconds,
        });

        return {
          data: {
            user,
            session: {
              access_token: sessionJwt,
              id_token: sessionJwt,
              expires_at: Math.floor(Date.now() / 1000) + ttlSeconds,
              user,
            },
          },
          error: null,
        };
      } catch (err: any) {
        return {
          data: { user: null, session: null },
          error: { message: err?.message || 'Google OAuth code exchange failed' },
        };
      }
    },
  };
}

export function createCognitoAdminAdapter() {
  const pool = getPgPool();
  return {
    async listUsers({ page = 1, perPage = 100 }: { page?: number; perPage?: number } = {}) {
      try {
        const offset = Math.max(0, (page - 1) * perPage);
        const res = await pool.query(
          `SELECT id, email, raw_user_meta_data, raw_app_meta_data, email_confirmed_at, created_at, updated_at, last_sign_in_at
           FROM auth.users ORDER BY created_at DESC LIMIT $1 OFFSET $2`,
          [perPage, offset]
        );
        const users: CrucibleUser[] = res.rows.map((r) => mapRowToCrucibleUser(r));
        return { data: { users }, error: null };
      } catch (err: any) {
        return { data: { users: [] }, error: { message: err?.message || 'listUsers failed' } };
      }
    },

    async getUserById(userId: string) {
      try {
        const res = await pool.query(
          `SELECT id, email, raw_user_meta_data, raw_app_meta_data, email_confirmed_at, created_at, updated_at, last_sign_in_at
           FROM auth.users WHERE id = $1::uuid LIMIT 1`,
          [userId]
        );
        if (res.rows.length === 0) {
          return { data: { user: null }, error: { message: 'User not found' } };
        }
        return {
          data: {
            user: mapRowToCrucibleUser(res.rows[0]),
          },
          error: null,
        };
      } catch (err: any) {
        return { data: { user: null }, error: { message: err?.message || 'getUserById failed' } };
      }
    },

    async updateUserById(
      userId: string,
      attrs: { email?: string; password?: string; user_metadata?: Record<string, any>; app_metadata?: Record<string, any> }
    ) {
      try {
        if (attrs.password) {
          const { userPoolId } = getCognitoConfig();
          const u = await pool.query(`SELECT email FROM auth.users WHERE id = $1::uuid LIMIT 1`, [userId]);
          const username = u.rows[0]?.email || userId;
          await getCognitoClient().send(
            new AdminSetUserPasswordCommand({
              UserPoolId: userPoolId,
              Username: username,
              Password: attrs.password,
              Permanent: true,
            })
          );
        }
        await pool.query(
          `UPDATE auth.users
           SET email = COALESCE($1, email),
               raw_user_meta_data = COALESCE(raw_user_meta_data, '{}'::jsonb) || COALESCE($2::jsonb, '{}'::jsonb),
               raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || COALESCE($3::jsonb, '{}'::jsonb),
               updated_at = now()
           WHERE id = $4::uuid`,
          [
            attrs.email || null,
            attrs.user_metadata ? JSON.stringify(attrs.user_metadata) : null,
            attrs.app_metadata ? JSON.stringify(attrs.app_metadata) : null,
            userId,
          ]
        );
        return await this.getUserById(userId);
      } catch (err: any) {
        return { data: { user: null }, error: { message: err?.message || 'updateUserById failed' } };
      }
    },
  };
}
