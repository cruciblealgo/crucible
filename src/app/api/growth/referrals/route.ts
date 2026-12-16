export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import {
  generateBrokerReferralLink,
  brokerReferralTracker,
  BROKER_PARTNER_REGISTRY,
} from '@/lib/broker-referral-engine';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const broker = searchParams.get('broker');

    if (broker) {
      const link = generateBrokerReferralLink(broker, {
        campaign: searchParams.get('campaign') || undefined,
        utmSource: searchParams.get('utmSource') || undefined,
        userId: searchParams.get('userId') || undefined,
      });

      // Track click
      const record = brokerReferralTracker.trackClick(broker, {
        userId: searchParams.get('userId') || null,
        campaign: searchParams.get('campaign') || undefined,
        utmSource: searchParams.get('utmSource') || undefined,
        clientIp: request.headers.get('x-forwarded-for') || undefined,
        userAgent: request.headers.get('user-agent') || undefined,
      });

      return NextResponse.json({
        success: true,
        referralUrl: link.referralUrl,
        partner: link.partner,
        trackedClickId: record.id,
      });
    }

    // Return all partner programs and overall attribution stats
    const stats = brokerReferralTracker.getStats();
    return NextResponse.json({
      success: true,
      partners: BROKER_PARTNER_REGISTRY,
      attributionStats: stats,
    });
  } catch (error: any) {
    console.error('[BrokerReferrals API] Error:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
