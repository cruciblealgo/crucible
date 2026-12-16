import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/service';
import {
  verifyRebalanceToken,
  getRebalanceRecord,
  markRebalanceApproved,
} from '@/lib/rebalance-email-dispatcher';
import {
  BasketOrderItem,
  getNativeBrokerBasketUrl,
  getBrokerDisplayName,
  supportsUrlBasketHandoff,
} from '@/lib/broker-deep-links';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  const token = searchParams.get('token');
  const brokerParam = searchParams.get('broker') || 'ZERODHA';
  const shouldRedirect = searchParams.get('redirect') === 'true';

  if (!id || !token) {
    return new NextResponse(
      `<!DOCTYPE html>
      <html lang="en">
      <head><meta charset="utf-8"><title>Invalid Request — Crucible</title></head>
      <body style="background:#0b0f19;color:#f87171;font-family:sans-serif;padding:60px 20px;text-align:center;">
        <h2>❌ Missing Parameters</h2>
        <p style="color:#94a3b8;">Missing rebalance authorization ID or token.</p>
      </body></html>`,
      { status: 400, headers: { 'Content-Type': 'text/html' } }
    );
  }

  // 1. Verify Cryptographic Signature
  const isValid = verifyRebalanceToken(id, token);
  if (!isValid) {
    return new NextResponse(
      `<!DOCTYPE html>
      <html lang="en">
      <head><meta charset="utf-8"><title>Unauthorized — Crucible</title></head>
      <body style="background:#0b0f19;color:#f87171;font-family:sans-serif;padding:60px 20px;text-align:center;">
        <h2>❌ Invalid or Expired Authorization Token</h2>
        <p style="color:#94a3b8;">This rebalance approval link is invalid or has expired.</p>
        <p><a href="https://www.cruciblealgo.com/portfolio" style="color:#38bdf8;text-decoration:none;">&larr; Return to Crucible Portfolio Hub</a></p>
      </body></html>`,
      { status: 403, headers: { 'Content-Type': 'text/html' } }
    );
  }

  // 2. Client Metadata for SEBI Audit Trail
  const clientIp = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '127.0.0.1';
  const userAgent = req.headers.get('user-agent') || 'Browser';

  // 3. Retrieve Rebalance Orders (Memory Cache or Persistent Database).
  // Approval is persisted only after the order and broker handoff are validated.
  let record = getRebalanceRecord(id);
  if (!record) {
    try {
      const sb = createServiceClient();
      const { data: dbRow } = await sb
        .from('allocation_rebalance_log')
        .select('*')
        .eq('id', id)
        .maybeSingle();

      if (dbRow && dbRow.orders) {
        record = {
          id: dbRow.id,
          portfolioId: dbRow.portfolio_id,
          portfolioName: dbRow.portfolio_name || 'Portfolio Allocation',
          userId: dbRow.user_id,
          userEmail: '',
          broker: dbRow.broker || brokerParam,
          token,
          status: dbRow.status || 'APPROVED',
          data: {
            orders: dbRow.orders,
            totalTurnover: dbRow.total_turnover || 0,
            brokerBasketUrl: dbRow.broker_basket_url,
          } as any,
          createdAt: dbRow.created_at,
        };
      }
    } catch (dbErr) {
      console.warn('[Rebalance Approve DB Fetch Notice]:', dbErr);
    }
  }

  // Security & Safety: Never execute dummy fallback orders if rebalance was not found
  if (!record || !record.data?.orders || record.data.orders.length === 0) {
    return new NextResponse(
      `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Rebalance Link Expired — Crucible</title>
  <style>
    body { background: #0c0e12; color: #f1f5f9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px; box-sizing: border-box; }
    .card { background: #131720; border: 1px solid #1e2638; border-radius: 12px; padding: 36px; max-width: 500px; text-align: center; }
    h2 { color: #f87171; margin-bottom: 12px; font-size: 20px; }
    p { color: #94a3b8; font-size: 14px; line-height: 1.6; margin-bottom: 24px; }
    .btn { display: inline-block; background: #10b981; color: white; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: 600; font-size: 14px; }
  </style>
</head>
<body>
  <div class="card">
    <h2>⚠️ Rebalance Order Not Found or Expired</h2>
    <p>This rebalance link has expired or has already been submitted to your broker. Please log in to Crucible to generate a fresh rebalance preview.</p>
    <a href="/dashboard/allocator" class="btn">Return to Portfolio Dashboard</a>
  </div>
</body>
</html>`,
      { status: 410, headers: { 'Content-Type': 'text/html' } }
    );
  }

  const broker = record.broker || brokerParam;
  const brokerName = getBrokerDisplayName(broker);

  // Preserve the reviewed order type (default LIMIT — never silently upgrade a
  // reviewed LIMIT order to an uncollared MARKET order) and require a strictly
  // positive limit price on LIMIT orders.
  let basketItems: BasketOrderItem[];
  try {
    basketItems = record.data.orders.map((o) => {
      const orderType: 'MARKET' | 'LIMIT' =
        o.order_type === 'MARKET' || o.order_type === 'LIMIT' ? o.order_type : 'LIMIT';
      const shares = Math.abs(o.shares);
      if (!Number.isSafeInteger(shares) || shares <= 0) {
        throw new Error(`QTY_INVALID: Order for ${o.symbol} must have a positive whole-share quantity, received ${o.shares}`);
      }
      if (orderType === 'LIMIT' && !(typeof o.price === 'number' && Number.isFinite(o.price) && o.price > 0)) {
        throw new Error(
          'LIMIT_PRICE_REQUIRED: this draft needs an explicit, strictly positive LIMIT price, not a MARKET order.'
        );
      }
      if (o.symbol.toUpperCase().endsWith('.BO') && o.exchange !== 'BSE') {
        throw new Error(`EXCHANGE_MISMATCH: BSE symbol ${o.symbol} requires exchange: 'BSE'.`);
      }
      return {
        symbol: o.symbol,
        exchange: (o.exchange as 'NSE' | 'BSE' | undefined) || 'NSE',
        transaction_type: o.action === 'BUY' ? 'BUY' : 'SELL',
        quantity: shares,
        order_type: orderType,
        price: o.price,
        product: 'CNC',
      };
    });
  } catch (err) {
    const code = err instanceof Error && err.message.includes(':') ? err.message.split(':')[0] : 'BASKET_INVALID';
    return NextResponse.json(
      { success: false, error: code, message: err instanceof Error ? err.message : 'Invalid rebalance basket.' },
      { status: 422 },
    );
  }

  let brokerBasketUrl: string;
  try {
    // Always validate the handoff against the verified broker allowlist;
    // persisted URLs cannot bypass current execution policy.
    brokerBasketUrl = getNativeBrokerBasketUrl(broker, basketItems);
  } catch {
    return NextResponse.json(
      { success: false, error: 'BROKER_HANDOFF_NOT_VERIFIED', message: 'This broker is not enabled for basket approval.' },
      { status: 422 },
    );
  }
  const portfolioName = record.portfolioName || 'All-Weather Momentum Portfolio';
  const turnover = record.data.totalTurnover || 0;
  const approved = await markRebalanceApproved(id, { ip: clientIp, userAgent });
  if (!approved) {
    return NextResponse.json(
      { success: false, error: 'APPROVAL_PERSISTENCE_FAILED', message: 'Unable to record rebalance approval.' },
      { status: 500 },
    );
  }

  const hasNativeBasketUrl = supportsUrlBasketHandoff(broker);

  // 5. Render Institutional Confirmation & Auto-Redirect Screen (only auto-redirect when broker supports pre-filled URL baskets)
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Rebalance Approved &bull; ${hasNativeBasketUrl ? `Launching ${brokerName}` : `${brokerName} Order Review`}</title>
  ${
    shouldRedirect && hasNativeBasketUrl
      ? `<meta http-equiv="refresh" content="2;url=${brokerBasketUrl}">`
      : ''
  }
  <style>
    body {
      margin: 0;
      padding: 32px 16px;
      background-color: #07090e;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      color: #f1f5f9;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      box-sizing: border-box;
    }
    .card {
      max-width: 540px;
      width: 100%;
      background: #0f172a;
      border: 1px solid #1e293b;
      border-radius: 20px;
      padding: 36px 30px;
      text-align: center;
      box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.7);
    }
    .badge {
      display: inline-block;
      background: rgba(16, 185, 129, 0.15);
      color: #34d399;
      border: 1px solid rgba(16, 185, 129, 0.35);
      padding: 6px 16px;
      border-radius: 9999px;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      font-variant-numeric: tabular-nums lining-nums;
      margin-bottom: 20px;
    }
    h1 {
      font-size: 24px;
      font-weight: 800;
      color: #ffffff;
      margin: 0 0 8px 0;
      letter-spacing: -0.02em;
    }
    p {
      font-size: 14px;
      color: #94a3b8;
      line-height: 1.6;
      margin: 0 0 24px 0;
    }
    .order-box {
      background: #090d16;
      border: 1px solid #1e293b;
      border-radius: 12px;
      padding: 16px;
      margin-bottom: 24px;
      text-align: left;
    }
    .order-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 8px 0;
      border-bottom: 1px solid #182234;
      font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      font-variant-numeric: tabular-nums lining-nums;
      font-size: 13px;
    }
    .order-row:last-child {
      border-bottom: none;
    }
    .order-action-buy {
      color: #34d399;
      font-weight: 700;
    }
    .order-action-sell {
      color: #f87171;
      font-weight: 700;
    }
    .btn {
      display: inline-block;
      width: 100%;
      box-sizing: border-box;
      background: linear-gradient(135deg, #10b981 0%, #059669 100%);
      color: #ffffff !important;
      padding: 16px 28px;
      font-size: 15px;
      font-weight: 800;
      border-radius: 12px;
      text-decoration: none;
      letter-spacing: 0.02em;
      box-shadow: 0 10px 20px -5px rgba(16, 185, 129, 0.4);
      cursor: pointer;
    }
    .countdown {
      font-size: 12px;
      color: #64748b;
      margin-top: 14px;
      font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      font-variant-numeric: tabular-nums lining-nums;
    }
    .footer {
      margin-top: 28px;
      font-size: 11px;
      color: #475569;
      line-height: 1.5;
    }
  </style>
  <script>
    ${
      shouldRedirect && hasNativeBasketUrl
        ? `
      let seconds = 2;
      const interval = setInterval(() => {
        seconds--;
        const el = document.getElementById('count');
        if (el) el.innerText = seconds;
        if (seconds <= 0) {
          clearInterval(interval);
          window.location.href = ${JSON.stringify(brokerBasketUrl)};
        }
      }, 1000);
      `
        : ''
    }
  </script>
</head>
<body>
  <div class="card">
    <div class="badge">&check; Authorization Confirmed</div>
    <h1>Rebalance Approved</h1>
    <p>
      ${
        hasNativeBasketUrl
          ? `Your review intent has been recorded. Opening <strong>${brokerName}</strong> with your pre-assembled execution basket. Final order review, authentication, and execution occur with your broker.`
          : `Your review intent has been recorded. <strong>${brokerName}</strong> does not support external pre-filled basket URLs—use the exact order list below and click below to open ${brokerName}.`
      }
    </p>

    <div class="order-box">
      <div style="font-size:11px; color:#64748b; text-transform:uppercase; font-weight:700; margin-bottom:8px;">
        ${portfolioName} &bull; ${basketItems.length} Basket Orders
      </div>
      ${basketItems
        .map(
          (item) => `
        <div class="order-row">
          <div>
            <span class="${
              item.transaction_type === 'BUY' ? 'order-action-buy' : 'order-action-sell'
            }">${item.transaction_type}</span>
            <span style="color:#f8fafc; font-weight:700; margin-left:6px;">${item.symbol}</span>
          </div>
          <div style="color:#94a3b8;">
            ${item.quantity} qty (${item.product || 'CNC'})
          </div>
        </div>
      `
        )
        .join('')}
    </div>

    <a href="${brokerBasketUrl}" class="btn" id="launchBtn" target="_blank" rel="noopener noreferrer">
      ${hasNativeBasketUrl ? `Open in ${brokerName} (Review &amp; Execute) &rarr;` : `Open ${brokerName} Web Terminal &rarr;`}
    </a>

    ${
      shouldRedirect && hasNativeBasketUrl
        ? `<div class="countdown">Redirecting automatically in <span id="count">2</span>s...</div>`
        : ''
    }

    <div class="footer">
      Crucible Quantitative Technologies &bull; Self-Directed Retail Execution<br/>
      Review and authenticate with biometric/2FA inside your native broker app.
    </div>
  </div>
</body>
</html>`;

  return new NextResponse(html, {
    status: 200,
    headers: { 'Content-Type': 'text/html' },
  });
}

