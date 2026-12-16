import { cookies } from 'next/headers';
import { createCognitoAuthAdapter } from '@/lib/aws/cognito';
import { createPostgresQueryClient } from '@/lib/aws/postgres';
import { createSqliteQueryClient } from '@/lib/local-sqlite';
import { isSelfHosted, LOCAL_SESSION, LOCAL_USER } from '@/lib/self-hosted';

function hasPostgresConfig(): boolean {
  return Boolean(
    process.env.DATABASE_URL ||
      (process.env.AWS_RDS_HOST && process.env.AWS_RDS_MASTER_USER && process.env.AWS_RDS_MASTER_PASSWORD)
  );
}

/**
 * Server Auth + Database Client.
 * - In SELF_HOSTED mode: uses a local single-user session and local PostgreSQL
 *   (when DATABASE_URL is set) or local SQLite (when DATABASE_URL is unset).
 * - In SaaS mode (SELF_HOSTED=false): uses AWS Cognito + RDS PostgreSQL.
 */
export async function createClient(): Promise<any> {
  if (isSelfHosted()) {
    const localAuth = {
      async getUser() {
        return { data: { user: LOCAL_USER }, error: null };
      },
      async getSession() {
        return { data: { session: LOCAL_SESSION }, error: null };
      },
      async signOut() {
        return { error: null };
      },
      async refreshSession() {
        return { data: { user: LOCAL_USER, session: LOCAL_SESSION }, error: null };
      },
    };

    const dbClient = hasPostgresConfig()
      ? createPostgresQueryClient({ userId: LOCAL_USER.id, isServiceRole: false })
      : createSqliteQueryClient();

    return {
      auth: localAuth,
      from: dbClient.from.bind(dbClient),
      rpc: dbClient.rpc.bind(dbClient),
    };
  }

  const cookieStore = await cookies();

  const auth = createCognitoAuthAdapter({
    get: (name) => cookieStore.get(name)?.value,
    set: (name, value, options) => {
      try {
        cookieStore.set(name, value, options);
      } catch {
        // Handled for Server Components where cookies are read-only
      }
    },
  });

  const { data } = await auth.getUser();
  const pgClient = createPostgresQueryClient({
    userId: data.user?.id || null,
    isServiceRole: false,
  });

  return {
    auth,
    from: pgClient.from.bind(pgClient),
    rpc: pgClient.rpc.bind(pgClient),
  };
}
