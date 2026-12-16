import { createServiceClient } from '@/lib/supabase/service';
import { secureLog } from '@/lib/secure-logger';

export interface AlertRule {
  name: string;
  description: string;
  severity: 'info' | 'warning' | 'critical';
  condition: (data: MonitoringData) => boolean;
  cooldownMinutes: number;
}

export interface MonitoringData {
  userId?: string;
  ipAddress?: string;
  action: string;
  timestamp: Date;
  metadata: Record<string, unknown>;
}

export interface Alert {
  id: string;
  ruleName: string;
  severity: 'info' | 'warning' | 'critical';
  message: string;
  userId?: string;
  ipAddress?: string;
  metadata: Record<string, unknown>;
  createdAt: string;
  acknowledged: boolean;
  acknowledgedBy?: string;
  acknowledgedAt?: string;
}

// Alert rules configuration
export const ALERT_RULES: AlertRule[] = [
  {
    name: 'unusual_login_location',
    description: 'Login from a new country or city not seen before',
    severity: 'warning',
    cooldownMinutes: 60,
    condition: (data) => {
      if (data.action !== 'LOGIN_SUCCESS') return false;
      return data.metadata.is_new_location === true || data.metadata.is_new_device === true;
    },
  },
  {
    name: 'failed_login_spike',
    description: 'Multiple failed login attempts from same IP in short period',
    severity: 'critical',
    cooldownMinutes: 15,
    condition: (data) => {
      if (data.action !== 'LOGIN_FAILED') return false;
      // Check recent failures from same IP
      return (data.metadata as Record<string, number>).recent_failures_from_ip >= 5;
    },
  },
  {
    name: 'order_volume_spike',
    description: 'Sudden spike in order volume from single account',
    severity: 'warning',
    cooldownMinutes: 30,
    condition: (data) => {
      if (data.action !== 'BROKER_ORDER') return false;
      return (data.metadata as Record<string, number>).orders_last_5min >= 50;
    },
  },
  {
    name: 'api_calls_outside_trading_hours',
    description: 'Broker API calls outside normal trading hours (IST 09:15-15:30)',
    severity: 'info',
    cooldownMinutes: 60,
    condition: (data) => {
      if (!['BROKER_ORDER', 'SIGNAL_RECEIVED'].includes(data.action)) return false;
      const hour = new Date(data.timestamp).getUTCHours();
      const minute = new Date(data.timestamp).getUTCMinutes();
      const istMinutes = (hour * 60 + minute + 330) % 1440; // UTC to IST
      const marketOpen = 9 * 60 + 15; // 09:15
      const marketClose = 15 * 60 + 30; // 15:30
      return istMinutes < marketOpen || istMinutes > marketClose;
    },
  },
  {
    name: 'kill_switch_triggered',
    description: 'Emergency kill switch activated',
    severity: 'critical',
    cooldownMinutes: 0,
    condition: (data) => data.action === 'KILL_SWITCH_EXECUTED',
  },
  {
    name: 'risk_limit_breach',
    description: 'Risk limit breached (daily loss, position size, etc.)',
    severity: 'critical',
    cooldownMinutes: 15,
    condition: (data) => data.action === 'RISK_LIMIT_BREACH',
  },
  {
    name: 'privilege_escalation',
    description: 'Admin actions that modify user permissions or critical settings',
    severity: 'warning',
    cooldownMinutes: 5,
    condition: (data) => data.action.startsWith('ADMIN_') && ['USER_SUSPEND', 'USER_TIER_CHANGE', 'RISK_LIMIT_CHANGE', 'KILL_SWITCH'].some(a => data.action.includes(a)),
  },
  {
    name: 'credential_access_anomaly',
    description: 'Broker credentials accessed from unusual IP or at unusual time',
    severity: 'warning',
    cooldownMinutes: 30,
    condition: (data) => {
      if (data.action !== 'BROKER_CREDENTIALS_ACCESSED') return false;
      return data.metadata.is_new_ip === true;
    },
  },
  {
    name: 'rapid_strategy_deployment',
    description: 'Multiple strategy deployments in short timeframe',
    severity: 'info',
    cooldownMinutes: 60,
    condition: (data) => {
      if (data.action !== 'STRATEGY_DEPLOYED') return false;
      return (data.metadata as Record<string, number>).deploys_last_hour >= 10;
    },
  },
  {
    name: 'backup_code_used',
    description: '2FA backup code used (indicates lost authenticator)',
    severity: 'warning',
    cooldownMinutes: 60,
    condition: (data) => data.action === 'BACKUP_CODE_USED',
  },
];

function getSupabaseAdmin() {
  return createServiceClient();
}

const recentAlerts = new Map<string, number>(); // ruleName -> lastAlertTimestamp

export async function evaluateAlerts(data: MonitoringData): Promise<Alert[]> {
  const triggeredAlerts: Alert[] = [];

  for (const rule of ALERT_RULES) {
    if (!rule.condition(data)) continue;

    // Check cooldown
    const lastAlert = recentAlerts.get(rule.name) || 0;
    const now = Date.now();
    if (now - lastAlert < rule.cooldownMinutes * 60 * 1000) {
      continue;
    }

    const alert: Alert = {
      id: `alert_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      ruleName: rule.name,
      severity: rule.severity,
      message: rule.description,
      userId: data.userId,
      ipAddress: data.ipAddress,
      metadata: {
        ...data.metadata,
        triggered_by: data.action,
        timestamp: data.timestamp.toISOString(),
      },
      createdAt: data.timestamp.toISOString(),
      acknowledged: false,
    };

    // Store alert
    try {
      await getSupabaseAdmin().from('security_alerts').insert({
        id: alert.id,
        rule_name: alert.ruleName,
        severity: alert.severity,
        message: alert.message,
        user_id: alert.userId,
        ip_address: alert.ipAddress,
        metadata: alert.metadata,
        created_at: alert.createdAt,
        acknowledged: false,
      });
    } catch (err: any) {
      secureLog.error('Failed to store alert', { alertId: alert.id, error: err.message });
    }

    // Update cooldown
    recentAlerts.set(rule.name, now);

    // Log critical alerts immediately
    if (rule.severity === 'critical') {
      secureLog.warn('SECURITY ALERT TRIGGERED', {
        alertId: alert.id,
        rule: rule.name,
        severity: rule.severity,
        userId: data.userId,
        ip: data.ipAddress,
      });
    }

    triggeredAlerts.push(alert);
  }

  return triggeredAlerts;
}

// Helper to track login failures per IP
export async function trackLoginFailure(ipAddress: string): Promise<number> {
  const now = new Date();
  const fiveMinAgo = new Date(now.getTime() - 5 * 60 * 1000).toISOString();

  try {
    const { count } = await getSupabaseAdmin()
      .from('login_attempts')
      .select('*', { count: 'exact', head: true })
      .eq('ip_address', ipAddress)
      .eq('success', false)
      .gte('created_at', fiveMinAgo);

    return count || 0;
  } catch {
    return 0;
  }
}

// Helper to track orders per user in last 5 minutes
export async function trackOrderVolume(userId: string): Promise<number> {
  const now = new Date();
  const fiveMinAgo = new Date(now.getTime() - 5 * 60 * 1000).toISOString();

  try {
    const { count } = await getSupabaseAdmin()
      .from('trade_logs')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId)
      .gte('timestamp', fiveMinAgo);

    return count || 0;
  } catch {
    return 0;
  }
}

// Helper to track strategy deployments per user in last hour
export async function trackStrategyDeployments(userId: string): Promise<number> {
  const now = new Date();
  const hourAgo = new Date(now.getTime() - 60 * 60 * 1000).toISOString();

  try {
    const { count } = await getSupabaseAdmin()
      .from('deployments')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId)
      .gte('created_at', hourAgo);

    return count || 0;
  } catch {
    return 0;
  }
}

// Scheduled job: Run every 5 minutes to check for patterns
export async function runSecurityMonitoring(): Promise<{ alertsTriggered: number; rulesEvaluated: number }> {
  let alertsTriggered = 0;

  try {
    // Check for accounts with unusual activity patterns
    const { data: recentOrders } = await getSupabaseAdmin()
      .from('trade_logs')
      .select('user_id, count')
      .gte('timestamp', new Date(Date.now() - 60 * 60 * 1000).toISOString())
      .eq('execution_type', 'LIVE');

    // Group by user and check for spikes
    const userOrderCounts = new Map<string, number>();
    recentOrders?.forEach((o: any) => {
      userOrderCounts.set(o.user_id, (userOrderCounts.get(o.user_id) || 0) + 1);
    });

    for (const [userId, count] of userOrderCounts) {
      if (count > 200) { // More than 200 orders/hour is unusual
        const data: MonitoringData = {
          userId,
          action: 'BROKER_ORDER',
          timestamp: new Date(),
          metadata: { orders_last_hour: count },
        };
        const alerts = await evaluateAlerts(data);
        alertsTriggered += alerts.length;
      }
    }

    // Check for IPs with many failed logins
    const { data: failedLogins } = await getSupabaseAdmin()
      .from('login_attempts')
      .select('ip_address, count')
      .eq('success', false)
      .gte('created_at', new Date(Date.now() - 15 * 60 * 1000).toISOString());

    const ipFailureCounts = new Map<string, number>();
    failedLogins?.forEach((l: any) => {
      ipFailureCounts.set(l.ip_address, (ipFailureCounts.get(l.ip_address) || 0) + 1);
    });

    for (const [ip, count] of ipFailureCounts) {
      if (count >= 10) {
        const data: MonitoringData = {
          ipAddress: ip,
          action: 'LOGIN_FAILED',
          timestamp: new Date(),
          metadata: { recent_failures_from_ip: count },
        };
        const alerts = await evaluateAlerts(data);
        alertsTriggered += alerts.length;
      }
    }

    // Check for kill switch activations in last hour
    const { data: killSwitches } = await getSupabaseAdmin()
      .from('audit_trail')
      .select('user_id, created_at')
      .eq('action', 'KILL_SWITCH_EXECUTED')
      .gte('created_at', new Date(Date.now() - 60 * 60 * 1000).toISOString());

    for (const ks of killSwitches || []) {
      const data: MonitoringData = {
        userId: ks.user_id,
        action: 'KILL_SWITCH_EXECUTED',
        timestamp: new Date(ks.created_at),
        metadata: {},
      };
      const alerts = await evaluateAlerts(data);
      alertsTriggered += alerts.length;
    }

    secureLog.info('Security monitoring cycle completed', { alertsTriggered });
  } catch (err: any) {
    secureLog.error('Security monitoring error', { error: err.message });
  }

  return { alertsTriggered, rulesEvaluated: ALERT_RULES.length };
}

// Get active alerts for dashboard
export async function getActiveAlerts(limit = 50): Promise<Alert[]> {
  try {
    const { data, error } = await getSupabaseAdmin()
      .from('security_alerts')
      .select('*')
      .eq('acknowledged', false)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) throw error;
    return data || [];
  } catch (err: any) {
    secureLog.error('Failed to fetch alerts', { error: err.message });
    return [];
  }
}

// Acknowledge alert
export async function acknowledgeAlert(alertId: string, acknowledgedBy: string): Promise<boolean> {
  try {
    const { error } = await getSupabaseAdmin()
      .from('security_alerts')
      .update({
        acknowledged: true,
        acknowledged_by: acknowledgedBy,
        acknowledged_at: new Date().toISOString(),
      })
      .eq('id', alertId);

    if (error) throw error;
    return true;
  } catch (err: any) {
    secureLog.error('Failed to acknowledge alert', { alertId, error: err.message });
    return false;
  }
}

// Notify via webhook (Slack, PagerDuty, email, etc.)
export async function sendAlertNotification(alert: Alert): Promise<void> {
  const webhookUrl = process.env.SECURITY_ALERT_WEBHOOK_URL;
  if (!webhookUrl) return;

  try {
    const severityEmoji = { critical: '🚨', warning: '⚠️', info: 'ℹ️' };
    const payload = {
      text: `${severityEmoji[alert.severity]} Security Alert: ${alert.message}`,
      blocks: [
        {
          type: 'section',
          text: {
            type: 'mrkdwn',
            text: `*${alert.message}*\nSeverity: ${alert.severity.toUpperCase()}\nUser: ${alert.userId || 'N/A'}\nIP: ${alert.ipAddress || 'N/A'}\nTime: ${alert.createdAt}`,
          },
        },
      ],
    };

    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (err: any) {
    secureLog.error('Alert notification failed', { alertId: alert.id, error: err.message });
  }
}