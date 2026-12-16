import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';

export const COGNITO_COOKIE_NAMES = {
  idToken: 'crucible_id_token',
  accessToken: 'crucible_access_token',
  refreshToken: 'crucible_refresh_token',
} as const;

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function getConfig() {
  const region =
    process.env.AWS_COGNITO_REGION ||
    process.env.COGNITO_REGION ||
    process.env.AWS_REGION ||
    process.env.REGION ||
    'ap-south-1';
  const userPoolId = process.env.NEXT_PUBLIC_COGNITO_USER_POOL_ID || process.env.COGNITO_USER_POOL_ID || '';
  const clientId = process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID || process.env.COGNITO_CLIENT_ID || '';
  return { region, userPoolId, clientId };
}

export async function verifyCognitoTokenEdge(token: string): Promise<JWTPayload | null> {
  const { region, userPoolId } = getConfig();
  if (!token) return null;
  if (userPoolId) {
    try {
      const issuer = `https://cognito-idp.${region}.amazonaws.com/${userPoolId}`;
      let jwks = jwksCache.get(issuer);
      if (!jwks) {
        jwks = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));
        jwksCache.set(issuer, jwks);
      }
      const { payload } = await jwtVerify(token, jwks, { issuer });
      return payload;
    } catch {
      // Fall through to Crucible Google OAuth session token check
    }
  }

  const secret = (process.env.KILLSWITCH_SECRET || process.env.ENCRYPTION_KEY || '').trim();
  if (!secret) return null;
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
      issuer: 'crucible-google-oauth',
    });
    return payload;
  } catch {
    return null;
  }
}

export async function refreshCognitoTokenEdge(refreshToken: string): Promise<{
  IdToken?: string;
  AccessToken?: string;
  ExpiresIn?: number;
} | null> {
  const { region, clientId } = getConfig();
  if (!clientId || !refreshToken) return null;
  try {
    const res = await fetch(`https://cognito-idp.${region}.amazonaws.com/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-amz-json-1.1',
        'X-Amz-Target': 'AWSCognitoIdentityProviderService.InitiateAuth',
      },
      body: JSON.stringify({
        AuthFlow: 'REFRESH_TOKEN_AUTH',
        ClientId: clientId,
        AuthParameters: { REFRESH_TOKEN: refreshToken },
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.AuthenticationResult || null;
  } catch {
    return null;
  }
}
