import React from 'react';
import { isStrategyOptionsType } from '@/lib/strategyTypeHelper';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  explanation?: string;
  hasSummaryCard?: boolean;
  synthesis_spec?: any;
  isQnA?: boolean;
  disclaimer?: string;
  suggestedAction?: { label: string; promptToGenerate: string };
  suggestedRefinements?: string[];
  tabActions?: Array<{ label: string; tab: 'nodes' | 'tearsheet' | 'payoff' }>;
  attachment?: { type: 'image'; base64: string; name?: string };
  failedPrompt?: string;
  canRetry?: boolean;
}

export function isStrategyRebalanceType(strat: any): boolean {
  if (!strat) return false;
  const archetype = String(strat.engine_archetype || strat.meta?.archetype || strat.identified_archetype || '').toUpperCase();
  const name = String(strat.strategy_name || strat.meta?.name || strat.strategyName || strat.name || '').toUpperCase();
  const id = String(strat.blueprint_id || strat.strategy_id || '').toUpperCase();
  return (
    archetype.includes('REBALANCE') ||
    archetype.includes('FACTOR_ROTATION') ||
    archetype.includes('ALL_WEATHER') ||
    archetype.includes('RISK_PARITY') ||
    name.includes('ROTATION') ||
    name.includes('REBALANCE') ||
    name.includes('ALL-WEATHER') ||
    name.includes('ALL WEATHER') ||
    id.includes('FACTOR_') ||
    id.includes('REBALANCE') ||
    id.includes('ALL_WEATHER') ||
    strat.config_type === 'PORTFOLIO_REBALANCE' ||
    strat.market_segment === 'etfs' ||
    strat.asset_class === 'etfs' ||
    Array.isArray(strat.portfolio_assets)
  );
}

export function buildPlainEnglishStrategyMessage(strat: any, options?: { isTemplate?: boolean; userPrompt?: string }): string {
  if (!strat) return '';
  const name = strat.meta?.name || strat.name || strat.strategyName || 'Quantitative Strategy';
  const sym = strat.symbol || strat.asset || strat.market?.symbols?.[0] || 'NIFTY50';
  const timeframe = strat.timeframeDisplay || (typeof strat.timeframe === 'string' ? strat.timeframe : strat.timeframe?.candle_interval) || '15m';

  // Sanitize description: strip any AI slop, regulatory buzzwords, or AST compile claims
  const rawDesc = strat.description || strat.meta?.description || strat.plain_english_summary || '';
  const cleanDesc = rawDesc
    .replace(/•\s*\*\*SEBI\/CBOE.*?\n?/gi, '')
    .replace(/Deterministic Institutional Blueprint Verified/gi, '')
    .replace(/Deterministic Parameter Refinement Applied/gi, '')
    .replace(/⚡\s*Compiled by Furnace-\d.*?grammar\.\s*/gi, '')
    .replace(/### Needful Parameters to Configure:[\s\S]*$/gi, '')
    .replace(/\[object Object\]/g, 'ATM')
    .trim();

  // Systematic Portfolio Rebalancer Presentation
  if (isStrategyRebalanceType(strat)) {
    const assetsCount = Array.isArray(strat.portfolio_assets) ? strat.portfolio_assets.length : 5;
    const cadence = strat.rebalance_cadence || 'Monthly';
    const drift = strat.drift_tolerance_pct || 5;
    const greeting = options?.isTemplate
      ? `I've loaded the **${name}** systematic rebalancing portfolio.`
      : `I've synthesized **${name}** for systematic wealth rebalancing.`;

    const isUsRebal = ['NASDAQ', 'NYSE', 'NYSE_ARCA', 'NYSE_AMERICAN', 'BATS', 'US_EQUITY'].includes(String(strat.market?.exchange || '').toUpperCase()) || String(strat.schema_version || '').includes('US');
    return `${greeting}

${cleanDesc ? `${cleanDesc}\n\n` : ''}• **Allocation & Cadence**: ${assetsCount} Asset Universe | ${cadence} Rebalancing (±${drift}% Drift Corridor)
• **Capital Shield**: ${strat.trend_shield_enabled ? '200-DMA trend rule enabled; review defensive allocation changes before execution' : 'Disabled for this policy'}
• **Execution**: ${isUsRebal ? 'US ETF / Cash Equity Basket (Alpaca)' : '1-Click Non-Custodial Delivery Basket (CNC via Zerodha Kite & Dhan)'}

You can inspect and fine-tune your asset weights in the **Portfolio Canvas** tab, or evaluate historical compounding across 1Y, 3Y, 5Y, and 10Y in **Tearsheet**.`;
  }

  const isOptions = isStrategyOptionsType(strat);

  // Risk parameters
  const slRule = Array.isArray(strat.exit_condition?.rules) ? strat.exit_condition.rules.find((r: string) => /stop\s*loss/i.test(r)) : null;
  const tpRule = Array.isArray(strat.exit_condition?.rules) ? strat.exit_condition.rules.find((r: string) => /target|take\s*profit/i.test(r)) : null;

  const formatRiskObj = (val: any): string | null => {
    if (!val) return null;
    if (typeof val === 'number' || typeof val === 'string') return String(val);
    if (typeof val === 'object' && val.value !== undefined) {
      return val.mode === 'PERCENTAGE' ? `${val.value}%` : val.mode === 'POINTS' ? `${val.value} pts` : `${val.value}`;
    }
    return null;
  };

  const sl = strat.risk_management?.stop_loss_pct
    ? `${strat.risk_management.stop_loss_pct}%`
    : strat.risk_management?.stop_loss_points
    ? `${strat.risk_management.stop_loss_points} pts`
    : formatRiskObj(strat.risk_management?.stop_loss)
    || (strat.exit_condition?.stop_loss_pct
      ? `${strat.exit_condition.stop_loss_pct}%`
      : strat.exit_condition?.stop_loss_points
      ? `${strat.exit_condition.stop_loss_points} pts`
      : slRule
      ? slRule.replace(/^stop\s*loss\s*:\s*/i, '')
      : isOptions ? '25% (per leg)' : 'None (Signal Reversal / Session Close)');

  const tp = strat.risk_management?.take_profit_pct
    ? `${strat.risk_management.take_profit_pct}%`
    : strat.risk_management?.take_profit_points
    ? `${strat.risk_management.take_profit_points} pts`
    : formatRiskObj(strat.risk_management?.target_profit)
    || formatRiskObj(strat.risk_management?.take_profit)
    || (strat.exit_condition?.take_profit_pct
      ? `${strat.exit_condition.take_profit_pct}%`
      : strat.exit_condition?.take_profit_points
      ? `${strat.exit_condition.take_profit_points} pts`
      : tpRule
      ? tpRule.replace(/^target\s*:\s*/i, '')
      : isOptions ? '50% (premium decay)' : 'None (Trailing / Signal Exit)');

  const isUsStrat = ['NASDAQ', 'NYSE', 'NYSE_ARCA', 'NYSE_AMERICAN', 'BATS', 'US_EQUITY', 'US_OPTIONS', 'US_FUTURES', 'CME', 'CBOT', 'NYMEX', 'COMEX'].includes(String(strat.market?.exchange || '').toUpperCase());
  const squareOff = strat.execution_rules?.mandatory_square_off || strat.execution_rules?.square_off || strat.timeframe?.mandatory_square_off || (strat.risk?.square_off_et ? `${strat.risk.square_off_et} ET` : null) || (strat.risk?.square_off_ist ? `${strat.risk.square_off_ist} IST` : null) || (isUsStrat ? (strat.timeframe?.candle_interval === '1d' ? 'Positional (Daily)' : '15:45 ET') : '15:15 IST');

  // Structure legs only when appropriate
  let legsText = '';
  const legs = Array.isArray(strat.execution_legs) && strat.execution_legs.length > 0
    ? strat.execution_legs
    : Array.isArray(strat.legs) && strat.legs.length > 0
    ? strat.legs
    : null;

  if (Array.isArray(legs) && legs.length > 0) {
    const items = legs.map((leg: any) => {
      const action = String(leg.action || 'BUY').toUpperCase();
      const rawType = String(leg.instrument_type || leg.type || (isOptions ? 'CE' : 'EQUITY')).toUpperCase();
      const isLegOption = /ce|pe|call|put/i.test(rawType);
      const lots = leg.lots || leg.lot_multiplier || 1;
      if (isLegOption) {
        let strikeLabel = 'ATM';
        if (typeof leg.strike_selection === 'object' && leg.strike_selection !== null) {
          const rawMode = leg.strike_selection.mode;
          const mode = typeof rawMode === 'string' ? rawMode : (typeof rawMode === 'object' && rawMode?.type ? String(rawMode.type) : 'ATM');
          const offset = leg.strike_selection.offset_points ?? leg.strike_selection.offset ?? leg.strike_offset;
          if (offset != null && !isNaN(Number(offset))) {
            const numOffset = Number(offset);
            strikeLabel = numOffset !== 0 ? `${mode} ${numOffset > 0 ? '+' : ''}${numOffset} pts` : mode;
          } else if (leg.strike_selection.strike_price != null && !isNaN(Number(leg.strike_selection.strike_price))) {
            strikeLabel = `${leg.strike_selection.strike_price}`;
          } else {
            strikeLabel = mode;
          }
        } else if (typeof leg.strike_selection === 'string' && leg.strike_selection.trim()) {
          strikeLabel = leg.strike_selection;
        } else if (leg.strike_offset != null && !isNaN(Number(leg.strike_offset))) {
          const numOffset = Number(leg.strike_offset);
          strikeLabel = `${numOffset > 0 ? '+' : ''}${numOffset} pts`;
        } else if (leg.strike_price != null || leg.strike != null) {
          const st = leg.strike_price || leg.strike;
          strikeLabel = typeof st === 'string' ? st : typeof st === 'number' ? `${st}` : 'ATM';
        }
        if (typeof strikeLabel !== 'string' || strikeLabel.includes('[object Object]')) {
          strikeLabel = 'ATM';
        }
        return `${action} ${lots}x ${rawType} (${strikeLabel})`;
      }
      return `${action} ${lots}x ${rawType}`;
    });
    legsText = `\n• **Structure**: ${items.join(' • ')}`;
  }

  // Check if cleanDesc already contains detailed specs to prevent duplicate lists
  const alreadyHasDetailedSpecs = cleanDesc.includes('• Instrument:') || cleanDesc.includes('• Execution Path:') || cleanDesc.includes('• Risk Configuration:') || cleanDesc.includes('• Entry Trigger:');

  const rulesBlock = alreadyHasDetailedSpecs
    ? ''
    : `\n\n• **Risk & Session**: Stop Loss: ${sl} | Target: ${tp} | Mandatory Square-off: ${squareOff}${legsText}`;

  const greeting = options?.isTemplate
    ? `I've loaded the **${name}** template for **${sym}** on **${timeframe}** candles.`
    : `I've synthesized **${name}** for **${sym}** (${timeframe}).`;

  return `${greeting}

${cleanDesc ? `${cleanDesc}` : ''}${rulesBlock}

You can inspect the 7-node pipeline in the **Nodes** tab, analyze the simulated backtest in **Tearsheet**${isOptions ? ', or view the payoff diagram in **Payoff**' : ''}.`;
}

export function renderInlineMarkdown(text: string): React.ReactNode {
  // Parse **bold**, *italic*, `code`, and $$math$$
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\$\$[^$]+\$\$)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i} className="font-bold text-[var(--qp-text)]">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('*') && part.endsWith('*')) {
      return <em key={i} className="italic text-[var(--qp-text-muted)]">{part.slice(1, -1)}</em>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={i} className="px-1 py-0.5 rounded bg-[var(--qp-surface)] border border-[var(--qp-border)] font-mono text-[10px] text-sky-400">{part.slice(1, -1)}</code>;
    }
    if (part.startsWith('$$') && part.endsWith('$$')) {
      return <span key={i} className="font-sans text-emerald-400 bg-emerald-500/10 px-1 py-0.5 rounded text-[10px]">{part.slice(2, -2)}</span>;
    }
    return part;
  });
}

export function FormattedChatContent({ content }: { content: string }) {
  if (!content) return null;

  const lines = content.split('\n');
  return (
    <div className="space-y-1 text-[11px] leading-relaxed text-[var(--qp-text)] select-text">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={idx} className="h-1" />;
        }
        if (trimmed.startsWith('### ')) {
          return (
            <h4 key={idx} className="font-bold text-xs text-sky-400 mt-2 mb-0.5">
              {trimmed.replace('### ', '')}
            </h4>
          );
        }
        if (trimmed.startsWith('#### ')) {
          return (
            <h5 key={idx} className="font-semibold text-[11px] text-[var(--qp-text)] mt-1.5 mb-0.5">
              {trimmed.replace('#### ', '')}
            </h5>
          );
        }
        if (trimmed === '---') {
          return <hr key={idx} className="border-[var(--qp-border)] my-2" />;
        }
        if (trimmed.startsWith('* ') || trimmed.startsWith('- ')) {
          const itemText = trimmed.replace(/^[\*\-]\s+/, '');
          return (
            <div key={idx} className="flex items-start gap-1.5 pl-1">
              <span className="text-sky-500 font-bold shrink-0">•</span>
              <span>{renderInlineMarkdown(itemText)}</span>
            </div>
          );
        }
        if (/^\d+\.\s/.test(trimmed)) {
          const match = trimmed.match(/^(\d+\.)\s+(.*)/);
          if (match) {
            return (
              <div key={idx} className="flex items-start gap-1.5 pl-1">
                <span className="text-[var(--qp-text-muted)] font-sans shrink-0">{match[1]}</span>
                <span>{renderInlineMarkdown(match[2])}</span>
              </div>
            );
          }
        }
        return (
          <p key={idx} className="leading-relaxed">
            {renderInlineMarkdown(line)}
          </p>
        );
      })}
    </div>
  );
}
