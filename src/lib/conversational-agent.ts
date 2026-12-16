/**
 * Crucible Conversational Quant Agent
 *
 * Provides natural, intelligent, and context-aware conversational messaging for Crucible AI,
 * matching the conversational fluidity of frontier assistants like Claude and Gemini while
 * strictly preserving the underlying quantitative AST and Furnace-1 execution pipeline.
 */

export interface ConversationalResponseParams {
  strategy: any;
  userPrompt: string;
  isRefinement?: boolean;
  isConversion?: boolean;
  priorStrategyName?: string;
  author?: string;
  missingFields?: string[];
}

/**
 * Clean and format indicator/entry rules into human-readable sentences.
 */
function formatEntryDescription(strat: any): string {
  if (strat.entryRules?.description) {
    return strat.entryRules.description;
  }
  if (strat.meta?.description && strat.meta.description.length > 10) {
    return strat.meta.description;
  }
  if (Array.isArray(strat.entry_condition?.rules) && strat.entry_condition.rules.length > 0) {
    return strat.entry_condition.rules.join(', ');
  }
  if (Array.isArray(strat.entry_conditions) && strat.entry_conditions.length > 0) {
    const conds = strat.entry_conditions[0]?.conditions;
    if (Array.isArray(conds) && conds.length > 0) {
      const parts = conds.map((c: any) => {
        const ind = c.indicator || 'PRICE';
        const op = String(c.operator || 'CROSSES_ABOVE').replace(/_/g, ' ').toLowerCase();
        const compare = typeof c.compare_to === 'object' ? (c.compare_to?.indicator || 'LEVEL') : (c.compare_to || 'SIGNAL');
        return `${ind} ${op} ${compare}`;
      });
      return parts.join(' with ');
    }
  }
  return 'Systematic indicator crossover with trend filter confirmation';
}

/**
 * Builds an articulate, professional quant response for Crucible AI
 */
export function buildConversationalStrategyResponse(params: ConversationalResponseParams): string {
  const {
    strategy,
    userPrompt,
    isRefinement,
    isConversion,
    priorStrategyName,
    author,
    missingFields = [],
  } = params;

  if (!strategy) return '';

  const name =
    strategy.meta?.name ||
    strategy.strategyName ||
    strategy.strategy_name ||
    strategy.name ||
    'Quantitative Strategy';

  const cleanPrompt = (userPrompt || '').trim();

  // Systematic Portfolio Rebalancer Response
  if (
    strategy.config_type === 'PORTFOLIO_REBALANCE' ||
    Array.isArray(strategy.portfolio_assets) ||
    strategy.asset_class === 'etfs' ||
    strategy.market_segment === 'etfs'
  ) {
    const assets = strategy.portfolio_assets || [];
    const breakdown = assets.map((a: any) => `${a.weightPct}% ${a.sym}`).join(', ');
    const cadence = strategy.rebalance_cadence || 'Monthly';
    const drift = strategy.drift_tolerance_pct || 5;

    const greeting = isRefinement
      ? `Got it! I've updated your **${name}** allocation: *"${cleanPrompt}"*.`
      : `I've synthesized the **${name}** for systematic wealth compounding.`;

    const bullets: string[] = [
      `• **Asset Allocation**: ${assets.length} Holdings (${breakdown || 'Multi-Asset Universe'})`,
      `• **Rebalance Rules**: ${cadence} Cadence | ±${drift}% Drift Corridor Trigger`,
      `• **Capital Shield**: 200-DMA Trend Filter (Automated Risk-Off to Cash/Gold)`,
      `• **Execution**: 1-Click Non-Custodial Delivery Basket (CNC via Zerodha Kite & Dhan)`,
    ];

    if (strategy.macro_trigger) {
      bullets.push(`• **Macro Trigger**: ${strategy.macro_trigger.details || 'Conditional sector shift based on macro indicators'}`);
    }

    return `${greeting}

${bullets.join('\n')}

I've loaded your asset allocation into the **Portfolio Canvas**. You can fine-tune asset weights with interactive sliders or evaluate historical compounding in **Tearsheet**.`;
  }

  const sym =
    strategy.primary_symbol ||
    strategy.symbol ||
    strategy.asset ||
    strategy.market?.symbols?.[0] ||
    strategy.market?.symbol ||
    'NIFTY50';

  const tf =
    strategy.timeframeDisplay ||
    (typeof strategy.timeframe === 'string' ? strategy.timeframe : strategy.timeframe?.candle_interval) ||
    '15m';

  const isOptions =
    strategy.asset_class === 'INDEX_OPTIONS' ||
    strategy.instrument_type === 'INDEX_OPTIONS' ||
    (Array.isArray(strategy.execution_legs) &&
      strategy.execution_legs.some((l: any) => /ce|pe|call|put/i.test(l.instrument_type || '')));

  // Format Stop Loss
  const sl = strategy.risk_management?.stop_loss_pct != null
    ? `${strategy.risk_management.stop_loss_pct}%`
    : strategy.risk_management?.stop_loss_points != null
    ? `${strategy.risk_management.stop_loss_points} pts`
    : strategy.exit_condition?.stop_loss_pct != null
    ? `${strategy.exit_condition.stop_loss_pct}%`
    : strategy.exit_condition?.stop_loss_points != null
    ? `${strategy.exit_condition.stop_loss_points} pts`
    : isOptions
    ? '25% (per leg)'
    : 'None (Signal Reversal / Session Close)';

  // Format Target
  const tp = strategy.risk_management?.take_profit_pct != null
    ? `${strategy.risk_management.take_profit_pct}%`
    : strategy.risk_management?.take_profit_points != null
    ? `${strategy.risk_management.take_profit_points} pts`
    : strategy.exit_condition?.take_profit_pct != null
    ? `${strategy.exit_condition.take_profit_pct}%`
    : strategy.exit_condition?.take_profit_points != null
    ? `${strategy.exit_condition.take_profit_points} pts`
    : isOptions
    ? '50% (premium decay / trailing)'
    : 'None (Trailing / Signal Exit)';

  const squareOff =
    strategy.execution_rules?.mandatory_square_off ||
    strategy.execution_rules?.square_off ||
    strategy.timeframe?.mandatory_square_off ||
    (sym.includes('SPY') || sym.includes('QQQ') ? '15:55 EST' : '15:15 IST');

  // Format Execution Structure
  let structureDesc = isOptions ? 'ATM Option Buying (Calls & Puts)' : 'Direct Spot / Futures Execution';
  const legs = strategy.execution_legs || strategy.legs;
  if (Array.isArray(legs) && legs.length > 0) {
    structureDesc = legs
      .map((l: any) => {
        const act = String(l.action || 'BUY').toUpperCase();
        const inst = String(l.instrument_type || (isOptions ? 'CE' : 'EQUITY')).toUpperCase();
        const mode = typeof l.strike_selection === 'object' && l.strike_selection !== null
          ? (l.strike_selection.mode || 'ATM')
          : (l.strike_selection || 'ATM');
        const lots = l.lots || l.lot_multiplier || 1;
        return `${act} ${lots}x ${inst} (${mode})`;
      })
      .join(' • ');
  }

  const entryDesc = formatEntryDescription(strategy);

  // Conversational Opening
  let greeting = '';

  if (isConversion) {
    const baseName = priorStrategyName || name;
    greeting = `Understood! I've converted your **${baseName}** to an **ATM Option Buying** setup on **${sym}** (${tf}).`;
  } else if (isRefinement) {
    greeting = `Got it! I've updated your **${name}** based on your instruction: *"${cleanPrompt}"*.`;
  } else if (author) {
    greeting = `I've synthesized the **${name}** by **${author}** for **${sym}** on **${tf}** candles.`;
  } else {
    greeting = `I've synthesized the **${name}** for **${sym}** on **${tf}** candles.`;
  }

  const bullets: string[] = [];
  if (entryDesc && entryDesc.length > 5) {
    bullets.push(`• **Entry Trigger**: ${entryDesc}`);
  }
  bullets.push(`• **Structure & Execution**: ${structureDesc}`);
  bullets.push(`• **Risk Controls**: Stop Loss: ${sl} | Target: ${tp} | Mandatory Square-off: ${squareOff}`);

  let missingPrompt = '';
  if (missingFields.includes('risk_management.stop_loss')) {
    missingPrompt = `\n\n---\n⚠️ **Stop Loss Needed**: To protect your capital against volatility spikes, what stop loss would you like to apply? (e.g., 25% per leg or 30 points).`;
  }

  return `${greeting}

${bullets.join('\n')}

I've loaded the 7-node pipeline into the canvas. You can inspect each block in the **Nodes** tab, analyze the simulated backtest in **Tearsheet**${isOptions ? ', or view the expiration profile in **Payoff**' : ''}.${missingPrompt}`;
}

