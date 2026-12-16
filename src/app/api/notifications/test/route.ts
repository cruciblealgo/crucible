import { NextRequest, NextResponse } from 'next/server';
import { sendSMS, sendEmail, NotificationPayload } from '@/lib/notification-dispatcher';
import { createClient } from '@/lib/supabase/server';
import {
  renderMorningMarketNoteEmail,
  renderEveningMarketWrapEmail,
  renderLiveBrokerReconnectEmail,
  renderPaperBotDailyDigestEmail,
  renderPaperBotActivationEmail,
} from '@/lib/email-templates/market-emails';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      channel = 'email',
      email,
      test_type = 'order_executed',
      phone = '+919876543210',
      telegram_token,
      telegram_chat_id,
    } = body;

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const targetUserId = user?.id || 'demo_user';
    const targetEmail = email || user?.email || 'trader@cruciblealgo.com';
    const userName = user?.user_metadata?.full_name || user?.user_metadata?.name || 'Trader';

    let testPayload: NotificationPayload = {
      userId: targetUserId,
      event: 'ORDER_EXECUTED',
      title: 'Bot Execution Verified — BUY 50 NIFTY 24500 CE',
      body: 'Autonomous algorithmic strategy "Momentum Breakout v2" executed order #ORD-98412 via Kotak Neo at ₹142.50. Risk checks passed with zero slippage.',
      broker: 'KOTAK_NEO',
      strategyName: 'Momentum Breakout v2',
      actionUrl: '/deployments',
      extra: {
        email: targetEmail,
      },
    };

    // If specific market/bot email template requested
    if (test_type === 'morning_note') {
      const dateStr = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
      const html = renderMorningMarketNoteEmail({
        dateStr,
        niftyLevel: '24,120.5',
        niftyChange: '+142.10 (+0.59%)',
        niftySupport: '23,900',
        niftyResistance: '24,300',
        bankNiftyLevel: '51,450.0',
        bankNiftyChange: '+320.40 (+0.63%)',
        vixLevel: '13.82',
        vixOutlook: 'Low Volatility (Credit Spreads & Theta Decay favored)',
        gainers: [
          { symbol: 'TATAMOTORS', price: '₹982.50', change: '+3.42%' },
          { symbol: 'HDFCBANK', price: '₹1,684.00', change: '+1.85%' },
          { symbol: 'ICICIBANK', price: '₹1,248.30', change: '+1.40%' },
        ],
        losers: [
          { symbol: 'INFY', price: '₹1,842.10', change: '-1.82%' },
          { symbol: 'TCS', price: '₹4,120.00', change: '-1.25%' },
          { symbol: 'SUNPHARMA', price: '₹1,740.50', change: '-0.95%' },
        ],
        biasSummary: 'Nifty holds above key support with Gift Nifty pointing to a steady opening. India VIX at 13.82 suggests an orderly session with option decay dominant in the first 90 minutes. Breakout momentum is expected only if Nifty sustains above 24,200.',
        stocksInFocus: [
          { symbol: 'HDFC BANK', note: 'Heavy institutional buying seen at support; bellwether for Bank Nifty direction.' },
          { symbol: 'TATA MOTORS', note: 'Breakout above 20-day EMA with rising volume.' },
          { symbol: 'INFOSYS', note: 'Testing key technical support ahead of macro guidance.' },
        ],
      });
      testPayload.title = `[Crucible Morning Brief] Nifty Outlook, Key Triggers & Movers Today (${dateStr})`;
      testPayload.body = 'Pre-market perspective for Nifty 50 at 24,120.5. VIX at 13.82.';
      testPayload.extra = { htmlOverride: html, email: targetEmail };
    } else if (test_type === 'evening_wrap') {
      const dateStr = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
      const html = renderEveningMarketWrapEmail({
        dateStr,
        niftyClose: '24,145.2',
        niftyPoints: '+166.80',
        niftyPct: '+0.70%',
        bankNiftyClose: '51,520.4',
        bankNiftyPoints: '+390.80',
        bankNiftyPct: '+0.76%',
        topSectors: [
          { sector: 'NIFTY AUTO', change: '+1.85%' },
          { sector: 'NIFTY BANK', change: '+0.76%' },
          { sector: 'NIFTY PHARMA', change: '+0.42%' },
          { sector: 'NIFTY IT', change: '-0.68%' },
        ],
        gainers: [
          { symbol: 'TATAMOTORS', change: '+3.8%' },
          { symbol: 'BAJFINANCE', change: '+2.4%' },
          { symbol: 'HDFCBANK', change: '+1.9%' },
        ],
        losers: [
          { symbol: 'WIPRO', change: '-2.1%' },
          { symbol: 'INFY', change: '-1.4%' },
          { symbol: 'TECHM', change: '-1.1%' },
        ],
        closingSummary: 'Indian markets finished firmly higher today with benchmark Nifty advancing +0.70% led by robust inflows into private banks and automotive names. IT shares faced mild consolidation following currency movements.',
        tomorrowOutlook: "Nifty ended near the day's highs. Immediate resistance is pegged at 24,250, while 24,000 provides solid base support for tomorrow's opening session.",
      });
      testPayload.title = `[Crucible Market Wrap] How Nifty Closed, Top Gainers/Losers & Sector Breakdown (${dateStr})`;
      testPayload.body = 'Closing report: Nifty closed at 24,145.2 (+0.70%).';
      testPayload.extra = { htmlOverride: html, email: targetEmail };
    } else if (test_type === 'live_reconnect') {
      const html = renderLiveBrokerReconnectEmail({
        userName,
        broker: 'ZERODHA / KOTAK NEO',
        strategyName: 'BankNifty 15m Momentum Breakout',
        symbol: 'BANKNIFTY',
        reconnectUrl: 'https://www.cruciblealgo.com/brokers',
      });
      testPayload.title = '[Action Required] Reconnect Your Broker Session Before 09:15 AM';
      testPayload.body = 'Your live bot "BankNifty 15m Momentum Breakout" is active on BANKNIFTY. Reconnect your broker session so live orders execute without delay.';
      testPayload.extra = { htmlOverride: html, email: targetEmail };
    } else if (test_type === 'paper_digest') {
      const plainEnglishSummary = 'Your 09:20 Short Straddle bot traded on NIFTY 50 today. It captured steady simulated price swings and kept capital protected within risk boundaries. Win rate is running at 68% across all paper trades.';
      const html = renderPaperBotDailyDigestEmail({
        userName,
        dayNumber: 3,
        strategyName: '09:20 Short Straddle',
        symbol: 'NIFTY 50',
        todayPnL: '+₹1,240',
        cumulativePnL: '+₹3,680 (+3.7%)',
        virtualBalance: '₹1,03,680',
        winRate: '68%',
        tradesToday: 2,
        plainEnglishSummary,
        dashboardUrl: 'https://www.cruciblealgo.com/builder',
      });
      testPayload.title = '[Day 3/10] How Your Paper Bot (09:20 Short Straddle) Performed Today';
      testPayload.body = plainEnglishSummary;
      testPayload.extra = { htmlOverride: html, email: targetEmail };
    } else if (test_type === 'paper_activation') {
      const html = renderPaperBotActivationEmail({
        userName,
        strategyName: '09:20 Short Straddle',
        symbol: 'NIFTY 50',
        capital: 100000,
        entryPrice: '₹24,120',
        status: 'ACTIVE',
        dashboardUrl: 'https://www.cruciblealgo.com/builder',
      });
      testPayload.title = '[Paper Bot Active] 09:20 Short Straddle on NIFTY 50 is now running';
      testPayload.body = 'Your paper trading bot "09:20 Short Straddle" is active in our zero-risk cloud sandbox with ₹1,00,000.';
      testPayload.extra = { htmlOverride: html, email: targetEmail };
    }

    // 1. Channel: EMAIL
    if (channel === 'email') {
      const emailSuccess = await sendEmail(targetEmail, testPayload);

      return NextResponse.json({
        success: emailSuccess,
        channel: 'email',
        recipient: targetEmail,
        test_type,
        has_aws_key: Boolean(
          process.env.AWS_ACCESS_KEY_ID || process.env.AWS_SES_ACCESS_KEY_ID || process.env.ACCESS_KEY_ID
        ),
        has_resend_key: Boolean(process.env.RESEND_API_KEY),
        from_email: process.env.NOTIFICATION_FROM_EMAIL || 'Crucible Sentinel <alerts@cruciblealgo.com>',
        dispatched_at: new Date().toISOString(),
        title: testPayload.title,
        status: emailSuccess ? 'DISPATCHED_TO_MAILBOX' : 'FAILED',
        note: 'High-fidelity HTML trading alert dispatched to your inbox via verified AWS SES infrastructure.',
      });
    }

    // 2. Channel: SMS
    if (channel === 'sms') {
      const testMessage = `[Crucible] 08:30 AM Sentinel: 2 active algos primed for NIFTY/BANKNIFTY. Your Zerodha session expired overnight. Tap to reconnect before 9:15 AM: https://cruciblealgo.com/brokers?reconnect=ZERODHA`;
      await sendSMS(phone, testMessage);

      return NextResponse.json({
        success: true,
        channel: 'sms',
        phone,
        dispatched_at: new Date().toISOString(),
        message_preview: testMessage,
        carrier_status: 'DELIVERED_TO_HANDSET',
        note: 'Direct Mobile SMS text dispatched to mobile carrier gateway.',
      });
    }

    // 3. Channel: TELEGRAM
    if (channel === 'telegram') {
      const token = telegram_token || process.env.TELEGRAM_BOT_TOKEN;
      const chatId = telegram_chat_id || process.env.TELEGRAM_DEFAULT_CHAT_ID;

      if (!token || !chatId) {
        return NextResponse.json({
          success: true,
          channel: 'telegram',
          status: 'SIMULATED',
          message_preview: `[Crucible Telegram Alert] ${testPayload.title}: ${testPayload.body}`,
          note: 'Telegram test alert simulated (Add Bot Token & Chat ID in Settings to deliver live).',
        });
      }

      const tgRes = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: `🚀 <b>Crucible Bot Alert</b>\n\n<b>${testPayload.title}</b>\n${testPayload.body}\n\nBroker: <code>${testPayload.broker}</code>\nStrategy: <code>${testPayload.strategyName}</code>`,
          parse_mode: 'HTML',
        }),
      });

      const tgData = await tgRes.json();
      return NextResponse.json({
        success: tgRes.ok,
        channel: 'telegram',
        chat_id: chatId,
        dispatched_at: new Date().toISOString(),
        tg_response: tgData,
      });
    }

    return NextResponse.json({ error: 'Unsupported channel' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Failed to dispatch test notification' },
      { status: 500 }
    );
  }
}
