/**
 * Crucible Technologies — Affiliate Demat Referral & Attribution Engine
 * ====================================================================
 * 
 * Pillar VI: Monetization, Billing & Broker Revenue Attribution
 * 
 * Enables the dual-revenue monetization model:
 * 1. Crucible Platform SaaS Subscriptions (INR ₹4,999 - ₹11,799 / mo)
 * 2. Broker Demat Commission Attribution (20% - 40% recurring brokerage revenue share)
 * 
 * Supports Dhan, Zerodha, Angel One, Upstox, and Kotak Neo referral partner links.
 */

export interface BrokerReferralPartner {
  brokerId: string;
  brokerName: string;
  defaultPartnerCode: string;
  referralBaseUrl: string;
  brokerageRevenueSharePct: number;
  accountOpeningBonusInr: number;
  apiPerkDescription: string;
}

export interface ReferralAttributionRecord {
  id: string;
  userId: string | null;
  broker: string;
  partnerCode: string;
  destinationUrl: string;
  campaign?: string;
  utmSource?: string;
  clientIp?: string;
  userAgent?: string;
  clickedAt: string;
  converted: boolean;
  convertedAt?: string;
}

export const BROKER_PARTNER_REGISTRY: Record<string, BrokerReferralPartner> = {
  DHAN: {
    brokerId: 'DHAN',
    brokerName: 'Dhan (Raise Financial)',
    defaultPartnerCode: 'CRU100',
    referralBaseUrl: 'https://invite.dhan.co/?join=CRU100',
    brokerageRevenueSharePct: 30, // 30% lifetime brokerage share
    accountOpeningBonusInr: 500,
    apiPerkDescription: 'Free Unlimited API Access, 0 AMC, Sub-10ms Order Execution',
  },
  ZERODHA: {
    brokerId: 'ZERODHA',
    brokerName: 'Zerodha Kite',
    defaultPartnerCode: 'CRUCIBLE',
    referralBaseUrl: 'https://zerodha.com/open-account?c=CRUCIBLE',
    brokerageRevenueSharePct: 10, // 10% brokerage points
    accountOpeningBonusInr: 300,
    apiPerkDescription: 'India’s #1 Retail Broker, Kite Publisher 1-Click Baskets',
  },
  ANGELONE: {
    brokerId: 'ANGELONE',
    brokerName: 'Angel One SmartAPI',
    defaultPartnerCode: 'CRUANGEL',
    referralBaseUrl: 'https://angel-one.onelink.me/Wjgr/CRUANGEL',
    brokerageRevenueSharePct: 40, // 40% brokerage revenue share
    accountOpeningBonusInr: 750,
    apiPerkDescription: 'Free SmartAPI with Automated TOTP Renewals & Python SDK',
  },
  UPSTOX: {
    brokerId: 'UPSTOX',
    brokerName: 'Upstox Pro',
    defaultPartnerCode: 'CRUUPSTOX',
    referralBaseUrl: 'https://upstox.com/open-account/?f=CRUUPSTOX',
    brokerageRevenueSharePct: 30,
    accountOpeningBonusInr: 400,
    apiPerkDescription: 'Market Data Feed API v2, Protobuf Streaming & High F&O Limits',
  },
  KOTAK_NEO: {
    brokerId: 'KOTAK_NEO',
    brokerName: 'Kotak Neo',
    defaultPartnerCode: 'CRUKOTAK',
    referralBaseUrl: 'https://www.kotaksecurities.com/referral/CRUKOTAK',
    brokerageRevenueSharePct: 25,
    accountOpeningBonusInr: 0,
    apiPerkDescription: 'Zero Brokerage on Intraday Trading for Youth Under 30',
  },
};

/**
 * Generates an attributed broker Demat account opening link with UTM tagging.
 */
export function generateBrokerReferralLink(
  broker: string,
  options: {
    partnerCodeOverride?: string;
    campaign?: string;
    utmSource?: string;
    userId?: string | null;
  } = {}
): { referralUrl: string; partner: BrokerReferralPartner } {
  const normBroker = broker.toUpperCase().replace(/\s+/g, '_');
  const partnerKey =
    Object.keys(BROKER_PARTNER_REGISTRY).find((k) => k === normBroker || normBroker.includes(k)) ||
    'DHAN';

  const partner = BROKER_PARTNER_REGISTRY[partnerKey];
  const code = options.partnerCodeOverride || partner.defaultPartnerCode;
  const campaign = options.campaign || 'platform_onboarding';
  const source = options.utmSource || 'crucible_web';

  const url = new URL(partner.referralBaseUrl);
  url.searchParams.set('utm_source', source);
  url.searchParams.set('utm_medium', 'affiliate');
  url.searchParams.set('utm_campaign', campaign);
  if (options.userId) {
    url.searchParams.set('sub_id', options.userId);
  }

  return {
    referralUrl: url.toString(),
    partner,
  };
}

/**
 * In-memory attribution tracking store (persisted to database if available).
 */
class BrokerReferralTracker {
  private clicks: ReferralAttributionRecord[] = [];

  public trackClick(
    broker: string,
    options: {
      userId?: string | null;
      campaign?: string;
      utmSource?: string;
      clientIp?: string;
      userAgent?: string;
    } = {}
  ): ReferralAttributionRecord {
    const { referralUrl, partner } = generateBrokerReferralLink(broker, options);

    const record: ReferralAttributionRecord = {
      id: `ref_${Date.now()}_${Math.random().toString(36).substring(7)}`,
      userId: options.userId || null,
      broker: partner.brokerId,
      partnerCode: partner.defaultPartnerCode,
      destinationUrl: referralUrl,
      campaign: options.campaign,
      utmSource: options.utmSource,
      clientIp: options.clientIp || '127.0.0.1',
      userAgent: options.userAgent || 'Crucible-Client',
      clickedAt: new Date().toISOString(),
      converted: false,
    };

    this.clicks.push(record);
    if (this.clicks.length > 1000) this.clicks.shift(); // retain last 1,000

    return record;
  }

  public getStats(): {
    totalClicks: number;
    clicksByBroker: Record<string, number>;
    estimatedPotentialRevenueInr: number;
  } {
    const clicksByBroker: Record<string, number> = {};
    let potentialRevenue = 0;

    for (const c of this.clicks) {
      clicksByBroker[c.broker] = (clicksByBroker[c.broker] || 0) + 1;
      const partner = BROKER_PARTNER_REGISTRY[c.broker];
      if (partner) {
        // Average retail algorithmic trader generates ~₹1,500/month brokerage
        const avgMonthlyBrokerage = 1500;
        potentialRevenue += (avgMonthlyBrokerage * partner.brokerageRevenueSharePct) / 100;
      }
    }

    return {
      totalClicks: this.clicks.length,
      clicksByBroker,
      estimatedPotentialRevenueInr: Math.round(potentialRevenue),
    };
  }

  public reset(): void {
    this.clicks = [];
  }
}

export const brokerReferralTracker = new BrokerReferralTracker();
