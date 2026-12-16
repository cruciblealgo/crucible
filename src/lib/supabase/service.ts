import { createPostgresQueryClient } from '@/lib/aws/postgres';
import { createCognitoAdminAdapter } from '@/lib/aws/cognito';
import { createSqliteQueryClient } from '@/lib/local-sqlite';
import { isSelfHosted, LOCAL_USER } from '@/lib/self-hosted';

function hasPostgresConfig(): boolean {
  return Boolean(
    process.env.DATABASE_URL ||
      (process.env.AWS_RDS_HOST && process.env.AWS_RDS_MASTER_USER && process.env.AWS_RDS_MASTER_PASSWORD)
  );
}

/**
 * Privileged server-only Database + Admin client.
 * - In SELF_HOSTED mode: uses local PostgreSQL (if DATABASE_URL is set) or SQLite.
 * - In SaaS mode (SELF_HOSTED=false): uses AWS RDS + Cognito Admin.
 */
let _serviceClient: any = null;

export function createServiceClient(): any {
  if (_serviceClient) return _serviceClient;

  if (isSelfHosted()) {
    const dbClient = hasPostgresConfig()
      ? createPostgresQueryClient({ isServiceRole: true })
      : createSqliteQueryClient();

    _serviceClient = {
      from: dbClient.from.bind(dbClient),
      rpc: dbClient.rpc.bind(dbClient),
      auth: {
        admin: {
          async getUserById(_id: string) {
            return { data: { user: LOCAL_USER }, error: null };
          },
          async listUsers() {
            return { data: { users: [LOCAL_USER] }, error: null };
          },
        },
      },
    };
    return _serviceClient;
  }

  const pgClient = createPostgresQueryClient({ isServiceRole: true });
  _serviceClient = {
    from: pgClient.from.bind(pgClient),
    rpc: pgClient.rpc.bind(pgClient),
    auth: {
      admin: createCognitoAdminAdapter(),
    },
  };

  return _serviceClient;
}

/** Reset the cached client in tests or after an environment change. */
export function resetServiceClient() {
  _serviceClient = null;
}
