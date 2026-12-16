import { createClient } from '@/lib/supabase/server';
import { secureLog } from '@/lib/secure-logger';

export interface RiskLimits {
  maxPositionSize: number;
  maxDailyLoss: number;
  maxOpenPositions: number;
  maxLeverage: number;
  allowedSymbols: string[];
  blockedSymbols: string[];
  tradingHoursStart: string;
  tradingHoursEnd: string;
  timezone: string;
}

export const DEFAULT_RISK_LIMITS: RiskLimits = {
  maxPositionSize: 1000000,
  maxDailyLoss: 50000,
  maxOpenPositions: 10,
  maxLeverage: 1,
  allowedSymbols: [],
  blockedSymbols: [],
  tradingHoursStart: '09:15',
  tradingHoursEnd: '15:30',
  timezone: 'Asia/Kolkata',
};

export interface OrderValidationContext {
  userId: string;
  brokerName: string;
  accountId: string;
  symbol: string;
  action: 'BUY' | 'SELL' | 'LONG' | 'SHORT';
  orderType: 'MARKET' | 'LIMIT' | 'SL' | 'SL-M';
  quantity: number;
  price?: number;
  triggerPrice?: number;
  strategyId?: string;
}

export interface ValidationResult {
  allowed: boolean;
  reason?: string;
  adjustedQuantity?: number;
  adjustedPrice?: number;
  warnings: string[];
}

async function getUserRiskLimits(userId: string): Promise<RiskLimits> {
  const supabase = await createClient();
  
  const { data: profile } = await supabase
    .from('user_risk_limits')
    .select('*')
    .eq('user_id', userId)
    .single();

  if (!profile) return DEFAULT_RISK_LIMITS;

  return {
    maxPositionSize: profile.max_position_size || DEFAULT_RISK_LIMITS.maxPositionSize,
    maxDailyLoss: profile.max_daily_loss || DEFAULT_RISK_LIMITS.maxDailyLoss,
    maxOpenPositions: profile.max_open_positions || DEFAULT_RISK_LIMITS.maxOpenPositions,
    maxLeverage: profile.max_leverage || DEFAULT_RISK_LIMITS.maxLeverage,
    allowedSymbols: profile.allowed_symbols || DEFAULT_RISK_LIMITS.allowedSymbols,
    blockedSymbols: profile.blocked_symbols || DEFAULT_RISK_LIMITS.blockedSymbols,
    tradingHoursStart: profile.trading_hours_start || DEFAULT_RISK_LIMITS.tradingHoursStart,
    tradingHoursEnd: profile.trading_hours_end || DEFAULT_RISK_LIMITS.tradingHoursEnd,
    timezone: profile.timezone || DEFAULT_RISK_LIMITS.timezone,
  };
}

async function getSubscriptionLimits(userId: string, strategyId?: string): Promise<{ multiplier: number; maxDailyLoss?: number }> {
  const supabase = await createClient();
  
  let query = supabase
    .from('subscriptions')
    .select('multiplier, max_daily_loss')
    .eq('user_id', userId)
    .eq('status', 'active')
    .eq('execution_mode', 'LIVE_AUTO');

  if (strategyId) {
    query = query.eq('strategy_id', strategyId);
  }

  const { data: subs } = await query;

  if (!subs || subs.length === 0) {
    return { multiplier: 1, maxDailyLoss: undefined };
  }

  const totalMultiplier = subs.reduce((sum: number, s: any) => sum + (s.multiplier || 1), 0);
  const minMaxDailyLoss = subs
    .map((s: any) => s.max_daily_loss)
    .filter((v: any): v is number => v !== null && v !== undefined)
    .sort((a: number, b: number) => a - b)[0];

  return { 
    multiplier: totalMultiplier, 
    maxDailyLoss: minMaxDailyLoss 
  };
}

async function getCurrentDailyPnL(userId: string): Promise<number> {
  const supabase = await createClient();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  const { data: trades } = await supabase
    .from('trade_logs')
    .select('pnl, execution_type')
    .eq('user_id', userId)
    .eq('execution_type', 'LIVE')
    .gte('timestamp', today.toISOString());

  if (!trades) return 0;

  return trades.reduce((sum: number, t: any) => sum + (Number(t.pnl) || 0), 0);
}

async function getOpenPositionsCount(userId: string): Promise<number> {
  const supabase = await createClient();
  
  const { data: positions } = await supabase
    .from('live_positions')
    .select('id')
    .eq('user_id', userId)
    .eq('status', 'OPEN');

  return positions?.length || 0;
}

export async function validateOrderAgainstRiskLimits(
  context: OrderValidationContext
): Promise<ValidationResult> {
  const warnings: string[] = [];
  let allowed = true;
  let reason: string | undefined;
  let adjustedQuantity = context.quantity;

  try {
    const riskLimits = await getUserRiskLimits(context.userId);
    const subscriptionLimits = await getSubscriptionLimits(context.userId, context.strategyId);
    const currentDailyPnL = await getCurrentDailyPnL(context.userId);
    const openPositions = await getOpenPositionsCount(context.userId);

    const effectiveMaxDailyLoss = subscriptionLimits.maxDailyLoss || riskLimits.maxDailyLoss;
    const effectiveQuantity = context.quantity * subscriptionLimits.multiplier;

    // 1. Check daily loss limit
    if (currentDailyPnL <= -effectiveMaxDailyLoss) {
      allowed = false;
      reason = `Daily loss limit exceeded: ₹${Math.abs(currentDailyPnL).toFixed(2)} / ₹${effectiveMaxDailyLoss.toFixed(2)}`;
      secureLog.warn('Risk check failed: Daily loss limit', { userId: context.userId, currentDailyPnL, limit: effectiveMaxDailyLoss });
    }

    // 2. Check if this order would exceed daily loss (for BUY orders adding risk)
    if (allowed && ['BUY', 'LONG'].includes(context.action)) {
      const estimatedRisk = effectiveQuantity * (context.price || 0) * 0.05; // 5% estimated risk
      if (currentDailyPnL - estimatedRisk <= -effectiveMaxDailyLoss) {
        warnings.push(`Order may approach daily loss limit (current: ₹${currentDailyPnL.toFixed(2)}, limit: ₹${effectiveMaxDailyLoss.toFixed(2)})`);
      }
    }

    // 3. Check max open positions
    if (allowed && openPositions >= riskLimits.maxOpenPositions) {
      allowed = false;
      reason = `Max open positions reached: ${openPositions}/${riskLimits.maxOpenPositions}`;
      secureLog.warn('Risk check failed: Max positions', { userId: context.userId, openPositions, limit: riskLimits.maxOpenPositions });
    }

    // 4. Check position size limit
    const positionValue = effectiveQuantity * (context.price || 0);
    if (allowed && positionValue > riskLimits.maxPositionSize) {
      allowed = false;
      reason = `Position size exceeds limit: ₹${positionValue.toFixed(2)} > ₹${riskLimits.maxPositionSize.toFixed(2)}`;
      secureLog.warn('Risk check failed: Position size', { userId: context.userId, positionValue, limit: riskLimits.maxPositionSize });
    }

    // 5. Check symbol allowlist/blocklist
    if (allowed && riskLimits.allowedSymbols.length > 0) {
      const normalizedSymbol = context.symbol.toUpperCase();
      if (!riskLimits.allowedSymbols.some(s => s.toUpperCase() === normalizedSymbol)) {
        allowed = false;
        reason = `Symbol ${context.symbol} not in allowed list`;
      }
    }

    if (allowed && riskLimits.blockedSymbols.length > 0) {
      const normalizedSymbol = context.symbol.toUpperCase();
      if (riskLimits.blockedSymbols.some(s => s.toUpperCase() === normalizedSymbol)) {
        allowed = false;
        reason = `Symbol ${context.symbol} is blocked`;
      }
    }

    // 6. Check trading hours
    if (allowed) {
      const now = new Date();
      const tz = riskLimits.timezone;
      const istTime = new Date(now.toLocaleString('en-US', { timeZone: tz }));
      const currentMinutes = istTime.getHours() * 60 + istTime.getMinutes();
      
      const [startH, startM] = riskLimits.tradingHoursStart.split(':').map(Number);
      const [endH, endM] = riskLimits.tradingHoursEnd.split(':').map(Number);
      const startMinutes = startH * 60 + startM;
      const endMinutes = endH * 60 + endM;

      if (currentMinutes < startMinutes || currentMinutes > endMinutes) {
        warnings.push(`Order placed outside trading hours (${riskLimits.tradingHoursStart}-${riskLimits.tradingHoursEnd} ${tz})`);
      }
    }

    // 7. Check quantity sanity
    if (allowed && context.quantity <= 0) {
      allowed = false;
      reason = 'Quantity must be positive';
    }

    if (allowed && context.quantity > 100000) {
      warnings.push(`Unusually large quantity: ${context.quantity}`);
    }

    return { allowed, reason, adjustedQuantity, warnings };
  } catch (err: any) {
    secureLog.error('Risk validation error', { userId: context.userId, error: err.message });
    // Fail closed on validation errors
    return { 
      allowed: false, 
      reason: `Risk validation error: ${err.message}`,
      warnings: ['Risk validation system error - order rejected for safety']
    };
  }
}

export async function validateSignalFanout(
  userId: string,
  strategyId: string,
  symbol: string,
  action: string,
  quantity: number,
  multiplier: number,
  maxDailyLoss?: number
): Promise<ValidationResult> {
  const context: OrderValidationContext = {
    userId,
    brokerName: '', // Will be filled per-subscription
    accountId: '',
    symbol,
    action: action as OrderValidationContext['action'],
    orderType: 'MARKET',
    quantity: quantity * multiplier,
    strategyId,
  };

  const baseResult = await validateOrderAgainstRiskLimits(context);
  
  if (!baseResult.allowed) {
    return baseResult;
  }

  const subscriptionLimits = await getSubscriptionLimits(userId, strategyId);
  const effectiveMaxDailyLoss = maxDailyLoss || subscriptionLimits.maxDailyLoss || (await getUserRiskLimits(userId)).maxDailyLoss;
  const currentDailyPnL = await getCurrentDailyPnL(userId);

  if (currentDailyPnL <= -effectiveMaxDailyLoss) {
    return { 
      allowed: false, 
      reason: `Daily loss limit exceeded for strategy ${strategyId}: ₹${Math.abs(currentDailyPnL).toFixed(2)} / ₹${effectiveMaxDailyLoss.toFixed(2)}`,
      warnings: []
    };
  }

  return { allowed: true, warnings: baseResult.warnings };
}