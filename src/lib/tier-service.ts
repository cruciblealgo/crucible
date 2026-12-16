export type UserTierKey = 'starter' | 'pro' | 'institutional';

export interface UserTierDetails {
  key: UserTierKey;
  name: string;
  shortBadge: string;
  label: string;
  status: string;
  priceINR: number;
  billingCycle: string;
  isPaid: boolean;
  features: {
    prompts: string;
    brokers: string;
    algos: string;
    backtest: string;
    multiAsset: boolean;
    auditVault: string;
  };
}

export const TIER_CONFIGS: Record<UserTierKey, UserTierDetails> = {
  starter: {
    key: 'starter',
    name: 'Starter',
    shortBadge: 'STARTER',
    label: 'Starter Tier',
    status: 'FREE FOREVER',
    priceINR: 0,
    billingCycle: 'Free Forever',
    isPaid: false,
    features: {
      prompts: '5 / day (Builder + Copilot)',
      brokers: '1 Broker Account (Alpaca, Tradier, Public.com, Zerodha, or Dhan)',
      algos: '1 Live Portfolio (Unlimited Rebalances) + 1 Paper Bot',
      backtest: '3-Month & 1-Year',
      multiAsset: true,
      auditVault: 'Standard 30-Day Logs',
    },
  },
  pro: {
    key: 'pro',
    name: 'Pro Trader',
    shortBadge: 'PRO TRADER',
    label: 'Pro Trader',
    status: 'ACTIVE SUB',
    priceINR: 999,
    billingCycle: '₹999 / mo ($19 / mo)',
    isPaid: true,
    features: {
      prompts: '30 / day (Builder + Copilot)',
      brokers: 'Up to 3 Brokers (India + US Together)',
      algos: '5 Live Portfolios (Auto Drift + Tax-Aware) + 3 Paper Bots',
      backtest: '3-Year Deep Historical + Monte Carlo',
      multiAsset: true,
      auditVault: 'Complete Trade History & Code Export',
    },
  },
  institutional: {
    key: 'institutional',
    name: 'Advisor & Desk',
    shortBadge: 'ADVISOR DESK',
    label: 'Advisor & Desk',
    status: 'ACTIVE SUB',
    priceINR: 4999,
    billingCycle: '₹4,999 / mo ($79 / mo)',
    isPaid: true,
    features: {
      prompts: '80 / day (Builder + Copilot)',
      brokers: 'Multi-Broker Client Accounts',
      algos: '10+ Client Portfolios + 10 Paper Bots',
      backtest: 'DSR Overfitting Audit + Real TCA',
      multiAsset: true,
      auditVault: 'SEBI ISO Audit Exports & White-Label',
    },
  },
};

/**
 * Normalize a tier key from a raw value.
 * 
 * SECURITY NOTE: This is a display helper only. It normalizes valid tier values
 * for presentation. Authorization decisions MUST be made against the
 * subscriptions table (service_role-writable), not against user_metadata
 * or any client-supplied string.
 * 
 * Only exact matches for known plan identifiers are accepted.
 * Generic/magic strings like "paid", "trader", "desk", "enterprise" 
 * are NO LONGER accepted — they were a loophole.
 */
export function normalizeTierKey(rawKey?: string | null): UserTierKey {
  if (!rawKey) return 'starter';
  const clean = rawKey.toLowerCase().trim();

  // Only accept exact matches for known plan identifiers
  if (
    clean === 'institutional' ||
    clean === 'plan_institutional' ||
    clean === 'institutional desk'
  ) {
    return 'institutional';
  }

  if (
    clean === 'pro' ||
    clean === 'plan_pro' ||
    clean === 'pro trader'
  ) {
    return 'pro';
  }

  if (
    clean === 'starter' ||
    clean === 'plan_starter'
  ) {
    return 'starter';
  }

  // Unknown values default to starter — never promote
  return 'starter';
}

export function getTierDetails(tierKey?: string | null): UserTierDetails {
  const normalized = normalizeTierKey(tierKey);
  return TIER_CONFIGS[normalized] || TIER_CONFIGS.starter;
}

export const UPGRADE_URL = 'https://www.cruciblealgo.com/pricing';

export const TIER_QUOTAS: Record<
  UserTierKey,
  {
    dailyPrompts: number;
    maxBrokers: number;
    maxLivePortfolios: number;
    maxPaperBots: number;
    dsrPboAudit: boolean;
    codeExport: boolean;
    hrpAllocation: boolean;
    tcaSlippage: boolean;
    tlhFullPreview: boolean;
  }
> = {
  starter: {
    dailyPrompts: 5,
    maxBrokers: 1,
    maxLivePortfolios: 1,
    maxPaperBots: 1,
    dsrPboAudit: false,
    codeExport: false,
    hrpAllocation: false,
    tcaSlippage: false,
    tlhFullPreview: false,
  },
  pro: {
    dailyPrompts: 30,
    maxBrokers: 3,
    maxLivePortfolios: 5,
    maxPaperBots: 3,
    dsrPboAudit: true,
    codeExport: true,
    hrpAllocation: false,
    tcaSlippage: false,
    tlhFullPreview: true,
  },
  institutional: {
    dailyPrompts: 80,
    maxBrokers: 25,
    maxLivePortfolios: 25,
    maxPaperBots: 10,
    dsrPboAudit: true,
    codeExport: true,
    hrpAllocation: true,
    tcaSlippage: true,
    tlhFullPreview: true,
  },
};

export interface TierEntitlementErrorPayload {
  code: 'TIER_UPGRADE_REQUIRED' | 'QUOTA_EXCEEDED';
  error: string;
  feature: string;
  requiredTier: UserTierKey;
  currentTier: UserTierKey;
  currentUsage?: number;
  limit?: number;
  upgradeUrl: string;
}

export function buildTierEntitlementError(params: {
  feature: string;
  requiredTier: UserTierKey;
  actualTier: UserTierKey;
  currentUsage?: number;
  limit?: number;
  code?: 'TIER_UPGRADE_REQUIRED' | 'QUOTA_EXCEEDED';
}): TierEntitlementErrorPayload {
  const { feature, requiredTier, actualTier, currentUsage, limit } = params;
  const code = params.code ?? (currentUsage !== undefined && limit !== undefined ? 'QUOTA_EXCEEDED' : 'TIER_UPGRADE_REQUIRED');
  const reqLabel = TIER_CONFIGS[requiredTier].name;
  const curLabel = TIER_CONFIGS[actualTier].name;
  const quotaNote =
    currentUsage !== undefined && limit !== undefined
      ? ` Usage: ${currentUsage}/${limit}.`
      : '';
  return {
    code,
    error: `"${feature}" requires the ${reqLabel} tier (current tier: ${curLabel}).${quotaNote} Upgrade at ${UPGRADE_URL}`,
    feature,
    requiredTier,
    currentTier: actualTier,
    ...(currentUsage !== undefined ? { currentUsage } : {}),
    ...(limit !== undefined ? { limit } : {}),
    upgradeUrl: UPGRADE_URL,
  };
}

export const LIVE_PORTFOLIO_LIMITS: Record<UserTierKey, number> = {
  starter: 1,
  pro: 5,
  institutional: 25,
};

export function canActivateLivePortfolio(
  tierKey: string | null | undefined,
  currentActiveLiveCount: number,
): { allowed: boolean; tier: UserTierKey; limit: number; reason?: string } {
  const tier = normalizeTierKey(tierKey);
  const limit = LIVE_PORTFOLIO_LIMITS[tier];
  if (currentActiveLiveCount >= limit) {
    return {
      allowed: false,
      tier,
      limit,
      reason: `Your ${TIER_CONFIGS[tier].name} tier allows up to ${limit} active live portfolio${limit > 1 ? 's' : ''}. Upgrade to Pro Trader ($19/mo) to run up to 5 live portfolios across US + India brokers.`,
    };
  }
  return { allowed: true, tier, limit };
}