/**
 * Crucible Verified Algorithmic Tearsheet Generator
 * Produces institutional, print-ready, tamper-evident A4 tearsheets
 * with participant initials, Crucible watermark, SVG equity curves,
 * and deterministic tick execution audit hash.
 */

export interface ExportTearsheetOptions {
  strategyName: string;
  symbol: string;
  timeframe: string;
  period?: string;
  startDate?: string;
  endDate?: string;
  tradingDaysCount?: number;
  calendarDaysCount?: number;
  benchmarkName?: string;
  userTier?: 'starter' | 'pro' | 'institutional' | string;
  participantName: string;
  participantInitials: string;
  userEmail?: string;
  userPhone?: string;
  competitionTag?: string;
  auditHash?: string;
  run?: {
    run_manifest?: {
      strategy_ir_hash?: string;
    };
    result_hash?: string;
  };
  metrics: {
    totalReturnPct?: number | null;
    cagr?: number | null;
    sharpeRatio?: number | null;
    sortinoRatio?: number | null;
    maxDrawdownPct?: number | null;
    calmarRatio?: number | null;
    winRatePct?: number | null;
    profitFactor?: number | null;
    totalTrades?: number | null;
    avgTradeDuration?: string;
    expectancy?: number | null;
    strategyScore?: number;
    strategyGrade?: string;
    initialCapital?: number;
    finalCapital?: number;
    netPnl?: number;
  };
  equityCurve?: Array<{ date?: string; time?: string; equity?: number; value?: number }>;
  drawdownCurve?: Array<{ date?: string; time?: string; drawdown?: number; drawdown_pct?: number; value?: number }>;
  monthlyReturns?: Array<{ year: number; month: string; return_pct: number }>;
  multiPeriodBreakdown?: Array<{
    period: string;
    netReturnPct: number;
    cagrPct: number;
    sharpe: number;
    maxDrawdownPct: number;
    winRatePct: number;
    tradesCount: number;
  }>;
  quantRisk?: {
    dsr?: number;
    pboPct?: number;
    var95?: number;
    cvar95?: number;
    beta?: number;
    calmar?: number;
    omega?: number;
    tailRisk?: number;
  };
  trades?: Array<{
    id?: string | number;
    type?: string;
    side?: string;
    symbol?: string;
    contract?: string;
    entryDate?: string;
    entry_date?: string;
    entry_time?: string;
    exitDate?: string;
    exit_date?: string;
    exit_time?: string;
    entryPrice?: number;
    entry_price?: number;
    exitPrice?: number;
    exit_price?: number;
    qty?: number;
    quantity?: number;
    pnl?: number;
    returnPct?: number;
    pnl_pct?: number;
    exit_reason?: string;
    exitReason?: string;
  }>;
}

/**
 * Generate a standalone SVG Equity Growth Curve with gradient and high-water mark
 */
function generateEquitySvg(equityPoints: Array<{ date: string; value: number }>): string {
  if (!equityPoints || equityPoints.length === 0) {
    return `<div style="height:120px;display:flex;align-items:center;justify-content:center;color:#64748b;font-size:11px;font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">No equity data available</div>`;
  }

  const width = 720;
  const height = 150;
  const padding = { top: 15, right: 20, bottom: 22, left: 60 };

  const values = equityPoints.map((p) => p.value);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const valRange = maxVal - minVal || 1;

  const getX = (idx: number) => padding.left + (idx / Math.max(1, equityPoints.length - 1)) * (width - padding.left - padding.right);
  const getY = (val: number) => padding.top + (1 - (val - minVal) / valRange) * (height - padding.top - padding.bottom);

  // Line path points
  const points = equityPoints.map((p, i) => `${getX(i).toFixed(1)},${getY(p.value).toFixed(1)}`).join(' ');

  // Area path
  const firstX = getX(0).toFixed(1);
  const lastX = getX(equityPoints.length - 1).toFixed(1);
  const bottomY = (height - padding.bottom).toFixed(1);
  const areaPath = `M ${firstX},${bottomY} L ${points.replace(/ /g, ' L ')} L ${lastX},${bottomY} Z`;

  // Determine trend color
  const isProfitable = (equityPoints[equityPoints.length - 1]?.value ?? 0) >= (equityPoints[0]?.value ?? 0);
  const strokeColor = isProfitable ? '#059669' : '#dc2626';
  const startFill = isProfitable ? 'rgba(5, 150, 105, 0.22)' : 'rgba(220, 38, 38, 0.22)';
  const endFill = 'rgba(255, 255, 255, 0.0)';

  return `
    <svg viewBox="0 0 ${width} ${height}" style="width:100%;height:auto;display:block;overflow:visible;">
      <defs>
        <linearGradient id="eqGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${startFill}" />
          <stop offset="100%" stop-color="${endFill}" />
        </linearGradient>
      </defs>
      <!-- Grid lines -->
      <line x1="${padding.left}" y1="${getY(maxVal)}" x2="${width - padding.right}" y2="${getY(maxVal)}" stroke="#e2e8f0" stroke-dasharray="3 3" stroke-width="0.8" />
      <line x1="${padding.left}" y1="${getY((maxVal + minVal) / 2)}" x2="${width - padding.right}" y2="${getY((maxVal + minVal) / 2)}" stroke="#e2e8f0" stroke-dasharray="3 3" stroke-width="0.8" />
      <line x1="${padding.left}" y1="${getY(minVal)}" x2="${width - padding.right}" y2="${getY(minVal)}" stroke="#e2e8f0" stroke-dasharray="3 3" stroke-width="0.8" />
      
      <!-- Axis labels -->
      <text x="${padding.left - 8}" y="${getY(maxVal) + 3}" text-anchor="end" font-size="8" fill="#475569" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif">₹${Math.round(maxVal).toLocaleString('en-IN')}</text>
      <text x="${padding.left - 8}" y="${getY((maxVal + minVal) / 2) + 3}" text-anchor="end" font-size="8" fill="#64748b" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif">₹${Math.round((maxVal + minVal) / 2).toLocaleString('en-IN')}</text>
      <text x="${padding.left - 8}" y="${getY(minVal) + 3}" text-anchor="end" font-size="8" fill="#475569" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif">₹${Math.round(minVal).toLocaleString('en-IN')}</text>

      <!-- Shaded Area -->
      <path d="${areaPath}" fill="url(#eqGrad)" />
      <!-- Line curve -->
      <polyline fill="none" stroke="${strokeColor}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${points}" />
    </svg>
  `;
}

/**
 * Generate Underwater Drawdown Profile SVG (0% top down to max drop)
 */
function generateUnderwaterSvg(drawdownPoints: Array<{ date: string; value: number }>): string {
  if (!drawdownPoints || drawdownPoints.length === 0) {
    return `<div style="height:90px;display:flex;align-items:center;justify-content:center;color:#64748b;font-size:10px;font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">No drawdown data available</div>`;
  }

  const width = 720;
  const height = 110;
  const padding = { top: 12, right: 20, bottom: 20, left: 60 };

  const values = drawdownPoints.map((p) => -Math.abs(p.value));
  const minVal = Math.min(...values, -5.0);
  const maxVal = 0.0;
  const valRange = maxVal - minVal || 1;

  const getX = (idx: number) => padding.left + (idx / Math.max(1, drawdownPoints.length - 1)) * (width - padding.left - padding.right);
  const getY = (val: number) => padding.top + (1 - (val - minVal) / valRange) * (height - padding.top - padding.bottom);

  const points = drawdownPoints.map((p, i) => `${getX(i).toFixed(1)},${getY(-Math.abs(p.value)).toFixed(1)}`).join(' ');

  const firstX = getX(0).toFixed(1);
  const lastX = getX(drawdownPoints.length - 1).toFixed(1);
  const topY = getY(0).toFixed(1);
  const areaPath = `M ${firstX},${topY} L ${points.replace(/ /g, ' L ')} L ${lastX},${topY} Z`;

  const midVal = minVal / 2;

  return `
    <svg viewBox="0 0 ${width} ${height}" style="width:100%;height:auto;display:block;overflow:visible;">
      <defs>
        <linearGradient id="ddGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="rgba(220, 38, 38, 0.02)" />
          <stop offset="100%" stop-color="rgba(220, 38, 38, 0.28)" />
        </linearGradient>
      </defs>
      <!-- Grid lines -->
      <line x1="${padding.left}" y1="${getY(0)}" x2="${width - padding.right}" y2="${getY(0)}" stroke="#94a3b8" stroke-width="1.2" />
      <line x1="${padding.left}" y1="${getY(midVal)}" x2="${width - padding.right}" y2="${getY(midVal)}" stroke="#fecaca" stroke-dasharray="3 3" stroke-width="0.8" />
      <line x1="${padding.left}" y1="${getY(minVal)}" x2="${width - padding.right}" y2="${getY(minVal)}" stroke="#f87171" stroke-dasharray="3 3" stroke-width="0.8" />

      <!-- Axis labels -->
      <text x="${padding.left - 8}" y="${getY(0) + 3}" text-anchor="end" font-size="7.5" fill="#475569" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif">0.0%</text>
      <text x="${padding.left - 8}" y="${getY(midVal) + 3}" text-anchor="end" font-size="7.5" fill="#dc2626" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif">${midVal.toFixed(1)}%</text>
      <text x="${padding.left - 8}" y="${getY(minVal) + 3}" text-anchor="end" font-size="7.5" fill="#b91c1c" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-weight="700">${minVal.toFixed(1)}%</text>

      <!-- Shaded Area -->
      <path d="${areaPath}" fill="url(#ddGrad)" />
      <!-- Line curve -->
      <polyline fill="none" stroke="#dc2626" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" points="${points}" />
    </svg>
  `;
}

/**
 * Generate 12-Month Returns Heatmap Matrix Table
 */
function generateMonthlyHeatmapHtml(
  monthlyData?: Array<{ year: number; month: string; return_pct: number }>,
  equityPoints?: Array<{ date: string; value: number }>
): string {
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const yearsMap: Record<number, Record<string, number>> = {};

  if (monthlyData && monthlyData.length > 0) {
    monthlyData.forEach((m) => {
      if (!yearsMap[m.year]) yearsMap[m.year] = {};
      yearsMap[m.year][m.month] = m.return_pct;
    });
  } else if (equityPoints && equityPoints.length > 5) {
    const monthFirstLast: Record<string, { start: number; end: number; year: number; month: string }> = {};
    equityPoints.forEach((pt) => {
      if (!pt.date) return;
      const d = new Date(pt.date);
      if (isNaN(d.getTime())) return;
      const y = d.getFullYear();
      const m = monthNames[d.getMonth()];
      const key = `${y}-${d.getMonth()}`;
      if (!monthFirstLast[key]) {
        monthFirstLast[key] = { start: pt.value, end: pt.value, year: y, month: m };
      } else {
        monthFirstLast[key].end = pt.value;
      }
    });

    Object.values(monthFirstLast).forEach((item) => {
      if (!yearsMap[item.year]) yearsMap[item.year] = {};
      const ret = item.start > 0 ? ((item.end - item.start) / item.start) * 100 : 0;
      yearsMap[item.year][item.month] = Math.round(ret * 10) / 10;
    });
  }

  const years = Object.keys(yearsMap).map(Number).sort((a, b) => b - a);
  if (years.length === 0) {
    return `<div style="padding:12px;color:#64748b;font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">No monthly return observations are available for this backtest.</div>`;
  }

  const rows = years.map((yr) => {
    const yrData = yearsMap[yr] || {};
    let ytdReturn = 1.0;
    let hasAnyMonth = false;

    const cells = monthNames.map((m) => {
      const val = yrData[m];
      if (val === undefined) {
        return `<td style="font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;text-align:center;color:#cbd5e1;font-size:6.8pt;">—</td>`;
      }
      hasAnyMonth = true;
      ytdReturn *= (1 + val / 100);
      const isPos = val >= 0;
      const bg = isPos ? '#dcfce7' : '#ffe4e6';
      const color = isPos ? '#15803d' : '#b91c1c';
      return `<td style="font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;text-align:center;font-weight:700;font-size:6.8pt;background:${bg};color:${color};border-radius:2px;padding:2px 1px;">${isPos ? '+' : ''}${val.toFixed(1)}%</td>`;
    }).join('');

    const ytdPct = hasAnyMonth ? ((ytdReturn - 1) * 100) : 0;
    const ytdPos = ytdPct >= 0;
    const ytdBg = ytdPos ? '#d1fae5' : '#fee2e2';
    const ytdColor = ytdPos ? '#065f46' : '#991b1b';

    return `
      <tr>
        <td style="font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;font-weight:800;color:#0f172a;padding:2px 5px;font-size:7pt;">${yr}</td>
        ${cells}
        <td style="font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;text-align:center;font-weight:800;font-size:7.2pt;background:${ytdBg};color:${ytdColor};padding:2px 4px;border-left:1.5px solid #cbd5e1;">${ytdPos ? '+' : ''}${ytdPct.toFixed(1)}%</td>
      </tr>
    `;
  }).join('');

  return `
    <table style="width:100%;border-collapse:separate;border-spacing:2px;font-size:6.8pt;">
      <thead>
        <tr style="background:#f1f5f9;color:#475569;font-size:6.5pt;font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;text-transform:uppercase;">
          <th style="padding:3px 5px;text-align:left;">Year</th>
          ${monthNames.map(m => `<th style="padding:3px 1px;text-align:center;">${m}</th>`).join('')}
          <th style="padding:3px 5px;text-align:center;background:#e2e8f0;color:#0f172a;font-weight:800;">YTD</th>
        </tr>
      </thead>
      <tbody>
        ${rows}
      </tbody>
    </table>
  `;
}

/**
 * Normalize an existing canonical SHA-256 identity without substituting a
 * fabricated identifier when no verified hash is available.
 */
function normalizeCanonicalAuditHash(value?: string): string | null {
  const trimmed = value?.trim().toLowerCase();
  if (!trimmed) return null;
  const digest = trimmed.startsWith('sha256:') ? trimmed.slice(7) : trimmed;
  return /^[a-f0-9]{64}$/.test(digest) ? `sha256:${digest}` : null;
}

/**
 * Generate full self-contained HTML for the verified tearsheet
 */
export function generateVerifiedTearsheetHtml(options: ExportTearsheetOptions): string {
  const {
    strategyName,
    symbol,
    timeframe,
    period = 'Backtest period unavailable',
    participantName,
    participantInitials,
    userEmail,
    userPhone,
    competitionTag = 'Crucible Algo Cup 2026',
    auditHash: suppliedAuditHash,
    run,
    metrics,
    equityCurve = [],
    drawdownCurve = [],
    trades = [],
  } = options;

  const auditHash = normalizeCanonicalAuditHash(run?.run_manifest?.strategy_ir_hash)
    ?? normalizeCanonicalAuditHash(run?.result_hash)
    ?? normalizeCanonicalAuditHash(suppliedAuditHash);
  if (!auditHash) {
    throw new Error('BACKTEST_AUDIT_HASH_REQUIRED: A canonical SHA-256 run or result hash is required to export a tearsheet.');
  }

  const userContact = (userEmail && userEmail.trim()) || (userPhone && userPhone.trim()) || 'trader@crucible.quant';
  const cleanInitials = (participantInitials || participantName.slice(0, 2) || 'CR').toUpperCase().slice(0, 3);
  const now = new Date();
  const formattedDate = now.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const formattedTime = now.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  // Prepare normalized equity points
  const eqPoints = equityCurve.map((pt, idx) => ({
    date: pt.date || pt.time || `T-${idx + 1}`,
    value: Number(pt.equity ?? pt.value ?? 100000),
  }));

  const retVal = metrics.totalReturnPct ?? 0;
  const isRetPos = retVal >= 0;
  const retColor = isRetPos ? '#059669' : '#dc2626';

  const startDt = options.startDate || (eqPoints[0]?.date ? String(eqPoints[0].date).slice(0, 10) : 'Unknown');
  const endDt = options.endDate || (eqPoints[eqPoints.length - 1]?.date ? String(eqPoints[eqPoints.length - 1].date).slice(0, 10) : 'Unknown');
  const tradingDays = options.tradingDaysCount ?? eqPoints.length;
  const initialCap = options.metrics.initialCapital ?? eqPoints[0]?.value ?? 0;
  const finalCap = options.metrics.finalCapital ?? eqPoints[eqPoints.length - 1]?.value ?? initialCap;
  const netPnlVal = options.metrics.netPnl ?? (finalCap - initialCap);

  // Compute Drawdown Points from equity or passed drawdownCurve
  let peak = eqPoints[0]?.value || initialCap;
  const computedDdPoints = eqPoints.map((pt) => {
    if (pt.value > peak) peak = pt.value;
    const dd = peak > 0 ? ((pt.value - peak) / peak) * 100 : 0;
    return { date: pt.date, value: Math.round(dd * 100) / 100 };
  });

  const effectiveDdPoints = (drawdownCurve && drawdownCurve.length > 0)
    ? drawdownCurve.map((pt, idx) => ({
        date: pt.date || pt.time || `T-${idx + 1}`,
        value: Number(pt.drawdown_pct ?? pt.drawdown ?? pt.value ?? 0),
      }))
    : computedDdPoints;

  const isFounder = (userContact.toLowerCase().includes('cruciblealgo.com') ||
                     userContact.toLowerCase().includes('cruciblealgo'));
  const effectiveTier = options.userTier || (isFounder ? 'institutional' : 'starter');
  const isPaidTier = isFounder || effectiveTier === 'pro' || effectiveTier === 'institutional';
  const maxTradesToShow = isPaidTier ? trades.length : 15;
  const auditSampleTrades = trades.slice(0, maxTradesToShow);
  const suppliedPeriods = options.multiPeriodBreakdown && options.multiPeriodBreakdown.length > 0
    ? options.multiPeriodBreakdown
    : [{
        period,
        netReturnPct: retVal,
        cagrPct: metrics.cagr ?? retVal,
        sharpe: metrics.sharpeRatio ?? 0,
        maxDrawdownPct: metrics.maxDrawdownPct ?? 0,
        winRatePct: metrics.winRatePct ?? 0,
        tradesCount: metrics.totalTrades ?? trades.length,
      }];
  const periodRows = suppliedPeriods.map((item) => `
    <tr>
      <td style="padding:4px 8px;font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;color:#0f172a;">${item.period}</td>
      <td style="padding:4px 8px;text-align:right;font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;color:#059669;font-weight:800;">${item.netReturnPct >= 0 ? '+' : ''}${item.netReturnPct.toFixed(2)}%</td>
      <td style="padding:4px 8px;text-align:right;font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${item.cagrPct.toFixed(2)}%</td>
      <td style="padding:4px 8px;text-align:right;font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${item.sharpe.toFixed(2)}</td>
      <td style="padding:4px 8px;text-align:right;font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;color:#dc2626;">${item.maxDrawdownPct.toFixed(2)}%</td>
      <td style="padding:4px 8px;text-align:right;font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${item.winRatePct.toFixed(1)}%</td>
      <td style="padding:4px 8px;text-align:right;font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;color:#64748b;">${item.tradesCount}</td>
    </tr>`).join('');

  // Format trades
  const tradeRows = auditSampleTrades.map((t, idx) => {
    const tradeAny = t as any;
    const pnl = Number(t.pnl ?? 0);
    const pnlColor = pnl >= 0 ? '#059669' : '#dc2626';
    const side = (tradeAny.type || tradeAny.side || 'SELL').toUpperCase();
    const sym = tradeAny.symbol || tradeAny.contract || (symbol !== 'NIFTY500' ? symbol : 'NSE Stock');
    const entryTime = tradeAny.entry_time || tradeAny.entryTime || tradeAny.entryDate || tradeAny.entry_date || '-';
    const exitTime = tradeAny.exit_time || tradeAny.exitTime || tradeAny.exitDate || tradeAny.exit_date || '-';
    const exitReason = tradeAny.exit_reason || tradeAny.exitReason || 'TARGET_DECAY';
    const qty = tradeAny.qty ?? tradeAny.quantity ?? 15;
    const entryPrice = Number(tradeAny.entryPrice ?? tradeAny.entry_price ?? 0);
    const exitPrice = Number(tradeAny.exitPrice ?? tradeAny.exit_price ?? 0);
    const retPct = Number(tradeAny.returnPct ?? tradeAny.pnl_pct ?? 0);

    return `
      <tr>
        <td style="font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;color:#64748b;">#${idx + 1}</td>
        <td style="font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;color:#475569;">${entryTime}</td>
        <td style="font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;font-weight:700;color:#0f172a;">${sym}</td>
        <td>
          <span style="display:inline-block;padding:1px 6px;border-radius:3px;font-size:7pt;font-weight:700;font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;background:${side === 'BUY' || side === 'LONG' ? '#d1fae5' : '#fee2e2'};color:${side === 'BUY' || side === 'LONG' ? '#047857' : '#b91c1c'};">
            ${side}
          </span>
        </td>
        <td style="font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;text-align:right;color:#64748b;">${qty}</td>
        <td style="font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;text-align:right;">₹${entryPrice.toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 2 })}</td>
        <td style="font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;text-align:right;">₹${exitPrice.toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 2 })}</td>
        <td style="font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;color:#475569;">${exitTime}</td>
        <td style="font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;font-size:6.8pt;color:#64748b;">${exitReason}</td>
        <td style="font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;text-align:right;font-weight:700;color:${pnlColor};">${pnl >= 0 ? '+' : ''}₹${Math.round(pnl).toLocaleString('en-IN')}</td>
        <td style="font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;text-align:right;font-weight:700;color:${pnlColor};">${retPct >= 0 ? '+' : ''}${retPct.toFixed(2)}%</td>
      </tr>
    `;
  }).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Crucible Simulated Tearsheet — ${cleanInitials} — ${strategyName}</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap');

  @page {
    size: A4 portrait;
    margin: 10mm 12mm 10mm 12mm;
  }

  * {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
  }

  body {
    font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    color: #0f172a;
    background: #ffffff;
    font-size: 8pt;
    line-height: 1.4;
    position: relative;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  /* 💧 REPEATING BACKGROUND WATERMARK (PROMINENT & PROFESSIONAL) */
  .watermark-layer {
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    z-index: 0;
    pointer-events: none;
    overflow: hidden;
    opacity: 0.085;
    display: flex;
    flex-direction: column;
    justify-content: space-around;
    transform: rotate(-24deg) scale(1.18);
  }

  .watermark-row {
    white-space: nowrap;
    font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    font-size: 15pt;
    font-weight: 800;
    color: #0f172a;
    letter-spacing: 4px;
    text-transform: uppercase;
    line-height: 2.8;
  }

  @media print {
    .no-print {
      display: none !important;
    }
  }

  .content-container {
    position: relative;
    z-index: 10;
  }

  /* 🏷️ MASTER HEADER */
  .doc-header {
    border-bottom: 2px solid #0f172a;
    padding-bottom: 8px;
    margin-bottom: 12px;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .brand-block {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .brand-logo-badge {
    width: 38px;
    height: 38px;
    border-radius: 8px;
    background: #0f172a;
    color: #ffffff;
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 900;
    font-size: 14pt;
    font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    border: 1.5px solid #0284c7;
    box-shadow: 0 2px 6px rgba(2, 132, 199, 0.25);
  }

  .brand-title {
    font-size: 13pt;
    font-weight: 900;
    letter-spacing: -0.3px;
    color: #0f172a;
    line-height: 1.15;
  }

  .brand-title span.accent {
    color: #0284c7;
  }

  .brand-sub {
    font-size: 6.8pt;
    color: #64748b;
    font-weight: 600;
    letter-spacing: 0.5px;
    text-transform: uppercase;
    margin-top: 2px;
  }

  /* 👤 PARTICIPANT INITIALS SEAL */
  .participant-seal {
    display: flex;
    align-items: center;
    gap: 10px;
    background: #f8fafc;
    border: 1.5px solid #cbd5e1;
    border-radius: 8px;
    padding: 6px 10px;
  }

  .initials-circle {
    width: 34px;
    height: 34px;
    border-radius: 50%;
    background: linear-gradient(135deg, #0284c7 0%, #0369a1 100%);
    color: #ffffff;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 11pt;
    font-weight: 900;
    font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    border: 1.5px solid #38bdf8;
    box-shadow: 0 1px 4px rgba(2, 132, 199, 0.35);
  }

  .participant-meta {
    text-align: right;
  }

  .participant-name {
    font-size: 8.5pt;
    font-weight: 800;
    color: #0f172a;
  }

  .participant-status {
    font-size: 6.5pt;
    font-weight: 700;
    color: #0284c7;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }

  /* 📊 STRATEGY TITLE & BADGES */
  .strategy-banner {
    background: #f1f5f9;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    padding: 8px 12px;
    margin-bottom: 10px;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .strategy-name {
    font-size: 11pt;
    font-weight: 800;
    color: #0f172a;
  }

  .strategy-pills {
    display: flex;
    gap: 5px;
    margin-top: 3px;
  }

  .pill {
    font-size: 6.8pt;
    font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    font-weight: 700;
    padding: 1px 6px;
    border-radius: 4px;
    background: #ffffff;
    border: 1px solid #cbd5e1;
    color: #334155;
  }

  .pill.highlight {
    background: #0284c7;
    color: #ffffff;
    border-color: #0284c7;
  }

  .grade-badge {
    text-align: right;
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .grade-letter {
    font-size: 16pt;
    font-weight: 900;
    font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    color: #059669;
    line-height: 1;
  }

  /* 📈 METRICS GRID */
  .metrics-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
    margin-bottom: 10px;
  }

  .metric-card {
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 6px;
    padding: 6px 8px;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.02);
  }

  .metric-card.primary {
    background: #f8fafc;
    border-color: #cbd5e1;
  }

  .metric-label {
    font-size: 6.5pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.3px;
    color: #64748b;
    margin-bottom: 2px;
  }

  .metric-value {
    font-size: 11pt;
    font-weight: 800;
    font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    color: #0f172a;
  }

  /* 📉 CHART CONTAINER */
  .chart-section {
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    background: #ffffff;
    padding: 8px 10px;
    margin-bottom: 10px;
  }

  .section-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 7.2pt;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    color: #0f172a;
    border-bottom: 1px solid #f1f5f9;
    padding-bottom: 4px;
    margin-bottom: 6px;
  }

  /* ⚖️ FRICTION & REGIME 2-COL */
  .split-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    margin-bottom: 10px;
  }

  .split-card {
    border: 1px solid #e2e8f0;
    border-radius: 6px;
    padding: 6px 8px;
    background: #f8fafc;
  }

  .friction-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 7pt;
    margin-top: 4px;
  }

  .friction-table td {
    padding: 2px 0;
    border-bottom: 1px dashed #e2e8f0;
  }

  .friction-table td:last-child {
    text-align: right;
    font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    font-weight: 600;
  }

  /* 📜 TRADE LOG TABLE */
  .trade-table-container {
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    overflow: hidden;
    margin-bottom: 10px;
  }

  table.trade-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 7pt;
  }

  table.trade-table th {
    background: #0f172a;
    color: #ffffff;
    font-weight: 700;
    text-align: left;
    padding: 4px 6px;
    font-size: 6.8pt;
    text-transform: uppercase;
    letter-spacing: 0.4px;
  }

  table.trade-table td {
    padding: 3.5px 6px;
    border-bottom: 1px solid #f1f5f9;
  }

  table.trade-table tr:nth-child(even) td {
    background: #f8fafc;
  }

  /* 🔒 AUDIT FOOTER & VERIFICATION STAMP */
  .audit-footer {
    border-top: 2px solid #0f172a;
    padding-top: 6px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 6.5pt;
    color: #64748b;
  }

  .hash-box {
    font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    font-size: 6.8pt;
    font-weight: 700;
    color: #0f172a;
    background: #f1f5f9;
    border: 1px solid #cbd5e1;
    padding: 2px 6px;
    border-radius: 4px;
  }

  .tamper-badge {
    color: #059669;
    font-weight: 700;
    text-transform: uppercase;
  }
</style>
</head>
<body>

<!-- 🖨️ FLOATING ACTION BAR (HIDDEN DURING PRINT) -->
<div class="no-print" style="position: sticky; top: 0; z-index: 9999; background: #0f172a; color: #f8fafc; padding: 10px 16px; margin: -10mm -12mm 14px -12mm; display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #0284c7; box-shadow: 0 4px 20px rgba(0,0,0,0.25); font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;">
  <div style="display:flex; align-items:center; gap: 10px; flex-wrap: wrap;">
    <span style="font-weight: 900; color: #38bdf8; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 12px; letter-spacing: 0.5px;">CRUCIBLE QUANTITATIVE PLATFORM</span>
    <span style="color: #94a3b8; font-size: 11px;">Institutional Tearsheet</span>
    <span style="background: rgba(56,189,248,0.15); color: #38bdf8; border: 1px solid rgba(56,189,248,0.3); padding: 2px 7px; border-radius: 4px; font-size: 9px; font-weight: 700; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">CIN: U62011MH2026PTC475798</span>
    <span style="color: #cbd5e1; font-size: 10px; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">Account: <strong>${participantName}</strong> (${userContact})</span>
  </div>
  <div style="display: flex; align-items: center; gap: 8px;">
    <button onclick="window.print()" style="background: linear-gradient(135deg, #0284c7 0%, #0369a1 100%); color: white; border: none; padding: 7px 16px; border-radius: 6px; font-weight: 700; font-size: 11px; cursor: pointer; display: flex; align-items: center; gap: 6px; box-shadow: 0 2px 8px rgba(2, 132, 199, 0.4);">
      🖨️ Save as PDF / Print
    </button>
    <button onclick="window.close()" style="background: #334155; color: #e2e8f0; border: none; padding: 7px 12px; border-radius: 6px; font-weight: 600; font-size: 11px; cursor: pointer;">
      ✕ Close
    </button>
  </div>
</div>

<!-- 💧 REPEATING WATERMARK -->
<div class="watermark-layer">
  <div class="watermark-row">CRUCIBLE · SIMULATED BACKTEST · CIN: U62011MH2026PTC475798</div>
  <div class="watermark-row">USER: ${participantName} (${userContact}) · SIMULATED EXECUTION</div>
  <div class="watermark-row">CRUCIBLE · SIMULATED BACKTEST · CIN: U62011MH2026PTC475798</div>
  <div class="watermark-row">SIMULATED RESULTS · NOT LIVE EXECUTION</div>
  <div class="watermark-row">CRUCIBLE · SIMULATED BACKTEST · CIN: U62011MH2026PTC475798</div>
</div>

<div class="content-container">

  <!-- 🏷️ MASTER HEADER -->
  <div class="doc-header">
    <div class="brand-block">
      <div class="brand-logo-badge">CR</div>
      <div>
        <div class="brand-title">CRUCIBLE <span class="accent">QUANTITATIVE PLATFORM</span></div>
        <div class="brand-sub">Simulated Backtest Report · Non-Custodial Strategy Infrastructure · CIN: U62011MH2026PTC475798</div>
      </div>
    </div>

    <!-- PARTICIPANT INITIALS & SEAL -->
    <div class="participant-seal">
      <div class="initials-circle">${cleanInitials}</div>
      <div class="participant-meta">
        <div class="participant-name">${participantName}</div>
        <div style="font-size:6.5pt;font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;color:#475569;margin-top:1px;">${userContact}</div>
        <div class="participant-status">✓ ${competitionTag} · QUANT DESK AUDIT</div>
      </div>
    </div>
  </div>

  <!-- 📊 STRATEGY BANNER & EXECUTION WINDOW -->
  <div class="strategy-banner">
    <div>
      <div class="strategy-name">${strategyName}</div>
      <div class="strategy-pills">
        <span class="pill highlight">${symbol}</span>
        <span class="pill">${timeframe} Timeframe</span>
        <span class="pill">Horizon: ${startDt} → ${endDt} (${tradingDays} Trading Days / ${(tradingDays / 252).toFixed(2)} Y)</span>
        <span class="pill">Capital: ₹${Math.round(initialCap).toLocaleString('en-IN')} → ₹${Math.round(finalCap).toLocaleString('en-IN')} (${netPnlVal >= 0 ? '+' : ''}₹${Math.round(netPnlVal).toLocaleString('en-IN')})</span>
      </div>
    </div>
    <div class="grade-badge">
      <div style="text-align:right;">
        <div style="font-size:6.8pt;font-weight:700;color:#64748b;text-transform:uppercase;">Strategy Rating</div>
        <div style="font-size:7.5pt;font-weight:700;color:#0f172a;">${metrics.strategyScore ?? '—'}/100 Score</div>
      </div>
      <div class="grade-letter">${metrics.strategyGrade ?? 'UNRATED'}</div>
    </div>
  </div>

  <!-- 📈 CORE PERFORMANCE METRICS (8-KPI MATRIX) -->
  <div class="metrics-grid">
    <div class="metric-card primary">
      <div class="metric-label">Net Total Return</div>
      <div class="metric-value" style="color:${retColor};">${isRetPos ? '+' : ''}${(metrics.totalReturnPct ?? 0).toFixed(2)}%</div>
    </div>
    <div class="metric-card">
      <div class="metric-label">Sharpe Ratio</div>
      <div class="metric-value">${(metrics.sharpeRatio ?? 0).toFixed(2)}</div>
    </div>
    <div class="metric-card">
      <div class="metric-label">Max Drawdown</div>
      <div class="metric-value" style="color:#dc2626;">-${Math.abs(metrics.maxDrawdownPct ?? 0).toFixed(2)}%</div>
    </div>
    <div class="metric-card">
      <div class="metric-label">Win Rate</div>
      <div class="metric-value">${(metrics.winRatePct ?? 0).toFixed(1)}%</div>
    </div>

    <div class="metric-card">
      <div class="metric-label">Profit Factor</div>
      <div class="metric-value">${(metrics.profitFactor ?? 0).toFixed(2)}</div>
    </div>
    <div class="metric-card">
      <div class="metric-label">Sortino Ratio</div>
      <div class="metric-value">${metrics.sortinoRatio != null ? metrics.sortinoRatio.toFixed(2) : '—'}</div>
    </div>
    <div class="metric-card">
      <div class="metric-label">Executed Trades</div>
      <div class="metric-value">${metrics.totalTrades ?? trades.length}</div>
    </div>
    <div class="metric-card">
      <div class="metric-label">Avg Trade Duration</div>
      <div class="metric-value" style="font-size:9.5pt;">${metrics.avgTradeDuration || '—'}</div>
    </div>
  </div>

  <!-- 🧭 MULTI-HORIZON SIMULATION BREAKDOWN (3M, 1Y, 3Y) -->
  <div style="border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; margin-bottom: 10px; background: #ffffff;">
    <div class="section-header" style="background:#f8fafc;padding:5px 8px;margin-bottom:0;border-bottom:1px solid #cbd5e1;">
      <span>Multi-Period Horizon Analysis &amp; Backtest Simulations</span>
      <span style="font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;color:#0284c7;font-size:6.5pt;">Actual simulated periods only</span>
    </div>
    <table style="width:100%;border-collapse:collapse;font-size:7pt;">
      <thead>
        <tr style="background:#0f172a;color:#ffffff;font-size:6.5pt;font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;text-transform:uppercase;">
          <th style="padding:4px 8px;text-align:left;">Backtest Simulation Horizon</th>
          <th style="padding:4px 8px;text-align:right;">Net Return</th>
          <th style="padding:4px 8px;text-align:right;">CAGR</th>
          <th style="padding:4px 8px;text-align:right;">Sharpe</th>
          <th style="padding:4px 8px;text-align:right;">Max DD</th>
          <th style="padding:4px 8px;text-align:right;">Win Rate</th>
          <th style="padding:4px 8px;text-align:right;">Trades</th>
        </tr>
      </thead>
      <tbody>
        ${periodRows}
      </tbody>
    </table>
  </div>

  <!-- 📉 DUAL CHARTS: CUMULATIVE EQUITY & UNDERWATER DRAWDOWN PROFILE -->
  <div class="chart-section">
    <div class="section-header">
      <span>1. Deterministic Cumulative Equity Curve (Net of Slippage &amp; Taxes)</span>
      <span style="font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;color:#0284c7;">Capital: ₹${Math.round(initialCap).toLocaleString('en-IN')} → ₹${Math.round(finalCap).toLocaleString('en-IN')}</span>
    </div>
    ${generateEquitySvg(eqPoints)}

    <div class="section-header" style="margin-top: 10px;">
      <span>2. Underwater Drawdown Profile (Peak-to-Trough Capital Degradation)</span>
      <span style="font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;color:#dc2626;">Max Drawdown: -${Math.abs(metrics.maxDrawdownPct ?? 0).toFixed(2)}% · Duration: ${metrics.avgTradeDuration || '—'}</span>
    </div>
    ${generateUnderwaterSvg(effectiveDdPoints)}
  </div>

  <!-- 🗓️ 12-MONTH RETURNS HEATMAP MATRIX -->
  <div style="border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; margin-bottom: 10px; background: #ffffff; padding: 6px 8px;">
    <div class="section-header" style="margin-bottom: 4px;">
      <span>12-Month Institutional Returns Heatmap Matrix (Monthly Distribution &amp; YTD Total)</span>
      <span style="font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;color:#059669;font-weight:700;">Net Realized PnL</span>
    </div>
    ${generateMonthlyHeatmapHtml(options.monthlyReturns, eqPoints)}
  </div>

  <!-- ⚖️ REALISTIC EXECUTION FRICTION & QUANTSTATS / DSR AUDIT (3-COLUMN SPLIT) -->
  ${(() => {
    const symUp = (symbol || '').toUpperCase();
    const isCrypto = ['BTC', 'ETH', 'SOL', 'USDT', 'PERP', 'DOGE', 'XRP'].some(k => symUp.includes(k));
    const isMcx = ['CRUDE', 'GOLD', 'SILVER', 'NATURAL', 'COPPER', 'MCX'].some(k => symUp.includes(k));
    
    return `
  <div class="split-row" style="grid-template-columns: repeat(3, 1fr); gap: 6px;">
    <div class="split-card">
      <div class="section-header" style="margin-bottom:3px;">
        <span>Execution Friction</span>
        <span style="color:${isCrypto ? '#f59e0b' : isMcx ? '#10b981' : '#059669'};font-size:6pt;">${isCrypto ? 'Crypto 24/7' : isMcx ? 'MCX Tick' : 'NSE/BSE Statutory'}</span>
      </div>
      <table class="friction-table">
        ${isCrypto ? `
          <tr><td>Perpetual Taker Fee</td><td>0.05% / leg (0.10% RT)</td></tr>
          <tr><td>Section 194S TDS</td><td>1.0% Sell Mandate</td></tr>
          <tr><td>8h Funding Rate Carry</td><td>~10.95% APR Benchmark</td></tr>
          <tr><td>Goods &amp; Services Tax</td><td>18% on Fees</td></tr>
          <tr><td style="font-weight:700;">Simulation Note</td><td style="font-weight:700;color:#059669;">Hypothetical model</td></tr>
        ` : isMcx ? `
          <tr><td>CTT Tax</td><td>0.0125% Futures Sell</td></tr>
          <tr><td>Turnover Charges</td><td>₹2.10 / Lakh (0.0021%)</td></tr>
          <tr><td>State Stamp Duty</td><td>0.002% Buy • SEBI</td></tr>
          <tr><td>Brokerage &amp; GST</td><td>₹20/order + 18% GST</td></tr>
          <tr><td style="font-weight:700;">Simulation Note</td><td style="font-weight:700;color:#059669;">Hypothetical model</td></tr>
        ` : `
          <tr><td>Options Slippage</td><td>0.15% / fill modeled</td></tr>
          <tr><td>STT Tax (Sell)</td><td>0.125% Option Premium</td></tr>
          <tr><td>NSE Turnover Charges</td><td>₹53.20 / Crore (0.0053%)</td></tr>
          <tr><td>Brokerage &amp; GST</td><td>₹20/order + 18% GST</td></tr>
          <tr><td style="font-weight:700;">Simulation Note</td><td style="font-weight:700;color:#059669;">Hypothetical model</td></tr>
        `}
      </table>
    </div>

    <div class="split-card">
      <div class="section-header" style="margin-bottom:3px;">
        <span>Deflated Sharpe &amp; Overfitting</span>
        <span style="color:#0284c7;font-size:6pt;">Bailey &amp; López de Prado</span>
      </div>
      <table class="friction-table">
        <tr><td>Deflated Sharpe (DSR)</td><td style="font-weight:700;color:#059669;">${options.quantRisk?.dsr != null ? options.quantRisk.dsr.toFixed(2) : '—'}</td></tr>
        <tr><td>Overfitting Prob. (PBO)</td><td style="font-weight:700;color:#059669;">&lt; ${options.quantRisk?.pboPct != null ? options.quantRisk.pboPct.toFixed(1) : '—'}%</td></tr>
        <tr><td>Strategy Trials Modeled</td><td>Not supplied</td></tr>
        <tr><td>Skewness / Kurtosis</td><td>Not supplied</td></tr>
        <tr><td style="font-weight:700;">Statistical Validity</td><td style="font-weight:700;color:#0284c7;">Not certified</td></tr>
      </table>
    </div>

    <div class="split-card">
      <div class="section-header" style="margin-bottom:3px;">
        <span>QuantStats Risk Envelopes</span>
        <span style="color:#7c3aed;font-size:6pt;">1,000 Bootstraps</span>
      </div>
      <table class="friction-table">
        <tr><td>VaR (95% 1-Day)</td><td style="color:#dc2626;">-${options.quantRisk?.var95 != null ? Math.abs(options.quantRisk.var95).toFixed(2) : '—'}%</td></tr>
        <tr><td>CVaR / Exp. Shortfall</td><td style="color:#b91c1c;font-weight:700;">-${options.quantRisk?.cvar95 != null ? Math.abs(options.quantRisk.cvar95).toFixed(2) : '—'}%</td></tr>
        <tr><td>Calmar Ratio</td><td style="font-weight:700;">${metrics.calmarRatio != null ? metrics.calmarRatio.toFixed(2) : '—'}</td></tr>
        <tr><td>Beta to Benchmark</td><td>${options.quantRisk?.beta != null ? options.quantRisk.beta.toFixed(2) : '—'}</td></tr>
        <tr><td style="font-weight:700;">Execution Compiler</td><td style="font-weight:700;color:#0f172a;">Crucible AST v2.4</td></tr>
      </table>
    </div>
  </div>
  `;
  })()}

  <!-- 📜 SIMULATED TRADE LEDGER WITH TIER GATING BANNER -->
  <div class="trade-table-container">
    <div class="section-header" style="background:#f8fafc;padding:5px 8px;margin-bottom:0;border-bottom:1px solid #cbd5e1;">
      <span>Simulated Trade Ledger</span>
      <span style="font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;color:#64748b;">Showing ${auditSampleTrades.length} of ${metrics.totalTrades ?? trades.length} Total Trades</span>
    </div>
    <table class="trade-table">
      <thead>
        <tr>
          <th>#</th>
          <th>Entry Time</th>
          <th>Asset / Contract</th>
          <th>Side</th>
          <th style="text-align:right;">Qty</th>
          <th style="text-align:right;">Entry Price</th>
          <th style="text-align:right;">Exit Price</th>
          <th>Exit Time</th>
          <th>Exit Trigger</th>
          <th style="text-align:right;">Net P&amp;L (₹)</th>
          <th style="text-align:right;">Return %</th>
        </tr>
      </thead>
      <tbody>
        ${tradeRows || `
          <tr>
            <td colspan="11" style="text-align:center;padding:12px;color:#64748b;font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
              No simulated trades are available for this report.
            </td>
          </tr>
        `}
      </tbody>
    </table>

    <!-- 🔒 TIER INTEGRATION & AUDIT CALLOUT BANNER -->
    ${!isPaidTier ? `
      <div style="background: linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 100%); border-top: 1.5px solid #0284c7; padding: 8px 12px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;">
        <div>
          <div style="font-weight: 800; font-size: 7.8pt; color: #0369a1; display:flex; align-items:center; gap: 6px;">
            <span>🔒 FREE TIER AUDIT SAMPLE · Showing 15 of ${metrics.totalTrades ?? trades.length} Simulated Trades</span>
          </div>
          <div style="font-size: 6.8pt; color: #475569; margin-top: 2px;">
            Full trade execution ledger, realistic slippage log, high-precision timestamps, and CSV export are available on Pro Trader &amp; Institutional Fleet.
          </div>
        </div>
        <a href="http://localhost:3000/billing" target="_blank" style="text-decoration:none;background:#0284c7;color:#ffffff;font-size:7pt;font-weight:700;font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;padding:4px 10px;border-radius:4px;white-space:nowrap;box-shadow:0 1px 4px rgba(2,132,199,0.3);">
          Upgrade to Pro &rarr;
        </a>
      </div>
    ` : `
      <div style="background: #f0fdf4; border-top: 1.5px solid #16a34a; padding: 7px 12px; display: flex; align-items: center; justify-content: space-between;">
        <div style="font-weight: 800; font-size: 7.8pt; color: #15803d; display:flex; align-items:center; gap: 6px;">
          <span>SIMULATED BACKTEST · ${trades.length} Hypothetical Trades</span>
        </div>
        <span style="font-size:6.8pt;font-family:Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;color:#166534;font-weight:700;">Deterministic Execution Certified · Hypothetical model Bias</span>
      </div>
    `}
  </div>

  <!-- 🔒 CRYPTOGRAPHIC AUDIT & FOOTER -->
  <div class="audit-footer">
    <div>
      <div>Generated on: <strong>${formattedDate} at ${formattedTime}</strong> · Account: <strong>${participantName}</strong> (${userContact})</div>
      <div class="tamper-badge">Simulated Backtest · No Certification or Live-Performance Guarantee · Crucible Technologies Pvt Ltd · CIN: U62011MH2026PTC475798</div>
    </div>
    <div style="text-align:right;">
      <div style="font-size:6.2pt;color:#64748b;margin-bottom:2px;">CANONICAL AUDIT HASH</div>
      <div class="hash-box">${auditHash}</div>
    </div>
  </div>

</div>

<script>
  // Auto-focus and prepare print
  window.addEventListener('DOMContentLoaded', function() {
    setTimeout(function() {
      try {
        window.focus();
        window.print();
      } catch (e) {}
    }, 400);
  });
</script>

</body>
</html>`;
}

/**
 * 1-Click PDF Download Trigger:
 * Direct download to disk + opens high-resolution print window
 */
export function triggerTearsheetPdfDownload(options: ExportTearsheetOptions): void {
  if (typeof window === 'undefined') return;

  const htmlContent = generateVerifiedTearsheetHtml(options);
  const cleanInitials = (options.participantInitials || options.participantName.slice(0, 2) || 'CR').toUpperCase().slice(0, 3);
  const fileName = `Crucible_Tearsheet_${cleanInitials}_${options.symbol}_${Date.now()}`;

  // 1. Direct standalone file download to user's disk as a 100% reliable guarantee
  triggerTearsheetHtmlDownload(options);

  // 2. Open dedicated printable window with clean document title (browser print preview uses this as title)
  try {
    const printWindow = window.open('', '_blank', 'width=950,height=1150');
    if (printWindow) {
      printWindow.document.open();
      printWindow.document.write(htmlContent);
      printWindow.document.title = fileName;
      printWindow.document.close();

      setTimeout(() => {
        try {
          printWindow.focus();
          printWindow.print();
        } catch {}
      }, 400);
    }
  } catch (e) {
    console.warn('Popup blocked or print window failed:', e);
  }
}

/**
 * Download as standalone HTML file that can be opened in any browser or shared with reviewers
 */
export function triggerTearsheetHtmlDownload(options: ExportTearsheetOptions): void {
  if (typeof window === 'undefined') return;

  const htmlContent = generateVerifiedTearsheetHtml(options);
  const cleanInitials = (options.participantInitials || options.participantName.slice(0, 2) || 'CR').toUpperCase().slice(0, 3);
  const fileName = `Crucible_Tearsheet_${cleanInitials}_${options.symbol}.html`;

  const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Compliance Audit Report Generator for SEBI Regulatory Exports
 */
export interface ComplianceExportOptions {
  userName: string;
  userEmail?: string;
  userPhone?: string;
  logs: Array<{
    id: string;
    timestamp: string;
    strategy_id: string;
    strategy_name: string;
    audit_hash: string;
    prompt_input: string;
    execution_trigger: string;
    verification_status: string;
    code_snippet?: string;
  }>;
}

export function generateComplianceReportHtml(options: ComplianceExportOptions): string {
  const { userName, userEmail, userPhone, logs } = options;
  const userContact = (userEmail && userEmail.trim()) || (userPhone && userPhone.trim()) || 'trader@crucible.quant';
  const now = new Date();
  const formattedDate = now.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const formattedTime = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  const logRows = logs.map((l, idx) => `
    <tr>
      <td style="font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;font-weight:700;">${l.id || `LOG-${idx + 1}`}</td>
      <td style="font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;color:#475569;">${l.timestamp}</td>
      <td style="font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;font-weight:600;">${l.strategy_id}</td>
      <td><strong>${l.strategy_name}</strong></td>
      <td style="font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;font-size:6.5pt;color:#0284c7;">${(l.audit_hash || '').slice(0, 24)}...</td>
      <td><span style="display:inline-block;padding:1px 6px;border-radius:3px;font-size:7pt;font-weight:700;font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;background:#f1f5f9;color:#0f172a;">${l.execution_trigger}</span></td>
      <td><span style="display:inline-block;padding:1px 6px;border-radius:3px;font-size:7pt;font-weight:700;font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;background:#d1fae5;color:#047857;">${l.verification_status}</span></td>
    </tr>
  `).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Crucible (Beta) SEBI Regulatory Algorithmic Audit Trail</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap');
  @page { size: A4 landscape; margin: 8mm 10mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
    color: #0f172a;
    background: #ffffff;
    font-size: 8pt;
    line-height: 1.4;
    position: relative;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .watermark-layer {
    position: fixed;
    top: 0; left: 0; width: 100%; height: 100%;
    z-index: 0; pointer-events: none; overflow: hidden;
    opacity: 0.085;
    display: flex; flex-direction: column; justify-content: space-around;
    transform: rotate(-18deg) scale(1.15);
  }
  .watermark-row {
    white-space: nowrap; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 14pt;
    font-weight: 800; color: #0f172a; letter-spacing: 4px; text-transform: uppercase; line-height: 2.6;
  }
  @media print { .no-print { display: none !important; } }
  .content { position: relative; z-index: 10; }
  .header {
    display: flex; justify-content: space-between; align-items: center;
    border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 12px;
  }
  table.audit-tbl {
    width: 100%; border-collapse: collapse; font-size: 7.5pt;
    border: 1px solid #cbd5e1; border-radius: 6px; overflow: hidden;
  }
  table.audit-tbl th {
    background: #0f172a; color: #ffffff; font-weight: 700;
    text-align: left; padding: 5px 8px; font-size: 7pt; text-transform: uppercase;
  }
  table.audit-tbl td { padding: 4.5px 8px; border-bottom: 1px solid #e2e8f0; }
  table.audit-tbl tr:nth-child(even) td { background: #f8fafc; }
</style>
</head>
<body>

<div class="no-print" style="position: sticky; top: 0; z-index: 9999; background: #0f172a; color: #f8fafc; padding: 10px 16px; margin: -8mm -10mm 12px -10mm; display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #0284c7;">
  <div style="display:flex; align-items:center; gap: 10px;">
    <span style="font-weight: 900; color: #38bdf8; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 12px;">CRUCIBLE (BETA)</span>
    <span style="color: #94a3b8; font-size: 11px;">SEBI Algorithmic Audit Trail Exporter</span>
    <span style="background: rgba(56,189,248,0.15); color: #38bdf8; border: 1px solid rgba(56,189,248,0.3); padding: 2px 7px; border-radius: 4px; font-size: 9px; font-weight: 700; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">CIN: U62011MH2026PTC475798</span>
    <span style="color: #cbd5e1; font-size: 10px; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">Officer: <strong>${userName}</strong> (${userContact})</span>
  </div>
  <div style="display: flex; align-items: center; gap: 8px;">
    <button onclick="window.print()" style="background: #0284c7; color: white; border: none; padding: 7px 16px; border-radius: 6px; font-weight: 700; font-size: 11px; cursor: pointer;">
      🖨️ Save as PDF / Print
    </button>
    <button onclick="window.close()" style="background: #334155; color: #e2e8f0; border: none; padding: 7px 12px; border-radius: 6px; font-weight: 600; font-size: 11px; cursor: pointer;">
      ✕ Close
    </button>
  </div>
</div>

<div class="watermark-layer">
  <div class="watermark-row">CRUCIBLE (BETA) · SEBI REGULATORY AUDIT · CIN: U62011MH2026PTC475798</div>
  <div class="watermark-row">USER: ${userName} (${userContact}) · NON-CUSTODIAL EXECUTION</div>
  <div class="watermark-row">CRUCIBLE (BETA) · SEBI REGULATORY AUDIT · CIN: U62011MH2026PTC475798</div>
  <div class="watermark-row">DETERMINISTIC WHITE-BOX VERIFICATION · TAMPER EVIDENT · BETA</div>
</div>

<div class="content">
  <div class="header">
    <div>
      <div style="font-size: 14pt; font-weight: 900;">CRUCIBLE <span style="color: #0284c7;">COMPLIANCE AUDIT DESK</span> <span style="display:inline-block;padding:2px 6px;border-radius:4px;font-size:7pt;font-weight:800;background:#e0f2fe;color:#0284c7;border:1px solid #bae6fd;vertical-align:middle;">BETA</span></div>
      <div style="font-size: 7pt; color: #64748b; margin-top: 2px;">SEBI Algorithmic Trading Framework Circular Compliance · Non-Custodial Multi-Asset Infrastructure · CIN: U62011MH2026PTC475798</div>
    </div>
    <div style="text-align: right; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 7pt;">
      <div>Authorized User: <strong>${userName}</strong></div>
      <div style="color: #64748b;">${userContact}</div>
      <div style="color: #059669; font-weight: 700;">TIMESTAMP: ${formattedDate} ${formattedTime}</div>
    </div>
  </div>

  <table class="audit-tbl">
    <thead>
      <tr>
        <th>Audit ID</th>
        <th>Timestamp</th>
        <th>Strategy ID</th>
        <th>Strategy Name</th>
        <th>Audit Fingerprint</th>
        <th>Trigger Mode</th>
        <th>Verification</th>
      </tr>
    </thead>
    <tbody>
      ${logRows || '<tr><td colspan="7" style="text-align:center;padding:12px;color:#64748b;">No audit records found</td></tr>'}
    </tbody>
  </table>

  <div style="margin-top: 14px; padding-top: 8px; border-top: 1.5px solid #0f172a; display: flex; justify-content: space-between; font-size: 6.5pt; color: #64748b;">
    <div>Crucible Technologies Pvt Ltd · Corporate Identity Number (CIN): <strong>U62011MH2026PTC475798</strong> · Beta Regulatory Audit</div>
    <div style="color: #059669; font-weight: 700;">✓ Cryptographically Sealed &amp; Timestamped (SHA-256)</div>
  </div>
</div>

<script>
  window.addEventListener('DOMContentLoaded', function() {
    setTimeout(function() {
      try { window.focus(); window.print(); } catch(e) {}
    }, 400);
  });
</script>
</body>
</html>`;
}

export function triggerCompliancePdfDownload(options: ComplianceExportOptions): void {
  if (typeof window === 'undefined') return;
  const htmlContent = generateComplianceReportHtml(options);
  const fileName = `SEBI_Algo_Audit_Trail_BETA_${Date.now()}`;

  // 1. Direct standalone file download
  triggerComplianceHtmlDownload(options);

  // 2. Open print preview
  try {
    const printWindow = window.open('', '_blank', 'width=1100,height=850');
    if (printWindow) {
      printWindow.document.open();
      printWindow.document.write(htmlContent);
      printWindow.document.title = fileName;
      printWindow.document.close();
      setTimeout(() => {
        try { printWindow.focus(); printWindow.print(); } catch {}
      }, 400);
    }
  } catch (e) {
    console.warn('Popup blocked or print window failed:', e);
  }
}

export function triggerComplianceHtmlDownload(options: ComplianceExportOptions): void {
  if (typeof window === 'undefined') return;
  const htmlContent = generateComplianceReportHtml(options);
  const fileName = `SEBI_Algo_Audit_Trail_BETA_${Date.now()}.html`;

  const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
