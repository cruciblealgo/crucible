/**
 * Crucible Technologies — Institutional Portfolio Rebalance Email Template
 * ========================================================================
 * High-conversion, dark-mode responsive HTML template for automated
 * portfolio drift & cadence rebalancing alerts.
 *
 * The CTA opens the configured review and broker-handoff workflow.
 * No regulatory safe harbor, certification, or exemption is asserted.
 * with the pre-assembled BUY/SELL order basket.
 */

export interface RebalanceOrderItem {
  symbol: string;
  name?: string;
  action: 'BUY' | 'SELL' | 'HOLD';
  currentWeightPct: number;
  targetWeightPct: number;
  deltaWeightPct: number;
  shares: number;
  price: number;
  value: number;
  exchange?: string;
  order_type?: 'MARKET' | 'LIMIT';
}

export interface RebalanceEmailData {
  rebalanceId: string;
  approvalToken: string;
  portfolioName: string;
  userName?: string;
  userEmail: string;
  brokerName: string;
  triggerReason: 'DRIFT_BREACH' | 'SCHEDULED_CADENCE' | 'MANUAL_DISPATCH' | 'REGIME_CHANGE';
  triggerDescription: string;
  totalCapital: number;
  totalTurnover: number;
  estimatedFees: number;
  stt: number;
  gstAndExchange: number;
  expectedSharpe?: number;
  expectedReturnPct?: number;
  maxDrawdownPct?: number;
  orders: RebalanceOrderItem[];
  brokerBasketUrl: string;
  approvalRedirectUrl: string;
  reviewDashboardUrl: string;
  timestamp: string;
  isUS?: boolean;
}

export function renderRebalanceNotificationEmail(data: RebalanceEmailData): string {
  const currency = data.isUS ? '$' : '₹';
  const formatMoney = (val: number) => {
    if (data.isUS) {
      return `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    return `₹${Math.round(val).toLocaleString('en-IN')}`;
  };

  const triggerBadgeText =
    data.triggerReason === 'DRIFT_BREACH'
      ? 'DRIFT TOLERANCE TRIGGERED'
      : data.triggerReason === 'SCHEDULED_CADENCE'
      ? 'SCHEDULED CADENCE REBALANCE'
      : data.triggerReason === 'REGIME_CHANGE'
      ? 'FACTOR REGIME ROTATION'
      : 'MANUAL REBALANCE DISPATCH';

  const triggerColor =
    data.triggerReason === 'DRIFT_BREACH'
      ? { bg: 'rgba(245, 158, 11, 0.15)', text: '#fbbf24', border: 'rgba(245, 158, 11, 0.35)' }
      : { bg: 'rgba(56, 189, 248, 0.15)', text: '#38bdf8', border: 'rgba(56, 189, 248, 0.35)' };

  const buyOrders = data.orders.filter((o) => o.action === 'BUY');
  const sellOrders = data.orders.filter((o) => o.action === 'SELL');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Rebalance Alert: ${data.portfolioName}</title>
  <style>
    body {
      margin: 0;
      padding: 24px 12px;
      background-color: #07090e;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      color: #f1f5f9;
      -webkit-font-smoothing: antialiased;
    }
    .wrapper {
      max-width: 620px;
      margin: 0 auto;
      background: #0f172a;
      border: 1px solid #1e293b;
      border-radius: 16px;
      overflow: hidden;
      box-shadow: 0 20px 40px -15px rgba(0,0,0,0.7);
    }
    .header {
      background: linear-gradient(135deg, #090d16 0%, #1e1b4b 60%, #0f172a 100%);
      padding: 30px 24px 24px 24px;
      border-bottom: 1px solid #1e293b;
    }
    .logo-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 12px;
    }
    .brand {
      font-size: 13px;
      font-weight: 800;
      letter-spacing: 0.08em;
      color: #38bdf8;
      text-transform: uppercase;
      font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    }
    .badge {
      display: inline-block;
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      background-color: ${triggerColor.bg};
      color: ${triggerColor.text};
      border: 1px solid ${triggerColor.border};
      padding: 3px 9px;
      border-radius: 9999px;
      font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    }
    .title {
      margin: 0 0 6px 0;
      font-size: 22px;
      font-weight: 800;
      color: #ffffff;
      line-height: 1.25;
      letter-spacing: -0.02em;
    }
    .subtitle {
      margin: 0;
      font-size: 13px;
      color: #94a3b8;
      line-height: 1.5;
    }
    .content {
      padding: 24px;
    }
    .kpi-grid {
      width: 100%;
      border-collapse: separate;
      border-spacing: 8px 0;
      margin-bottom: 24px;
    }
    .kpi-card {
      background: #090d16;
      border: 1px solid #1e293b;
      border-radius: 10px;
      padding: 12px 14px;
      vertical-align: top;
    }
    .kpi-label {
      font-size: 10px;
      font-weight: 600;
      color: #64748b;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      margin-bottom: 4px;
    }
    .kpi-value {
      font-size: 16px;
      font-weight: 800;
      color: #f8fafc;
      font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    }
    .table-container {
      margin-bottom: 24px;
      border-radius: 10px;
      border: 1px solid #1e293b;
      overflow: hidden;
      background: #090d16;
    }
    .delta-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
      text-align: left;
    }
    .delta-table th {
      background: #111827;
      padding: 10px 12px;
      font-size: 10px;
      font-weight: 700;
      color: #64748b;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      border-bottom: 1px solid #1e293b;
    }
    .delta-table td {
      padding: 12px;
      border-bottom: 1px solid #182234;
      vertical-align: middle;
    }
    .delta-table tr:last-child td {
      border-bottom: none;
    }
    .action-badge {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 4px;
      font-size: 10px;
      font-weight: 800;
      font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      text-transform: uppercase;
    }
    .action-buy {
      background: rgba(16, 185, 129, 0.15);
      color: #34d399;
      border: 1px solid rgba(16, 185, 129, 0.3);
    }
    .action-sell {
      background: rgba(239, 68, 68, 0.15);
      color: #f87171;
      border: 1px solid rgba(239, 68, 68, 0.3);
    }
    .symbol-name {
      font-weight: 700;
      color: #f8fafc;
      font-size: 13px;
      font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    }
    .asset-desc {
      font-size: 11px;
      color: #64748b;
      margin-top: 1px;
    }
    .btn-container {
      text-align: center;
      margin: 28px 0 16px 0;
    }
    .btn-primary {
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
      text-align: center;
      letter-spacing: 0.02em;
      box-shadow: 0 10px 20px -5px rgba(16, 185, 129, 0.4);
    }
    .secondary-links {
      text-align: center;
      margin-top: 14px;
      font-size: 12px;
      color: #64748b;
    }
    .secondary-link {
      color: #38bdf8;
      text-decoration: none;
      font-weight: 600;
      margin: 0 8px;
    }
    .cost-box {
      background: #090d16;
      border: 1px dashed #243248;
      border-radius: 8px;
      padding: 10px 14px;
      margin-bottom: 24px;
      font-size: 11px;
      color: #94a3b8;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    }
    .footer {
      padding: 20px 24px;
      background: #080c14;
      border-top: 1px solid #1e293b;
      font-size: 10.5px;
      color: #475569;
      line-height: 1.6;
    }
    .footer strong {
      color: #64748b;
    }
  </style>
</head>
<body>
  <div class="wrapper">
    <!-- Header -->
    <div class="header">
      <table style="width:100%; border-collapse:collapse; margin-bottom:12px;">
        <tr>
          <td style="text-align:left;">
            <span class="brand">CRUCIBLE PORTFOLIO SENTINEL</span>
          </td>
          <td style="text-align:right;">
            <span class="badge">${triggerBadgeText}</span>
          </td>
        </tr>
      </table>
      <h1 class="title">${data.portfolioName}</h1>
      <p class="subtitle">${data.triggerDescription}</p>
    </div>

    <!-- Content -->
    <div class="content">
      <!-- KPI Stats -->
      <table class="kpi-grid">
        <tr>
          <td class="kpi-card" style="width:33%;">
            <div class="kpi-label">TOTAL CAPITAL</div>
            <div class="kpi-value">${formatMoney(data.totalCapital)}</div>
          </td>
          <td class="kpi-card" style="width:33%;">
            <div class="kpi-label">REBALANCE TURNOVER</div>
            <div class="kpi-value" style="color:#38bdf8;">${formatMoney(data.totalTurnover)}</div>
          </td>
          <td class="kpi-card" style="width:34%;">
            <div class="kpi-label">ROUTED BROKER</div>
            <div class="kpi-value" style="color:#34d399;">${data.brokerName}</div>
          </td>
        </tr>
      </table>

      <!-- Rebalance Orders Table -->
      <div class="table-container">
        <table class="delta-table">
          <thead>
            <tr>
              <th style="width:38%;">Asset</th>
              <th style="width:14%; text-align:center;">Action</th>
              <th style="width:24%; text-align:right;">Weight Delta</th>
              <th style="width:24%; text-align:right;">Order Value</th>
            </tr>
          </thead>
          <tbody>
            ${data.orders
              .map(
                (o) => `
              <tr>
                <td>
                  <div class="symbol-name">${o.symbol}</div>
                  <div class="asset-desc">${o.name || o.symbol} • ${Math.abs(o.shares)} shares @ ${formatMoney(o.price)}</div>
                </td>
                <td style="text-align:center;">
                  <span class="action-badge ${o.action === 'BUY' ? 'action-buy' : 'action-sell'}">
                    ${o.action}
                  </span>
                </td>
                <td style="text-align:right; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size:11px;">
                  <span style="color:#64748b;">${o.currentWeightPct.toFixed(1)}%</span>
                  <span style="color:#94a3b8;">&rarr;</span>
                  <strong style="color:#f8fafc;">${o.targetWeightPct.toFixed(1)}%</strong>
                  <div style="font-size:10px; color:${o.deltaWeightPct >= 0 ? '#34d399' : '#f87171'};">
                    ${o.deltaWeightPct >= 0 ? '+' : ''}${o.deltaWeightPct.toFixed(1)}%
                  </div>
                </td>
                <td style="text-align:right; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-weight:700; color:#f8fafc;">
                  ${formatMoney(o.value)}
                </td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>

      <!-- Statutory Cost Breakdown -->
      <table style="width:100%; border-collapse:collapse; margin-bottom:24px; font-size:11px; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color:#94a3b8; background:#090d16; border:1px dashed #243248; border-radius:8px; padding:10px 14px;">
        <tr>
          <td style="padding:8px 12px; text-align:left;">
            Est. Statutory Taxes &amp; Fees: <strong style="color:#f8fafc;">${formatMoney(data.estimatedFees)}</strong>
          </td>
          <td style="padding:8px 12px; text-align:right; color:#64748b;">
            STT: ${formatMoney(data.stt)} • GST/Exch: ${formatMoney(data.gstAndExchange)} • Actual fill costs may differ
          </td>
        </tr>
      </table>

      <!-- Big Green Primary Action Button -->
      <div class="btn-container">
        <a href="${data.approvalRedirectUrl}" class="btn-primary" target="_blank" rel="noopener noreferrer">
          Approve &amp; Open ${data.brokerName} Basket &rarr;
        </a>
      </div>

      <!-- Secondary Links -->
      <div class="secondary-links">
        <a href="${data.reviewDashboardUrl}" class="secondary-link">Review in Crucible Studio</a>
        <span>&bull;</span>
        <a href="${data.brokerBasketUrl}" class="secondary-link" target="_blank" rel="noopener noreferrer">Direct Basket Link</a>
      </div>
    </div>

    <div class="footer">
      <strong>SOFTWARE WORKFLOW &amp; RISK NOTICE:</strong><br/>
      Crucible provides quantitative technology and mathematical analytics software; it is not a SEBI-registered investment adviser or portfolio manager. No regulatory safe harbor, certification, or exemption is asserted by this notification.
      This rebalance proposal is generated from your configured target weights and drift thresholds. Review the instruments, quantities, estimated costs, and current market conditions before taking action.
      The approval link opens the configured workflow for your <strong>${data.brokerName}</strong> account. Broker authentication, order review, final authorization, margin treatment, and execution are governed by the broker workflow and your account settings. Actual fills and costs may differ from estimates.
    </div>
  </div>
</body>
</html>`;
}

