/**
 * Executive Institutional Email Templates — Crucible & Furnace AI
 * Matches Crucible's True Deep Obsidian UI (#070709) and Landing Page Apple-grade aesthetic.
 * Typography: Inter with tabular metrics
 * Accents: Molten Lava Gold (#FF6A00 -> #EA580C), Soft Emerald (#10B981), Soft Rose (#F43F5E)
 */

export interface MarketBriefData {
  market: 'NSE' | 'US';
  dateStr: string;
  vixValue: string;
  vixChange: string;
  regime: string;
  expiryInfo?: string;
  activeStrategiesCount: number;
  brokerTokenStatus: 'VALID' | 'ATTENTION_NEEDED';
  brokerName: string;
  queuedDeployments: Array<{
    name: string;
    symbol: string;
    direction: string;
    riskLimit: string;
  }>;
}

export interface PostMarketAttributionData {
  market: 'NSE' | 'US';
  dateStr: string;
  grossPnL: string;
  taxesAndCharges: string;
  slippageEstimated: string;
  netPnL: string;
  isProfitable: boolean;
  totalTrades: number;
  winRatePct: string;
  bestTrade: { symbol: string; pnl: string };
  maxDrawdownPct: string;
}

export interface PaperProgressionData {
  strategyName: string;
  assetClass: string;
  sampleSizeTrades: number;
  tradingDays: number;
  winRatePct: string;
  profitFactor: string;
  expectedProfitFactor: string;
  maxDrawdownPct: string;
  recommendedBroker: string;
}

export interface BroadcastNewsletterData {
  headline: string;
  subtitle: string;
  dateStr: string;
  regimeAnalysis: string;
  strategyClassBreakdown: Array<{
    category: string;
    benchmarkResult: string;
    keyTakeaway: string;
  }>;
  quantitativeEdgeTip: string;
  platformMilestone?: {
    volumeRouted: string;
    avgOrderLatency: string;
    uptimePct: string;
  };
  ctaText: string;
  ctaUrl: string;
}

const BRAND_NAV_BAR = `
  <div style="background:#070709; padding:20px 28px; border-bottom:1px solid rgba(255,255,255,0.08); display:flex; align-items:center; justify-content:space-between;">
    <table style="width:100%; border-collapse:collapse;">
      <tr>
        <td style="vertical-align:middle;">
          <a href="https://www.cruciblealgo.com" style="text-decoration:none; display:inline-flex; align-items:center;">
            <img src="https://www.cruciblealgo.com/brand/crucible-full-dark.png" alt="Crucible" height="28" style="height:28px; width:auto; border:0; display:block;" onerror="this.onerror=null; this.src='https://www.cruciblealgo.com/icon.png';" />
          </a>
        </td>
        <td style="text-align:right; vertical-align:middle;">
          <span style="display:inline-block; font-size:10px; font-weight:700; text-transform:uppercase; letter-spacing:0.08em; padding:4px 10px; border-radius:9999px; background:rgba(255,255,255,0.05); color:#94A3B8; border:1px solid rgba(255,255,255,0.1);">
            <span style="display:inline-block; width:6px; height:6px; border-radius:50%; background:#10B981; margin-right:5px; vertical-align:middle;"></span>
            QUANT SENTINEL
          </span>
        </td>
      </tr>
    </table>
  </div>
`;

const BASE_STYLES = `
  @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Geist+Mono:wght@400;500;600;700&display=swap');
  body { margin: 0; padding: 24px; background-color: #070709; font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #F8FAFC; -webkit-font-smoothing: antialiased; }
  .wrapper { max-width: 600px; margin: 0 auto; background: #0E0F14; border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 16px; overflow: hidden; box-shadow: 0 20px 40px rgba(0, 0, 0, 0.8); }
  .header { background: #0E0F14; padding: 24px 28px 16px 28px; }
  .badge { display: inline-block; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; background-color: rgba(255, 106, 0, 0.12); color: #FF8A3D; border: 1px solid rgba(255, 106, 0, 0.28); padding: 3px 10px; border-radius: 9999px; }
  .badge-emerald { background-color: rgba(16, 185, 129, 0.12); color: #34D399; border: 1px solid rgba(16, 185, 129, 0.28); padding: 3px 10px; border-radius: 9999px; }
  .badge-purple { background-color: rgba(139, 92, 246, 0.15); color: #C4B5FD; border: 1px solid rgba(139, 92, 246, 0.3); padding: 3px 10px; border-radius: 9999px; }
  .title { margin: 12px 0 4px 0; font-size: 20px; font-weight: 800; color: #FFFFFF; letter-spacing: -0.02em; }
  .subtitle { margin: 0; font-size: 13px; color: #94A3B8; font-weight: 500; }
  .content { padding: 20px 28px 28px 28px; }
  .card { background: #121319; border: 1px solid rgba(255, 255, 255, 0.06); border-radius: 12px; padding: 18px; margin-bottom: 20px; }
  .card-highlight { background: #151620; border: 1px solid rgba(255, 106, 0, 0.22); border-radius: 12px; padding: 18px; margin-bottom: 20px; }
  .table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 8px; }
  .table td, .table th { padding: 9px 10px; border-bottom: 1px solid rgba(255, 255, 255, 0.06); text-align: left; }
  .table th { color: #64748B; font-weight: 600; text-transform: uppercase; font-size: 10px; letter-spacing: 0.08em; }
  .metric { font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-variant-numeric: tabular-nums lining-nums; letter-spacing: -0.03em; }
  .green { color: #10B981; font-weight: 600; }
  .red { color: #F43F5E; font-weight: 600; }
  .amber { color: #FFA000; font-weight: 600; }
  .btn-wrap { text-align: center; margin: 26px 0 10px 0; }
  .btn-molten { display: inline-block; background: linear-gradient(135deg, #FF6A00 0%, #EA580C 100%); color: #FFFFFF !important; padding: 12px 28px; font-size: 13px; font-weight: 700; border-radius: 9999px; text-decoration: none; letter-spacing: -0.01em; box-shadow: 0 4px 18px rgba(255, 106, 0, 0.35); }
  .footer { padding: 20px 28px; background: #070709; border-top: 1px solid rgba(255, 255, 255, 0.06); text-align: center; font-size: 11px; color: #64748B; line-height: 1.6; }
`;

/**
 * 1. Pre-Market Briefing Template (NSE 8:45 AM IST / US 9:00 AM EST)
 */
export function renderPreMarketBriefEmail(data: MarketBriefData): string {
  const isNSE = data.market === 'NSE';
  const marketTitle = isNSE ? 'NSE / BSE Derivatives & Equities' : 'US Markets (NYSE / NASDAQ)';

  return `
    <!DOCTYPE html>
    <html lang="en">
    <head><meta charset="utf-8"><style>${BASE_STYLES}</style></head>
    <body>
      <div class="wrapper">
        ${BRAND_NAV_BAR}
        <div class="header">
          <span class="badge">${data.market} PRE-MARKET SENTINEL</span>
          <h1 class="title">${marketTitle} Briefing</h1>
          <p class="subtitle">${data.dateStr} • Strategic Readiness & Volatility Surface</p>
        </div>
        <div class="content">
          <div class="card">
            <table class="table">
              <tr><th colspan="2">Macro Microstructure</th></tr>
              <tr><td>Volatility Index (VIX)</td><td class="metric ${data.vixChange.startsWith('+') ? 'red' : 'green'}">${data.vixValue} (${data.vixChange})</td></tr>
              <tr><td>Implied Vol Regime</td><td class="metric">${data.regime}</td></tr>
              ${data.expiryInfo ? `<tr><td>Expiry Benchmark</td><td class="metric" style="color:#FFA000">${data.expiryInfo}</td></tr>` : ''}
              <tr><td>Active Broker Port</td><td class="metric">${data.brokerName} • <span class="${data.brokerTokenStatus === 'VALID' ? 'green' : 'red'}">${data.brokerTokenStatus}</span></td></tr>
            </table>
          </div>

          <div class="card">
            <div style="font-size:10px; text-transform:uppercase; color:#64748B; font-weight:700; letter-spacing:0.08em; margin-bottom:12px;">Active & Queued Strategy Deployments (${data.activeStrategiesCount})</div>
            <table class="table">
              <thead><tr><th>Strategy Model</th><th>Underlying</th><th>Direction</th><th>Risk Limit</th></tr></thead>
              <tbody>
                ${data.queuedDeployments.map(d => `
                  <tr>
                    <td style="font-weight:600; color:#FFFFFF;">${d.name}</td>
                    <td class="metric">${d.symbol}</td>
                    <td class="metric" style="color:#FF8A3D;">${d.direction}</td>
                    <td class="metric">${d.riskLimit}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>

          <div class="btn-wrap">
            <a href="https://www.cruciblealgo.com/deployments" class="btn-molten">Open Live Trading Desk &rarr;</a>
          </div>
        </div>
        <div class="footer">
          Crucible Quantitative Technologies Ltd. • Automated Algorithmic Fleet<br/>
          SEBI Algorithmic Mandate &bull; Non-Discretionary Strategy Routing
        </div>
      </div>
    </body>
    </html>
  `;
}

/**
 * 2. Post-Market P&L Attribution & Cost Audit Template (NSE 3:45 PM IST / US 4:15 PM EST)
 */
export function renderPostMarketAttributionEmail(data: PostMarketAttributionData): string {
  const pnlClass = data.isProfitable ? 'green' : 'red';

  return `
    <!DOCTYPE html>
    <html lang="en">
    <head><meta charset="utf-8"><style>${BASE_STYLES}</style></head>
    <body>
      <div class="wrapper">
        ${BRAND_NAV_BAR}
        <div class="header">
          <span class="badge ${data.isProfitable ? 'badge-emerald' : 'badge'}">${data.market} POST-MARKET ATTRIBUTION</span>
          <h1 class="title">Trading Day Concluded • ${data.dateStr}</h1>
          <p class="subtitle">Complete Net P&L, Execution Friction, and Taxes Breakdown</p>
        </div>
        <div class="content">
          <!-- Hero Net P&L Card -->
          <div class="card-highlight" style="text-align:center;">
            <div style="font-size:11px; text-transform:uppercase; color:#94A3B8; font-weight:600; letter-spacing:0.08em;">Net Realized Performance (Post-Friction)</div>
            <div class="metric ${pnlClass}" style="font-size:32px; font-weight:800; margin:8px 0;">${data.netPnL}</div>
            <div style="font-size:12px; color:#94A3B8;">Across ${data.totalTrades} algorithmic executions • Win Rate: <span class="metric" style="color:#FFFFFF; font-weight:700;">${data.winRatePct}</span></div>
          </div>

          <!-- Cost Drag Audit -->
          <div class="card">
            <div style="font-size:10px; text-transform:uppercase; color:#64748B; font-weight:700; letter-spacing:0.08em; margin-bottom:12px;">Friction & Regulatory Drag Audit</div>
            <table class="table">
              <tr><td>Gross Realized Strategy P&amp;L</td><td class="metric" style="color:#FFFFFF;">${data.grossPnL}</td></tr>
              <tr><td>Statutory Taxes (STT / CTT + Stamp Duty)</td><td class="metric red">-${data.taxesAndCharges}</td></tr>
              <tr><td>Brokerage & Turnover Charges</td><td class="metric red">Included</td></tr>
              <tr><td>Execution Slippage (Bid/Ask Drag)</td><td class="metric red">-${data.slippageEstimated}</td></tr>
              <tr><td style="font-weight:700; color:#FFFFFF;">Net Capital Impact</td><td class="metric ${pnlClass}" style="font-weight:800;">${data.netPnL}</td></tr>
            </table>
          </div>

          <div class="btn-wrap">
            <a href="https://www.cruciblealgo.com/analytics" class="btn-molten">Inspect Trade Attribution Tearsheet &rarr;</a>
          </div>
        </div>
        <div class="footer">
          Crucible Quantitative Fleet • Automated Risk & Attribution Engine<br/>
          Confidential Execution Telemetry • Generated for Registered Account
        </div>
      </div>
    </body>
    </html>
  `;
}

/**
 * 3. Paper-to-Live Statistical Progression Certificate
 */
export function renderPaperProgressionEmail(data: PaperProgressionData): string {
  return `
    <!DOCTYPE html>
    <html lang="en">
    <head><meta charset="utf-8"><style>${BASE_STYLES}</style></head>
    <body>
      <div class="wrapper">
        ${BRAND_NAV_BAR}
        <div class="header">
          <span class="badge-emerald">STATISTICAL VALIDATION CERTIFICATE</span>
          <h1 class="title">Strategy Qualified for Live Execution</h1>
          <p class="subtitle">${data.strategyName} (${data.assetClass}) has crossed institutional significance.</p>
        </div>
        <div class="content">
          <div class="card-highlight">
            <div style="font-size:13px; line-height:1.6; color:#E2E8F0;">
              Over the last <strong>${data.tradingDays} trading days</strong> across <strong>${data.sampleSizeTrades} automated simulated executions</strong>, your algorithm demonstrated an empirical win rate of <strong style="color:#10B981;">${data.winRatePct}</strong> with a profit factor of <strong style="color:#10B981;">${data.profitFactor}</strong>.
            </div>
          </div>

          <div class="card">
            <div style="font-size:10px; text-transform:uppercase; color:#64748B; font-weight:700; letter-spacing:0.08em; margin-bottom:12px;">Validation Matrix</div>
            <table class="table">
              <tr><td>Sample Execution Size</td><td class="metric">${data.sampleSizeTrades} fills</td></tr>
              <tr><td>Empirical Win Rate</td><td class="metric green">${data.winRatePct}</td></tr>
              <tr><td>Realized Profit Factor</td><td class="metric green">${data.profitFactor}</td></tr>
              <tr><td>Peak-to-Trough Drawdown</td><td class="metric" style="color:#F43F5E;">${data.maxDrawdownPct}</td></tr>
              <tr><td>Recommended Allocation</td><td class="metric" style="color:#FFA000;">1 Lot (${data.recommendedBroker})</td></tr>
            </table>
          </div>

          <div class="btn-wrap">
            <a href="https://www.cruciblealgo.com/deployments?action=promote&strategy=${encodeURIComponent(data.strategyName)}" class="btn-molten">Promote to 1-Lot Live Broker &rarr;</a>
          </div>
        </div>
        <div class="footer">
          Crucible Quantitative Fleet • Automated Risk Sentinel<br/>
          SEBI Algorithmic Mandate &bull; Non-Discretionary Strategy Routing
        </div>
      </div>
    </body>
    </html>
  `;
}

/**
 * 4. High-Signal Quantitative Newsletter Broadcast (Weekly Alpha Brief & Fleet Reports)
 */
export function renderBroadcastNewsletterEmail(data: BroadcastNewsletterData): string {
  return `
    <!DOCTYPE html>
    <html lang="en">
    <head><meta charset="utf-8"><style>${BASE_STYLES}</style></head>
    <body>
      <div class="wrapper">
        ${BRAND_NAV_BAR}
        <div class="header">
          <span class="badge-purple">CRUCIBLE QUANTITATIVE RESEARCH &bull; WEEKLY ALPHA</span>
          <h1 class="title">${data.headline}</h1>
          <p class="subtitle">${data.subtitle} • ${data.dateStr}</p>
        </div>
        <div class="content">
          <div class="card">
            <div style="font-size:10px; text-transform:uppercase; color:#FF8A3D; font-weight:700; letter-spacing:0.08em; margin-bottom:8px;">Macro Volatility &amp; Regime Teardown</div>
            <div style="font-size:13px; line-height:1.65; color:#CBD5E1;">
              ${data.regimeAnalysis}
            </div>
          </div>

          <div class="card">
            <div style="font-size:10px; text-transform:uppercase; color:#64748B; font-weight:700; letter-spacing:0.08em; margin-bottom:12px;">Strategy Class Performance Across Market</div>
            <table class="table">
              <thead><tr><th>Strategy Archetype</th><th>Observed Return</th><th>Key Factor</th></tr></thead>
              <tbody>
                ${data.strategyClassBreakdown.map(item => `
                  <tr>
                    <td style="font-weight:600; color:#FFFFFF;">${item.category}</td>
                    <td class="metric" style="color:#FFA000; font-weight:700;">${item.benchmarkResult}</td>
                    <td style="color:#94A3B8;">${item.keyTakeaway}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>

          <div class="card" style="background:#151620; border-color:rgba(255, 106, 0, 0.25);">
            <div style="font-size:10px; text-transform:uppercase; color:#FF8A3D; font-weight:700; letter-spacing:0.08em; margin-bottom:6px;">Actionable Quantitative Edge</div>
            <div style="font-size:13px; line-height:1.6; color:#E2E8F0;">
              ${data.quantitativeEdgeTip}
            </div>
          </div>

          ${data.platformMilestone ? `
            <div class="card" style="text-align:center;">
              <div style="font-size:10px; text-transform:uppercase; color:#64748B; letter-spacing:0.08em; margin-bottom:14px;">Fleet Execution Reliability (Monthly Telemetry)</div>
              <table style="width:100%; border-collapse:collapse;">
                <tr>
                  <td style="width:33%; text-align:center; padding:6px;">
                    <div class="metric" style="font-size:18px; font-weight:700; color:#FFFFFF;">${data.platformMilestone.volumeRouted}</div>
                    <div style="font-size:10px; color:#64748B; text-transform:uppercase; margin-top:2px;">Volume Routed</div>
                  </td>
                  <td style="width:33%; text-align:center; padding:6px; border-left:1px solid rgba(255,255,255,0.06); border-right:1px solid rgba(255,255,255,0.06);">
                    <div class="metric green" style="font-size:18px; font-weight:700;">${data.platformMilestone.avgOrderLatency}</div>
                    <div style="font-size:10px; color:#64748B; text-transform:uppercase; margin-top:2px;">Mean Latency</div>
                  </td>
                  <td style="width:33%; text-align:center; padding:6px;">
                    <div class="metric amber" style="font-size:18px; font-weight:700;">${data.platformMilestone.uptimePct}</div>
                    <div style="font-size:10px; color:#64748B; text-transform:uppercase; margin-top:2px;">API Uptime</div>
                  </td>
                </tr>
              </table>
            </div>
          ` : ''}

          <div class="btn-wrap">
            <a href="${data.ctaUrl}" class="btn-molten">${data.ctaText} &rarr;</a>
          </div>
        </div>
        <div class="footer">
          <strong>Crucible Quantitative Technologies Ltd.</strong><br/>
          Financial District, New York, NY 10005 &bull; BKC, Mumbai 400051<br/>
          <div style="margin-top:10px;">
            To manage notification frequencies, update your <a href="https://www.cruciblealgo.com/settings/notifications" style="color:#FF8A3D; text-decoration:none;">Preferences</a> or <a href="https://www.cruciblealgo.com/settings/notifications?action=unsubscribe&category=promotional" style="color:#64748B; text-decoration:underline;">Unsubscribe</a>.
          </div>
        </div>
      </div>
    </body>
    </html>
  `;
}

export interface WelcomeEmailData {
  userEmail: string;
  userName?: string;
  studioUrl?: string;
  manualUrl?: string;
}

export function renderWelcomeEmail(data: WelcomeEmailData): string {
  const name = data.userName || data.userEmail.split('@')[0];
  const studioUrl = data.studioUrl || 'https://www.cruciblealgo.com/builder';
  const manualUrl = data.manualUrl || 'https://www.cruciblealgo.com/manual';

  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="utf-8">
      <title>Welcome to Crucible Quantitative Fleet</title>
      <style>${BASE_STYLES}</style>
    </head>
    <body>
      <div class="wrapper">
        ${BRAND_NAV_BAR}
        <div class="header">
          <span class="badge">ONBOARDING · FLEET ACTIVATION</span>
          <h1 class="title">Welcome to Crucible, ${name}</h1>
          <div class="subtitle">Your Quantitative Strategy Engine &amp; Non-Custodial Broker Bridge is ready.</div>
        </div>
        <div class="content">
          <p class="body-p">
            Thank you for registering on Crucible. You now have direct access to our algorithmic compilation studio, 3-year historical tick backtesting, and automated risk sentinels.
          </p>

          <div class="card">
            <div style="font-size:10px; text-transform:uppercase; color:#64748B; font-weight:700; letter-spacing:0.08em; margin-bottom:12px;">What You Can Do Right Now</div>
            <table class="table">
              <tbody>
                <tr>
                  <td style="font-weight:700; color:#FFFFFF; width:35%;">1. Plain-English Studio</td>
                  <td style="color:#94A3B8;">Type strategy rules in plain words. Furnace AI compiles them into live state machines.</td>
                </tr>
                <tr>
                  <td style="font-weight:700; color:#FFFFFF;">2. 3-Year Backtest</td>
                  <td style="color:#94A3B8;">Verify win rates, drawdowns, and Sharpe scores across authentic 1-minute tick data.</td>
                </tr>
                <tr>
                  <td style="font-weight:700; color:#FFFFFF;">3. Practice Sandbox</td>
                  <td style="color:#94A3B8;">Forward-test risk-free with virtual money before routing live orders.</td>
                </tr>
                <tr>
                  <td style="font-weight:700; color:#FFFFFF;">4. Connect Your Broker</td>
                  <td style="color:#94A3B8;">Link Zerodha, Angel One, Upstox, Dhan, or Alpaca. Your funds stay in your own Demat.</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="card" style="background:#151620; border-color:rgba(16, 185, 129, 0.25);">
            <div style="font-size:10px; text-transform:uppercase; color:#34D399; font-weight:700; letter-spacing:0.08em; margin-bottom:6px;">Automated Market Sentinel Included</div>
            <div style="font-size:13px; line-height:1.6; color:#E2E8F0;">
              As a registered trader, you will automatically receive pre-market briefings before the 09:15 AM opening bell (and 09:00 AM EST for US markets), plus end-of-day execution summaries.
            </div>
          </div>

          <div class="btn-wrap">
            <a href="${studioUrl}" class="btn-molten">Open Strategy Studio &rarr;</a>
          </div>

          <div style="text-align:center; margin-top:12px;">
            <a href="${manualUrl}" style="color:#94A3B8; font-size:12px; text-decoration:none;">Read User Manual &amp; Execution Guides &rarr;</a>
          </div>
        </div>
        <div class="footer">
          <strong>Crucible Quantitative Technologies Ltd.</strong><br/>
          Financial District, New York, NY 10005 &bull; BKC, Mumbai 400051<br/>
          <div style="margin-top:10px;">
            Questions? Reply directly to this email or visit our 24/7 AI Support Desk.
          </div>
        </div>
      </div>
    </body>
    </html>
  `;
}
