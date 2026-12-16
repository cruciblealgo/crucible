import { createClient } from '@/lib/supabase/server';
import { NextRequest, NextResponse } from 'next/server';
import { secureLog } from '@/lib/secure-logger';

export type AdminRole = 'superadmin' | 'support' | 'readonly';

export interface AdminUser {
  id: string;
  user_id: string;
  role: AdminRole;
  permissions: Record<string, Record<string, boolean>>;
  is_active: boolean;
}

export interface AdminPermissionCheck {
  resource: string;
  action: string;
}

const ADMIN_API_PATHS = [
  '/api/admin/',
];

function isAdminApiPath(path: string): boolean {
  return ADMIN_API_PATHS.some(p => path.startsWith(p));
}

async function getAdminUser(userId: string): Promise<AdminUser | null> {
  const supabase = await createClient();
  
  const { data, error } = await supabase
    .from('admin_users')
    .select('id, user_id, role, permissions, is_active')
    .eq('user_id', userId)
    .eq('is_active', true)
    .single();

  if (error || !data) return null;

  return {
    id: data.id,
    user_id: data.user_id,
    role: data.role as AdminRole,
    permissions: data.permissions as Record<string, Record<string, boolean>>,
    is_active: data.is_active,
  };
}

function hasPermission(admin: AdminUser, check: AdminPermissionCheck): boolean {
  // Superadmin has all permissions
  if (admin.role === 'superadmin') return true;

  // Check granular permissions
  const resourcePerms = admin.permissions?.[check.resource];
  if (!resourcePerms) return false;

  return resourcePerms[check.action] === true || resourcePerms['*'] === true;
}

export async function requireAdmin(
  req: NextRequest,
  checks: AdminPermissionCheck[] = []
): Promise<{ admin: AdminUser | null; response: NextResponse | null }> {
  if (!isAdminApiPath(req.nextUrl.pathname)) {
    return { admin: null, response: null };
  }

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return {
        admin: null,
        response: NextResponse.json(
          { error: 'Authentication required for admin access.' },
          { status: 401 }
        ),
      };
    }

    const admin = await getAdminUser(user.id);

    if (!admin) {
      secureLog.warn('Unauthorized admin access attempt', {
        userId: user.id,
        email: user.email,
        path: req.nextUrl.pathname,
      });
      return {
        admin: null,
        response: NextResponse.json(
          { error: 'Admin privileges required.' },
          { status: 403 }
        ),
      };
    }

    // Check specific permissions if required
    for (const check of checks) {
      if (!hasPermission(admin, check)) {
        secureLog.warn('Admin permission denied', {
          userId: user.id,
          resource: check.resource,
          action: check.action,
          path: req.nextUrl.pathname,
        });
        return {
          admin: null as any,
          response: NextResponse.json({
            error: `Permission denied: ${check.resource}:${check.action}`,
            required: check,
          }, { status: 403 }),
        };
      }
    }

    return { admin, response: null };
  } catch (err) {
    secureLog.error('Admin auth check error', { error: String(err) });
    return {
      admin: null,
      response: NextResponse.json(
        { error: 'Admin verification failed.' },
        { status: 500 }
      ),
    };
  }
}

export function createAdminHandler(
  handler: (req: NextRequest, admin: AdminUser) => Promise<NextResponse>,
  requiredPermissions: AdminPermissionCheck[] = []
) {
  return async (req: NextRequest) => {
    const { admin, response } = await requireAdmin(req, requiredPermissions);
    
    if (response) return response;
    
    return handler(req, admin!);
  };
}

// Specific permission helpers
export const AdminPermissions = {
  users: {
    view: { resource: 'users', action: 'view' },
    suspend: { resource: 'users', action: 'suspend' },
    updateTier: { resource: 'users', action: 'update_tier' },
    delete: { resource: 'users', action: 'delete' },
  },
  strategies: {
    view: { resource: 'strategies', action: 'view' },
    deploy: { resource: 'strategies', action: 'deploy' },
    delete: { resource: 'strategies', action: 'delete' },
    audit: { resource: 'strategies', action: 'audit' },
  },
  brokers: {
    view: { resource: 'brokers', action: 'view' },
    test: { resource: 'brokers', action: 'test' },
    configure: { resource: 'brokers', action: 'configure' },
    disconnect: { resource: 'brokers', action: 'disconnect' },
  },
  subscriptions: {
    view: { resource: 'subscriptions', action: 'view' },
    pause: { resource: 'subscriptions', action: 'pause' },
    cancel: { resource: 'subscriptions', action: 'cancel' },
    modify: { resource: 'subscriptions', action: 'modify' },
  },
  system: {
    health: { resource: 'system', action: 'health' },
    metrics: { resource: 'system', action: 'metrics' },
    config: { resource: 'system', action: 'config' },
    killSwitch: { resource: 'system', action: 'kill_switch' },
  },
  audit: {
    view: { resource: 'audit', action: 'view' },
    export: { resource: 'audit', action: 'export' },
  },
  billing: {
    view: { resource: 'billing', action: 'view' },
    refund: { resource: 'billing', action: 'refund' },
    cancelSubscription: { resource: 'billing', action: 'cancel_subscription' },
  },
  beta: {
    view: { resource: 'beta', action: 'view' },
    manageCohorts: { resource: 'beta', action: 'manage_cohorts' },
  },
} as const;

export async function logAdminAction(
  adminUserId: string,
  action: string,
  resource: string,
  details?: Record<string, unknown>,
) {
  try {
    const supabase = await createClient();
    await supabase
      .from('admin_audit_log')
      .insert({
        user_id: adminUserId,
        action,
        resource,
        details: details || {},
        timestamp: new Date().toISOString(),
      });
  } catch (err) {
    console.error('[Admin Audit Log Error]:', err);
  }
}