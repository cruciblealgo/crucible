/**
 * Institutional Broker-Grade Email Templates for Crucible
 * Designed like high-end brokerage daily research notes (Zerodha / Kotak / Bloomberg).
 * Clean dark aesthetic (#070709 / #0f1117), crisp financial typography, zero AI slop.
 */

const BASE_STYLES = `
  body { margin: 0; padding: 24px; background-color: #070709; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #f1f5f9; -webkit-font-smoothing: antialiased; }
  .wrapper { max-width: 600px; margin: 0 auto; background: #0e1017; border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 16px; overflow: hidden; box-shadow: 0 20px 40px rgba(0, 0, 0, 0.7); }
  .brand-bar { background: #070709; padding: 18px 24px; border-bottom: 1px solid rgba(255, 255, 255, 0.08); display: flex; align-items: center; justify-content: space-between; }
  .brand-title { font-size: 13px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: #f59e0b; }
  .tag { font-size: 10px; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; padding: 3px 8px; border-radius: 6px; background: rgba(255, 255, 255, 0.05); color: #94a3b8; border: 1px solid rgba(255, 255, 255, 0.1); }
  .header { padding: 24px 28px 16px 28px; background: linear-gradient(135deg, #10131d 0%, #161a29 100%); border-bottom: 1px solid rgba(255, 255, 255, 0.06); }
  .badge-orange { display: inline-block; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; background-color: rgba(245, 158, 11, 0.12); color: #f59e0b; border: 1px solid rgba(245, 158, 11, 0.28); padding: 3px 10px; border-radius: 9999px; }
  .badge-emerald { display: inline-block; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; background-color: rgba(16, 185, 129, 0.12); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.28); padding: 3px 10px; border-radius: 9999px; }
  .badge-sky { display: inline-block; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; background-color: rgba(56, 189, 248, 0.12); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.28); padding: 3px 10px; border-radius: 9999px; }
  .badge-rose { display: inline-block; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; background-color: rgba(244, 63, 94, 0.12); color: #fb7185; border: 1px solid rgba(244, 63, 94, 0.28); padding: 3px 10px; border-radius: 9999px; }
  .title { margin: 12px 0 4px 0; font-size: 20px; font-weight: 800; color: #ffffff; letter-spacing: -0.02em; line-height: 1.3; }
  .subtitle { font-size: 12px; color: #94a3b8; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }
  .content { padding: 24px 28px; }
  .card { background: #07080c; border: 1px solid rgba(255, 255, 255, 0.06); border-radius: 12px; padding: 16px; margin-bottom: 16px; }
  .card-title { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: 700; letter-spacing: 0.08em; margin-bottom: 10px; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }
  .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .stat-box { background: #0b0d14; border: 1px solid rgba(255, 255, 255, 0.06); padding: 12px; border-radius: 10px; text-align: left; }
  .stat-label { font-size: 10px; color: #64748b; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; text-transform: uppercase; }
  .stat-value { font-size: 16px; font-weight: 700; color: #ffffff; margin-top: 4px; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }
  .table { width: 100%; border-collapse: collapse; font-size: 12px; }
  .table th { text-align: left; padding: 8px 10px; color: #64748b; font-size: 10px; text-transform: uppercase; border-bottom: 1px solid rgba(255,255,255,0.06); font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }
  .table td { padding: 9px 10px; border-bottom: 1px solid rgba(255,255,255,0.04); }
  .table tr:last-child td { border-bottom: none; }
  .green { color: #10b981; font-weight: 700; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }
  .red { color: #f43f5e; font-weight: 700; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }
  .btn-container { text-align: center; margin: 24px 0 12px 0; }
  .btn-primary { display: inline-block; background-color: #f59e0b; color: #000000 !important; font-weight: 700; font-size: 13px; padding: 12px 28px; border-radius: 10px; text-decoration: none; box-shadow: 0 4px 12px rgba(245, 158, 11, 0.2); }
  .footer { padding: 20px 28px; background: #050608; border-top: 1px solid rgba(255, 255, 255, 0.06); font-size: 11px; color: #64748b; text-align: center; line-height: 1.6; }
`;

export interface MorningMarketData {
  dateStr: string;
  niftyLevel: string;
  niftyChange: string;
  niftySupport: string;
  niftyResistance: string;
  bankNiftyLevel: string;
  bankNiftyChange: string;
  vixLevel: string;
  vixOutlook: string;
  gainers: Array<{ symbol: string; price: string; change: string }>;
  losers: Array<{ symbol: string; price: string; change: string }>;
  biasSummary: string;
  stocksInFocus: Array<{ symbol: string; note: string }>;
}

export function renderMorningMarketNoteEmail(data: MorningMarketData): string {
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Crucible Morning Note — ${data.dateStr}</title>
  <style>${BASE_STYLES}</style>
</head>
<body>
  <div class="wrapper">
    <div class="brand-bar">
      <span class="brand-title">CRUCIBLE QUANT DESK</span>
      <span class="tag">08:45 AM IST · PRE-MARKET</span>
    </div>
    
    <div class="header">
      <span class="badge-orange">Morning Market Perspective</span>
      <h1 class="title">Nifty Outlook, Key Triggers &amp; Movers Today</h1>
      <div class="subtitle">${data.dateStr} &bull; Indian Markets Opening Setup</div>
    </div>

    <div class="content">
      <!-- 1. Market Snapshot -->
      <div class="grid-2" style="margin-bottom: 16px;">
        <div class="stat-box">
          <div class="stat-label">NIFTY 50 (Prev Close)</div>
          <div class="stat-value">${data.niftyLevel} <span style="font-size:12px; color:${data.niftyChange.startsWith('-') ? '#f43f5e' : '#10b981'};">${data.niftyChange}</span></div>
          <div style="font-size:10px; color:#64748b; margin-top:4px; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">Range: ${data.niftySupport} - ${data.niftyResistance}</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">BANK NIFTY</div>
          <div class="stat-value">${data.bankNiftyLevel} <span style="font-size:12px; color:${data.bankNiftyChange.startsWith('-') ? '#f43f5e' : '#10b981'};">${data.bankNiftyChange}</span></div>
          <div style="font-size:10px; color:#64748b; margin-top:4px; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">India VIX: ${data.vixLevel}</div>
        </div>
      </div>

      <!-- 2. Today's Perspective in Plain Words -->
      <div class="card" style="background:#111420; border-color:rgba(245,158,11,0.25);">
        <div class="card-title" style="color:#f59e0b;">Today's Setup in Simple Words</div>
        <div style="font-size:13px; line-height:1.6; color:#e2e8f0;">
          ${data.biasSummary}
        </div>
      </div>

      <!-- 3. Top Movers from Yesterday -->
      <div class="card">
        <div class="card-title">Top Movers from Yesterday's Session</div>
        <table class="table">
          <thead>
            <tr><th>Top Gainers</th><th>Price</th><th>Change</th><th>Top Losers</th><th>Price</th><th>Change</th></tr>
          </thead>
          <tbody>
            ${[0, 1, 2].map(i => {
              const g = data.gainers[i] || { symbol: '-', price: '-', change: '-' };
              const l = data.losers[i] || { symbol: '-', price: '-', change: '-' };
              return `
                <tr>
                  <td style="font-weight:600; color:#fff;">${g.symbol}</td>
                  <td style="color:#94a3b8; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${g.price}</td>
                  <td class="green">${g.change}</td>
                  <td style="font-weight:600; color:#fff;">${l.symbol}</td>
                  <td style="color:#94a3b8; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${l.price}</td>
                  <td class="red">${l.change}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>

      <!-- 4. Stocks in Focus -->
      <div class="card">
        <div class="card-title">Stocks in Focus for Today's Open</div>
        <table class="table">
          <tbody>
            ${data.stocksInFocus.map(s => `
              <tr>
                <td style="font-weight:700; color:#ffffff; width:30%;">${s.symbol}</td>
                <td style="color:#94a3b8;">${s.note}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      <div class="btn-container">
        <a href="https://www.cruciblealgo.com/builder" class="btn-primary">Open Strategy Studio &amp; Plan Rules &rarr;</a>
      </div>
    </div>

    <div class="footer">
      Crucible Quantitative Fleet &bull; Automated Execution &amp; Risk Sentinel<br/>
      Market data is compiled for informational and educational purposes. You can customize alert frequency in your settings.
    </div>
  </div>
</body>
</html>
  `;
}

export interface PostMarketData {
  dateStr: string;
  niftyClose: string;
  niftyPoints: string;
  niftyPct: string;
  bankNiftyClose: string;
  bankNiftyPoints: string;
  bankNiftyPct: string;
  topSectors: Array<{ sector: string; change: string }>;
  gainers: Array<{ symbol: string; change: string }>;
  losers: Array<{ symbol: string; change: string }>;
  closingSummary: string;
  tomorrowOutlook: string;
}

export function renderEveningMarketWrapEmail(data: PostMarketData): string {
  const isNiftyGreen = !data.niftyPoints.startsWith('-');

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Crucible Market Wrap — ${data.dateStr}</title>
  <style>${BASE_STYLES}</style>
</head>
<body>
  <div class="wrapper">
    <div class="brand-bar">
      <span class="brand-title">CRUCIBLE QUANT DESK</span>
      <span class="tag">03:45 PM IST · POST-MARKET</span>
    </div>
    
    <div class="header">
      <span class="${isNiftyGreen ? 'badge-emerald' : 'badge-rose'}">Closing Summary</span>
      <h1 class="title">How Nifty Closed: Top Movers &amp; Sector Breakdown</h1>
      <div class="subtitle">${data.dateStr} &bull; End-of-Day Market Attribution</div>
    </div>

    <div class="content">
      <!-- 1. Closing Numbers -->
      <div class="grid-2" style="margin-bottom: 16px;">
        <div class="stat-box">
          <div class="stat-label">NIFTY 50 CLOSE</div>
          <div class="stat-value">${data.niftyClose} <span style="font-size:12px; color:${isNiftyGreen ? '#10b981' : '#f43f5e'};">${data.niftyPoints} (${data.niftyPct})</span></div>
        </div>
        <div class="stat-box">
          <div class="stat-label">BANK NIFTY CLOSE</div>
          <div class="stat-value">${data.bankNiftyClose} <span style="font-size:12px; color:${data.bankNiftyPoints.startsWith('-') ? '#f43f5e' : '#10b981'};">${data.bankNiftyPoints} (${data.bankNiftyPct})</span></div>
        </div>
      </div>

      <!-- 2. What Happened in Plain Words -->
      <div class="card" style="background:#111420; border-color:rgba(56,189,248,0.25);">
        <div class="card-title" style="color:#38bdf8;">Today's Session in Simple Words</div>
        <div style="font-size:13px; line-height:1.6; color:#e2e8f0;">
          ${data.closingSummary}
        </div>
      </div>

      <!-- 3. Sector Leaderboard -->
      <div class="card">
        <div class="card-title">Sector Breadth Today</div>
        <div class="grid-2">
          ${data.topSectors.map(s => `
            <div style="background:#0b0d14; padding:8px 12px; border-radius:8px; display:flex; justify-content:space-between; align-items:center;">
              <span style="font-size:11px; font-weight:600; color:#fff;">${s.sector}</span>
              <span class="${s.change.startsWith('-') ? 'red' : 'green'}">${s.change}</span>
            </div>
          `).join('')}
        </div>
      </div>

      <!-- 4. Top Gainers and Losers -->
      <div class="card">
        <div class="card-title">Day's Final Leaderboard</div>
        <table class="table">
          <thead>
            <tr><th>Top Gainers</th><th>Gain</th><th>Top Losers</th><th>Loss</th></tr>
          </thead>
          <tbody>
            ${[0, 1, 2].map(i => {
              const g = data.gainers[i] || { symbol: '-', change: '-' };
              const l = data.losers[i] || { symbol: '-', change: '-' };
              return `
                <tr>
                  <td style="font-weight:600; color:#fff;">${g.symbol}</td>
                  <td class="green">${g.change}</td>
                  <td style="font-weight:600; color:#fff;">${l.symbol}</td>
                  <td class="red">${l.change}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>

      <!-- 5. Tomorrow Outlook -->
      <div class="card">
        <div class="card-title">Tomorrow's Setup to Watch</div>
        <div style="font-size:12px; color:#cbd5e1; line-height:1.5;">
          ${data.tomorrowOutlook}
        </div>
      </div>

      <div class="btn-container">
        <a href="https://www.cruciblealgo.com/chart" class="btn-primary">Review Daily Charts in Studio &rarr;</a>
      </div>
    </div>

    <div class="footer">
      Crucible Quantitative Fleet &bull; Automated Execution &amp; Risk Sentinel<br/>
      Sent daily at 03:45 PM IST following market close.
    </div>
  </div>
</body>
</html>
  `;
}

export interface LiveBrokerReconnectData {
  userName?: string;
  broker: string;
  strategyName: string;
  symbol: string;
  reconnectUrl: string;
}

export function renderLiveBrokerReconnectEmail(data: LiveBrokerReconnectData): string {
  const name = data.userName || 'Trader';

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Action Required: Reconnect ${data.broker} Session</title>
  <style>${BASE_STYLES}</style>
</head>
<body>
  <div class="wrapper">
    <div class="brand-bar">
      <span class="brand-title">CRUCIBLE RISK SENTINEL</span>
      <span class="tag" style="background:rgba(244,63,94,0.15); color:#f43f5e; border-color:rgba(244,63,94,0.3);">LIVE BROKER ALERT</span>
    </div>
    
    <div class="header">
      <span class="badge-rose">Action Required Before 09:15 AM</span>
      <h1 class="title">Reconnect Your ${data.broker} Session</h1>
      <div class="subtitle">Indian Exchange Daily Authentication Mandate</div>
    </div>

    <div class="content">
      <p style="font-size:14px; line-height:1.6; color:#cbd5e1; margin-top:0;">
        Good morning ${name}. You have an active live trading strategy on Crucible:
      </p>

      <div class="card" style="background:#131520; border-color:rgba(244,63,94,0.3);">
        <table class="table">
          <tr><td style="color:#64748b; width:35%; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">STRATEGY</td><td style="font-weight:700; color:#fff;">${data.strategyName}</td></tr>
          <tr><td style="color:#64748b; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">INSTRUMENT</td><td style="color:#38bdf8; font-weight:700; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${data.symbol}</td></tr>
          <tr><td style="color:#64748b; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">BROKER</td><td style="color:#f59e0b; font-weight:700;">${data.broker}</td></tr>
          <tr><td style="color:#64748b; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">STATUS</td><td style="color:#f43f5e; font-weight:700;">AUTH REQUIRED</td></tr>
        </table>
      </div>

      <p style="font-size:13px; line-height:1.6; color:#94a3b8;">
        Indian exchanges require daily authentication for automated broker trading. Please click below to refresh your token before 09:15 AM so your live strategy does not miss market open signals.
      </p>

      <div class="btn-container">
        <a href="${data.reconnectUrl}" class="btn-primary" style="background:#f43f5e; color:#ffffff !important;">Reconnect ${data.broker} Session Now &rarr;</a>
      </div>
    </div>

    <div class="footer">
      This email was sent exclusively because you have active live automated strategies deployed. If your strategy is paused, you will not receive this alert.
    </div>
  </div>
</body>
</html>
  `;
}

export interface PaperBotActivationData {
  userName?: string;
  strategyName: string;
  symbol: string;
  capital: number;
  entryPrice?: string;
  status: string;
  dashboardUrl: string;
}

export function renderPaperBotActivationEmail(data: PaperBotActivationData): string {
  const name = data.userName || 'Trader';

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Paper Trading Bot Activated — ${data.strategyName}</title>
  <style>${BASE_STYLES}</style>
</head>
<body>
  <div class="wrapper">
    <div class="brand-bar">
      <span class="brand-title">CRUCIBLE PAPER SANDBOX</span>
      <span class="tag" style="color:#10b981; border-color:rgba(16,185,129,0.3);">ACTIVE &amp; WORKING</span>
    </div>
    
    <div class="header">
      <span class="badge-emerald">Virtual Execution Active</span>
      <h1 class="title">${data.strategyName} is Live in Sandbox</h1>
      <div class="subtitle">Zero-Risk Simulation &bull; Authentic Market Ticks</div>
    </div>

    <div class="content">
      <p style="font-size:14px; line-height:1.6; color:#cbd5e1; margin-top:0;">
        Hello ${name}. Your paper trading bot is now active and monitoring market prices.
      </p>

      <div class="card">
        <table class="table">
          <tr><td style="color:#64748b; width:40%; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">STRATEGY</td><td style="font-weight:700; color:#fff;">${data.strategyName}</td></tr>
          <tr><td style="color:#64748b; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">INSTRUMENT</td><td style="color:#38bdf8; font-weight:700; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${data.symbol}</td></tr>
          <tr><td style="color:#64748b; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">VIRTUAL CAPITAL</td><td style="color:#10b981; font-weight:700; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">₹${data.capital.toLocaleString('en-IN')}</td></tr>
          ${data.entryPrice ? `<tr><td style="color:#64748b; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">LAUNCH PRICE</td><td style="color:#fff; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${data.entryPrice}</td></tr>` : ''}
          <tr><td style="color:#64748b; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">EXECUTION MODE</td><td style="color:#10b981; font-weight:700;">Simulated Cloud Sandbox (0 Risk)</td></tr>
        </table>
      </div>

      <div class="card" style="background:#111520; border-color:rgba(16,185,129,0.25);">
        <div class="card-title" style="color:#34d399;">10-Day Automated Tracking Policy</div>
        <div style="font-size:12px; line-height:1.6; color:#cbd5e1;">
          &bull; <strong>Daily Performance Digest:</strong> You will receive a daily update in simple words showing how your bot traded.<br/>
          &bull; <strong>10-Day Test Window:</strong> Your paper bot will run for 10 days. If you do not visit Crucible for 10 days, the bot will automatically conclude.
        </div>
      </div>

      <div class="btn-container">
        <a href="${data.dashboardUrl}" class="btn-primary">Monitor Bot in Strategy Studio &rarr;</a>
      </div>
    </div>

    <div class="footer">
      Crucible Quantitative Fleet &bull; Virtual Simulation Engine<br/>
      No real broker orders are placed during paper testing.
    </div>
  </div>
</body>
</html>
  `;
}

export interface PaperBotDailyDigestData {
  userName?: string;
  dayNumber: number;
  strategyName: string;
  symbol: string;
  todayPnL: string;
  cumulativePnL: string;
  virtualBalance: string;
  winRate: string;
  tradesToday: number;
  plainEnglishSummary: string;
  dashboardUrl: string;
}

export function renderPaperBotDailyDigestEmail(data: PaperBotDailyDigestData): string {
  const isGreen = !data.todayPnL.startsWith('-');
  const daysLeft = Math.max(0, 10 - data.dayNumber);

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>[Day ${data.dayNumber}/10] How Your Paper Bot Performed Today</title>
  <style>${BASE_STYLES}</style>
</head>
<body>
  <div class="wrapper">
    <div class="brand-bar">
      <span class="brand-title">CRUCIBLE PAPER DIGEST</span>
      <span class="tag">DAY ${data.dayNumber} OF 10</span>
    </div>
    
    <div class="header">
      <span class="${isGreen ? 'badge-emerald' : 'badge-rose'}">Day ${data.dayNumber} Performance</span>
      <h1 class="title">How ${data.strategyName} Traded Today</h1>
      <div class="subtitle">${data.symbol} &bull; ${daysLeft} Days Remaining in Test Window</div>
    </div>

    <div class="content">
      <!-- Plain English Summary -->
      <div class="card" style="background:#111520; border-color:rgba(56,189,248,0.25);">
        <div class="card-title" style="color:#38bdf8;">Today's Results in Simple Words</div>
        <div style="font-size:14px; line-height:1.6; color:#ffffff; font-weight:500;">
          ${data.plainEnglishSummary}
        </div>
      </div>

      <!-- Stats Grid -->
      <div class="grid-2" style="margin-bottom: 16px;">
        <div class="stat-box">
          <div class="stat-label">TODAY'S VIRTUAL P&amp;L</div>
          <div class="stat-value" style="color:${isGreen ? '#10b981' : '#f43f5e'};">${data.todayPnL}</div>
          <div style="font-size:10px; color:#64748b; margin-top:2px;">${data.tradesToday} simulated trades</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">TOTAL P&amp;L TO DATE</div>
          <div class="stat-value" style="color:${data.cumulativePnL.startsWith('-') ? '#f43f5e' : '#10b981'};">${data.cumulativePnL}</div>
          <div style="font-size:10px; color:#64748b; margin-top:2px;">Win Rate: ${data.winRate}</div>
        </div>
      </div>

      <div class="card">
        <table class="table">
          <tr><td style="color:#64748b; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">CURRENT VIRTUAL BALANCE</td><td style="font-weight:700; color:#fff; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${data.virtualBalance}</td></tr>
          <tr><td style="color:#64748b; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">ACTIVE STATUS</td><td style="color:#10b981; font-weight:700;">Running Normally</td></tr>
          <tr><td style="color:#64748b; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">TEST REMAINING</td><td style="color:#94a3b8; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${daysLeft} days remaining</td></tr>
        </table>
      </div>

      <p style="font-size:12px; color:#94a3b8; line-height:1.5;">
        💡 <em>Reminder: If you do not visit Crucible for 10 days, this paper test bot will automatically conclude. Visit anytime to keep it active or connect a live broker.</em>
      </p>

      <div class="btn-container">
        <a href="${data.dashboardUrl}" class="btn-primary">View Detailed Trade Logs &rarr;</a>
      </div>
    </div>

    <div class="footer">
      Crucible Quantitative Fleet &bull; Paper Simulation Digest<br/>
      To stop or delete this bot, go to Deployments in your Dashboard.
    </div>
  </div>
</body>
</html>
  `;
}

// ═══════════════════════════════════════════════════════════════════════════════
// US MARKETS (NYSE / NASDAQ) TEMPLATES
// ═══════════════════════════════════════════════════════════════════════════════

export interface USMorningMarketData {
  dateStr: string;
  spyLevel: string;
  spyChange: string;
  qqqLevel: string;
  qqqChange: string;
  vixLevel: string;
  tnxYield: string;
  gainers: Array<{ symbol: string; price: string; change: string }>;
  losers: Array<{ symbol: string; price: string; change: string }>;
  biasSummary: string;
  stocksInFocus: Array<{ symbol: string; note: string }>;
}

export function renderUSMorningMarketNoteEmail(data: USMorningMarketData): string {
  const isSpyGreen = !data.spyChange.startsWith('-');
  const isQqqGreen = !data.qqqChange.startsWith('-');

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Crucible US Morning Note — ${data.dateStr}</title>
  <style>${BASE_STYLES}</style>
</head>
<body>
  <div class="wrapper">
    <div class="brand-bar">
      <span class="brand-title">CRUCIBLE US QUANT DESK</span>
      <span class="tag">08:45 AM EST · WALL STREET PRE-MARKET</span>
    </div>
    
    <div class="header">
      <span class="badge-sky">US CASH EQUITIES &bull; 0DTE OPTIONS &bull; CME FUTURES</span>
      <h1 class="title">S&amp;P 500, Nasdaq-100 &amp; Pre-Market Catalysts</h1>
      <div class="subtitle">${data.dateStr} &bull; Opening Bell at 09:30 AM EST</div>
    </div>

    <div class="content">
      <!-- Indices Grid -->
      <div class="grid-2" style="margin-bottom: 16px;">
        <div class="stat-box">
          <div class="stat-label">S&amp;P 500 (SPY)</div>
          <div class="stat-value">${data.spyLevel}</div>
          <div style="font-size: 11px; margin-top: 2px;" class="${isSpyGreen ? 'green' : 'red'}">${data.spyChange}</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">NASDAQ-100 (QQQ)</div>
          <div class="stat-value">${data.qqqLevel}</div>
          <div style="font-size: 11px; margin-top: 2px;" class="${isQqqGreen ? 'green' : 'red'}">${data.qqqChange}</div>
        </div>
      </div>

      <!-- Macro Indicators -->
      <div class="grid-2" style="margin-bottom: 16px;">
        <div class="stat-box">
          <div class="stat-label">CBOE VOLATILITY (VIX)</div>
          <div class="stat-value">${data.vixLevel}</div>
          <div style="font-size: 10px; color: #94a3b8; margin-top: 2px;">0DTE Pricing Environment</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">US 10-YEAR TREASURY</div>
          <div class="stat-value">${data.tnxYield}</div>
          <div style="font-size: 10px; color: #94a3b8; margin-top: 2px;">Cost of Capital / Growth Multiple</div>
        </div>
      </div>

      <!-- Desk Perspective -->
      <div class="card" style="background: #111520; border-color: rgba(56, 189, 248, 0.2);">
        <div class="card-title" style="color: #38bdf8;">Wall Street Quantitative Desk Bias</div>
        <div style="font-size: 13px; line-height: 1.6; color: #e2e8f0;">
          ${data.biasSummary}
        </div>
      </div>

      <!-- Pre-Market Movers -->
      <div class="card">
        <div class="card-title">Pre-Market Movers (Magnificent 7 &amp; High Beta)</div>
        <table class="table">
          <thead>
            <tr><th>Symbol</th><th>Est. Open</th><th>Pre-Market Change</th></tr>
          </thead>
          <tbody>
            ${data.gainers.map(g => `<tr><td><strong>${g.symbol}</strong></td><td>${g.price}</td><td class="green">${g.change}</td></tr>`).join('')}
            ${data.losers.map(l => `<tr><td><strong>${l.symbol}</strong></td><td>${l.price}</td><td class="red">${l.change}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>

      <!-- Stocks in Focus -->
      <div class="card">
        <div class="card-title">Catalysts &amp; Key Levels to Watch Today</div>
        ${data.stocksInFocus.map(s => `
          <div style="margin-bottom: 10px; padding-bottom: 10px; border-bottom: 1px solid rgba(255,255,255,0.04);">
            <div style="font-weight: 700; font-size: 13px; color: #38bdf8;">${s.symbol}</div>
            <div style="font-size: 12px; color: #94a3b8; margin-top: 2px;">${s.note}</div>
          </div>
        `).join('')}
      </div>

      <div class="btn-container">
        <a href="https://www.cruciblealgo.com/terminal" class="btn-primary">Launch US Trading Terminal &rarr;</a>
      </div>
    </div>

    <div class="footer">
      Crucible Quantitative Fleet &bull; Automated US Equities &amp; Options Sentinel<br/>
      SEC &amp; FINRA Automated Algo Compliance &bull; Alpaca &amp; Interactive Brokers Execution Bridge
    </div>
  </div>
</body>
</html>
  `;
}

export interface USPostMarketData {
  dateStr: string;
  spyClose: string;
  spyChange: string;
  qqqClose: string;
  qqqChange: string;
  vixClose: string;
  diaClose: string;
  topMovers: Array<{ symbol: string; change: string }>;
  closingSummary: string;
  tomorrowOutlook: string;
}

export function renderUSEveningMarketWrapEmail(data: USPostMarketData): string {
  const isSpyGreen = !data.spyChange.startsWith('-');
  const isQqqGreen = !data.qqqChange.startsWith('-');

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Crucible US Market Wrap — ${data.dateStr}</title>
  <style>${BASE_STYLES}</style>
</head>
<body>
  <div class="wrapper">
    <div class="brand-bar">
      <span class="brand-title">CRUCIBLE US QUANT DESK</span>
      <span class="tag">04:15 PM EST · CLOSING BELL REPORT</span>
    </div>
    
    <div class="header">
      <span class="badge-emerald">US MARKET CLOSE &bull; SESSION RECAP</span>
      <h1 class="title">How Wall Street Closed Today</h1>
      <div class="subtitle">${data.dateStr} &bull; Post-Market Settlements &amp; Flow Analysis</div>
    </div>

    <div class="content">
      <!-- Closing Indices -->
      <div class="grid-2" style="margin-bottom: 16px;">
        <div class="stat-box">
          <div class="stat-label">S&amp;P 500 (SPY) CLOSE</div>
          <div class="stat-value">${data.spyClose}</div>
          <div style="font-size: 11px; margin-top: 2px;" class="${isSpyGreen ? 'green' : 'red'}">${data.spyChange}</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">NASDAQ-100 (QQQ) CLOSE</div>
          <div class="stat-value">${data.qqqClose}</div>
          <div style="font-size: 11px; margin-top: 2px;" class="${isQqqGreen ? 'green' : 'red'}">${data.qqqChange}</div>
        </div>
      </div>

      <!-- Volatility & Dow -->
      <div class="grid-2" style="margin-bottom: 16px;">
        <div class="stat-box">
          <div class="stat-label">DOW JONES (DIA)</div>
          <div class="stat-value">${data.diaClose}</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">VIX SETTLEMENT</div>
          <div class="stat-value">${data.vixClose}</div>
        </div>
      </div>

      <!-- Wrap Summary -->
      <div class="card" style="background: #0f131d; border-color: rgba(16, 185, 129, 0.2);">
        <div class="card-title" style="color: #34d399;">Session Flow &amp; Institutional Breadth</div>
        <div style="font-size: 13px; line-height: 1.6; color: #e2e8f0;">
          ${data.closingSummary}
        </div>
      </div>

      <!-- Top Movers -->
      <div class="card">
        <div class="card-title">Top Large-Cap Tech &amp; Sector Movers</div>
        <table class="table">
          <thead>
            <tr><th>Ticker</th><th>Session Return</th></tr>
          </thead>
          <tbody>
            ${data.topMovers.map(m => `
              <tr>
                <td><strong>${m.symbol}</strong></td>
                <td class="${!m.change.startsWith('-') ? 'green' : 'red'}">${m.change}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      <!-- Tomorrow Outlook -->
      <div class="card">
        <div class="card-title">Tomorrow's Catalyst Calendar (Earnings &amp; Macro)</div>
        <div style="font-size: 13px; line-height: 1.6; color: #e2e8f0;">
          ${data.tomorrowOutlook}
        </div>
      </div>

      <div class="btn-container">
        <a href="https://www.cruciblealgo.com/builder" class="btn-primary">Review Bot Performance in Studio &rarr;</a>
      </div>
    </div>

    <div class="footer">
      Crucible Quantitative Fleet &bull; Automated Execution &amp; Risk Sentinel<br/>
      Non-Custodial Architecture &bull; Real-time Multi-Broker Routing
    </div>
  </div>
</body>
</html>
  `;
}

