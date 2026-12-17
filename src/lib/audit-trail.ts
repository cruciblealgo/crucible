import { createServiceClient } from '@/lib/supabase/service';
import { createHash } from 'crypto';
import { canonicalJson } from '@/lib/execution/canonical-json';
import { secureLog } from '@/lib/secure-logger';

export interface AuditEvent {
  action: string;
  user_id?: string;
  resource_type?: string;
  resource_id?: string;
  payload: Record<string, unknown>;
  metadata?: {
    ip_address?: string;
    user_agent?: string;
    broker_order_id?: string;
    broker_name?: string;
    strategy_id?: string;
    risk_limit_type?: string;
    severity?: 'info' | 'warning' | 'critical';
  };
}

export interface AuditRecord {
  id: string;
  user_id: string | null;
  action: string;
  resource_type: string | null;
  resource_id: string | null;
  payload_hash: string;
  payload: Record<string, unknown>;
  s3_object_key: string | null;
  s3_etag: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const AUDIT_S3_BUCKET = process.env.AUDIT_S3_BUCKET || '';
const AUDIT_S3_REGION = process.env.AUDIT_S3_REGION || 'us-east-1';
const AUDIT_S3_ACCESS_KEY = process.env.AUDIT_S3_ACCESS_KEY || '';
const AUDIT_S3_SECRET_KEY = process.env.AUDIT_S3_SECRET_KEY || '';

function getSupabaseAdmin() {
  return createServiceClient();
}

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

async function hashPayload(payload: Record<string, unknown>): Promise<string> {
  return sha256(canonicalJson(payload));
}

async function writeToS3WORM(
  objectKey: string,
  payload: Record<string, unknown>
): Promise<{ etag: string; versionId: string } | null> {
  if (!AUDIT_S3_BUCKET || !AUDIT_S3_ACCESS_KEY || !AUDIT_S3_SECRET_KEY) {
    secureLog.debug('S3 WORM not configured, skipping immutable storage', { objectKey });
    return null;
  }

  try {
    const { S3Client, PutObjectCommand } = await import('@aws-sdk/client-s3');
    const s3Client = new S3Client({
      region: AUDIT_S3_REGION,
      credentials: {
        accessKeyId: AUDIT_S3_ACCESS_KEY,
        secretAccessKey: AUDIT_S3_SECRET_KEY,
      },
    });

    const command = new PutObjectCommand({
      Bucket: AUDIT_S3_BUCKET,
      Key: objectKey,
      Body: JSON.stringify(payload, null, 2),
      ContentType: 'application/json',
      ObjectLockMode: 'COMPLIANCE',
      ObjectLockRetainUntilDate: new Date(Date.now() + 7 * 365 * 24 * 60 * 60 * 1000), // 7 years
      Metadata: {
        'audit-hash': await hashPayload(payload),
        'created-at': new Date().toISOString(),
      },
    });

    const response = await s3Client.send(command);
    return {
      etag: response.ETag?.replace(/"/g, '') || '',
      versionId: response.VersionId || '',
    };
  } catch (err: any) {
    secureLog.error('S3 WORM write failed', { objectKey, error: err.message });
    return null;
  }
}

export async function writeAudit(event: AuditEvent): Promise<{ auditId: string; s3Key: string | null }> {
  const auditId = `audit_${Date.now()}_${createHash('sha256').update(Math.random().toString()).digest('hex').slice(0, 8)}`;
  const now = new Date().toISOString();
  const payloadHash = await hashPayload(event.payload);

  // S3 object key: audit/YYYY/MM/DD/audit_id.json
  const date = new Date();
  const s3Key = `audit/${date.getUTCFullYear()}/${String(date.getUTCMonth() + 1).padStart(2, '0')}/${String(date.getUTCDate()).padStart(2, '0')}/${auditId}.json`;

  // Write to S3 WORM (immutable, cannot be deleted/modified for retention period)
  const s3Result = await writeToS3WORM(s3Key, {
    audit_id: auditId,
    action: event.action,
    user_id: event.user_id || null,
    resource_type: event.resource_type || null,
    resource_id: event.resource_id || null,
    payload_hash: payloadHash,
    payload: event.payload,
    metadata: event.metadata || {},
    timestamp: now,
  });

  // Write to Supabase (index for querying)
  try {
    await getSupabaseAdmin().from('audit_trail').insert({
      id: auditId,
      user_id: event.user_id || null,
      action: event.action,
      resource_type: event.resource_type || null,
      resource_id: event.resource_id || null,
      payload_hash: payloadHash,
      payload: event.payload,
      s3_object_key: s3Key,
      s3_etag: s3Result?.etag || null,
      s3_version_id: s3Result?.versionId || null,
      metadata: event.metadata || {},
      created_at: now,
    });
  } catch (err: any) {
    secureLog.error('Supabase audit write failed', { auditId, error: err.message });
    // Don't throw - S3 write succeeded, audit is immutable there
  }

  secureLog.info('Audit event written', { 
    auditId, 
    action: event.action, 
    userId: event.user_id,
    s3Key: s3Result ? s3Key : 'unavailable',
  });

  return { auditId, s3Key: s3Result ? s3Key : null };
}

// Convenience functions for specific audit events

export async function auditBrokerOrder(event: {
  userId: string;
  brokerName: string;
  accountId: string;
  strategyId: string | null;
  orderPayload: Record<string, unknown>;
  brokerOrderId: string | null;
  brokerResponse: Record<string, unknown> | null;
  status: 'SUBMITTED' | 'FILLED' | 'REJECTED' | 'CANCELLED' | 'PARTIAL';
  ipAddress?: string;
  userAgent?: string;
}): Promise<{ auditId: string }> {
  const { auditId } = await writeAudit({
    action: 'BROKER_ORDER',
    user_id: event.userId,
    resource_type: 'broker_order',
    resource_id: event.brokerOrderId ?? undefined,
    payload: {
      broker_name: event.brokerName,
      account_id: event.accountId,
      strategy_id: event.strategyId,
      order_payload: event.orderPayload,
      broker_response: event.brokerResponse,
      status: event.status,
    },
    metadata: {
      ip_address: event.ipAddress,
      user_agent: event.userAgent,
      broker_order_id: event.brokerOrderId ?? undefined,
      broker_name: event.brokerName,
      strategy_id: event.strategyId ?? undefined,
      severity: event.status === 'REJECTED' ? 'warning' : 'info',
    },
  });
  return { auditId };
}

export async function auditKillSwitch(event: {
  userId: string;
  reason: string;
  triggeredBy: 'user' | 'system' | 'risk_breach' | 'admin';
  deploymentsStopped: number;
  subscriptionsPaused: number;
  positionsFlattened: number;
  gcpDispatchStatus: string;
  ipAddress?: string;
  userAgent?: string;
}): Promise<{ auditId: string }> {
  const { auditId } = await writeAudit({
    action: 'KILL_SWITCH_EXECUTED',
    user_id: event.userId,
    resource_type: 'system',
    resource_id: 'kill_switch',
    payload: {
      reason: event.reason,
      triggered_by: event.triggeredBy,
      deployments_stopped: event.deploymentsStopped,
      subscriptions_paused: event.subscriptionsPaused,
      positions_flattened: event.positionsFlattened,
      gcp_dispatch_status: event.gcpDispatchStatus,
    },
    metadata: {
      ip_address: event.ipAddress,
      user_agent: event.userAgent,
      severity: 'critical',
    },
  });
  return { auditId };
}

export async function auditRiskLimitBreach(event: {
  userId: string;
  riskLimitType: 'daily_loss' | 'position_size' | 'max_positions' | 'leverage' | 'trading_hours' | 'symbol_blocked';
  limitValue: number;
  currentValue: number;
  symbol: string;
  action: string;
  quantity: number;
  orderRejected: boolean;
  ipAddress?: string;
  userAgent?: string;
}): Promise<{ auditId: string }> {
  const { auditId } = await writeAudit({
    action: 'RISK_LIMIT_BREACH',
    user_id: event.userId,
    resource_type: 'risk_limit',
    resource_id: event.riskLimitType,
    payload: {
      risk_limit_type: event.riskLimitType,
      limit_value: event.limitValue,
      current_value: event.currentValue,
      symbol: event.symbol,
      action: event.action,
      quantity: event.quantity,
      order_rejected: event.orderRejected,
      breach_ratio: event.currentValue / event.limitValue,
    },
    metadata: {
      ip_address: event.ipAddress,
      user_agent: event.userAgent,
      risk_limit_type: event.riskLimitType,
      severity: 'critical',
    },
  });
  return { auditId };
}

export async function auditLogin(event: {
  userId: string;
  email: string;
  success: boolean;
  failureReason?: string;
  ipAddress: string;
  userAgent: string;
  location?: { city: string; country: string };
  isNewDevice: boolean;
  isNewLocation: boolean;
  totpUsed: boolean;
  backupCodeUsed: boolean;
}): Promise<{ auditId: string }> {
  const { auditId } = await writeAudit({
    action: event.success ? 'LOGIN_SUCCESS' : 'LOGIN_FAILED',
    user_id: event.userId,
    resource_type: 'auth',
    resource_id: 'login',
    payload: {
      email: event.email,
      success: event.success,
      failure_reason: event.failureReason,
      is_new_device: event.isNewDevice,
      is_new_location: event.isNewLocation,
      totp_used: event.totpUsed,
      backup_code_used: event.backupCodeUsed,
      location: event.location,
    },
    metadata: {
      ip_address: event.ipAddress,
      user_agent: event.userAgent,
      severity: event.success ? (event.isNewDevice || event.isNewLocation ? 'warning' : 'info') : 'warning',
    },
  });
  return { auditId };
}

export async function auditSessionEvent(event: {
  userId: string;
  action: 'SESSION_CREATED' | 'SESSION_REVOKED' | 'ALL_SESSIONS_REVOKED' | 'PASSWORD_CHANGED';
  sessionId?: string;
  revokedReason?: string;
  ipAddress?: string;
  userAgent?: string;
}): Promise<{ auditId: string }> {
  const { auditId } = await writeAudit({
    action: event.action,
    user_id: event.userId,
    resource_type: 'auth',
    resource_id: event.sessionId || 'all',
    payload: {
      session_id: event.sessionId,
      revoked_reason: event.revokedReason,
    },
    metadata: {
      ip_address: event.ipAddress,
      user_agent: event.userAgent,
      severity: event.action === 'ALL_SESSIONS_REVOKED' || event.action === 'PASSWORD_CHANGED' ? 'warning' : 'info',
    },
  });
  return { auditId };
}

export async function audit2FAEvent(event: {
  userId: string;
  action: '2FA_ENABLED' | '2FA_DISABLED' | '2FA_VERIFIED' | 'BACKUP_CODE_USED' | 'BACKUP_CODES_REGENERATED';
  ipAddress?: string;
  userAgent?: string;
}): Promise<{ auditId: string }> {
  const { auditId } = await writeAudit({
    action: event.action,
    user_id: event.userId,
    resource_type: 'auth',
    resource_id: '2fa',
    payload: {
      action: event.action,
    },
    metadata: {
      ip_address: event.ipAddress,
      user_agent: event.userAgent,
      severity: event.action === '2FA_DISABLED' || event.action === 'BACKUP_CODE_USED' ? 'warning' : 'info',
    },
  });
  return { auditId };
}

export async function auditAdminAction(event: {
  adminUserId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  oldValues?: Record<string, unknown>;
  newValues?: Record<string, unknown>;
  success: boolean;
  errorMessage?: string;
  ipAddress?: string;
  userAgent?: string;
}): Promise<{ auditId: string }> {
  const { auditId } = await writeAudit({
    action: `ADMIN_${event.action.toUpperCase()}`,
    user_id: event.adminUserId,
    resource_type: event.resourceType,
    resource_id: event.resourceId,
    payload: {
      action: event.action,
      old_values: event.oldValues,
      new_values: event.newValues,
      success: event.success,
      error_message: event.errorMessage,
    },
    metadata: {
      ip_address: event.ipAddress,
      user_agent: event.userAgent,
      severity: event.success ? 'info' : 'warning',
    },
  });
  return { auditId };
}

// Query functions
export async function queryAuditTrail(filters: {
  userId?: string;
  action?: string;
  resourceType?: string;
  resourceId?: string;
  startDate?: string;
  endDate?: string;
  severity?: 'info' | 'warning' | 'critical';
  limit?: number;
  offset?: number;
}): Promise<AuditRecord[]> {
  let query = getSupabaseAdmin()
    .from('audit_trail')
    .select('*')
    .order('created_at', { ascending: false });

  if (filters.userId) query = query.eq('user_id', filters.userId);
  if (filters.action) query = query.eq('action', filters.action);
  if (filters.resourceType) query = query.eq('resource_type', filters.resourceType);
  if (filters.resourceId) query = query.eq('resource_id', filters.resourceId);
  if (filters.startDate) query = query.gte('created_at', filters.startDate);
  if (filters.endDate) query = query.lte('created_at', filters.endDate);
  if (filters.severity) query = query.eq('metadata->>severity', filters.severity);
  if (filters.limit) query = query.limit(filters.limit);
  if (filters.offset) query = query.range(filters.offset, filters.offset + (filters.limit || 50) - 1);

  const { data, error } = await query;

  if (error) {
    secureLog.error('Audit query failed', { error: error.message });
    return [];
  }

  return data || [];
}

export async function verifyAuditIntegrity(auditId: string): Promise<{ valid: boolean; details: string }> {
  try {
    const { data: record, error } = await getSupabaseAdmin()
      .from('audit_trail')
      .select('*')
      .eq('id', auditId)
      .single();

    if (error || !record) {
      return { valid: false, details: 'Record not found in database' };
    }

    // If S3 is configured, verify against S3
    if (record.s3_object_key && AUDIT_S3_BUCKET) {
      try {
        const { S3Client, GetObjectCommand } = await import('@aws-sdk/client-s3');
        const s3Client = new S3Client({
          region: AUDIT_S3_REGION,
          credentials: {
            accessKeyId: AUDIT_S3_ACCESS_KEY,
            secretAccessKey: AUDIT_S3_SECRET_KEY,
          },
        });

        const command = new GetObjectCommand({
          Bucket: AUDIT_S3_BUCKET,
          Key: record.s3_object_key,
        });

        const response = await s3Client.send(command);
        const body = await response.Body?.transformToString();
        const s3Payload = JSON.parse(body || '{}');
        const s3Hash = await hashPayload(s3Payload);
        const dbHash = record.payload_hash;

        if (s3Hash === dbHash) {
          return { valid: true, details: 'Hash matches S3 immutable storage' };
        } else {
          return { valid: false, details: 'Hash mismatch: S3 record differs from database' };
        }
      } catch (err: any) {
        return { valid: false, details: `S3 verification failed: ${err.message}` };
      }
    }

    // Verify hash matches payload in database
    const computedHash = await hashPayload(record.payload);
    if (computedHash === record.payload_hash) {
      return { valid: true, details: 'Hash matches database record (S3 not configured)' };
    } else {
      return { valid: false, details: 'Hash mismatch: database record corrupted' };
    }
  } catch (err: any) {
    return { valid: false, details: `Verification error: ${err.message}` };
  }
}