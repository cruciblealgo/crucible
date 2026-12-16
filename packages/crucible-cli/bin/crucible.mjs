#!/usr/bin/env node
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  callCliRest,
  callMcpRpc,
  callTool,
  CONFIG_PATH,
  DEFAULT_ENDPOINT,
  loadConfig,
  promptLine,
  promptMasked,
  resolveAppBaseUrl,
  resolveConnection,
  saveConfig,
} from '../lib/client.mjs';

const HELP = `
Crucible CLI — Headless-First Quant Studio, Backtesting, Portfolio Desk & Safe Execution

Auth & Account:
  crucible login [<api-key>] [--browser] [--endpoint <url>] [--json]
  crucible logout [--json]
  crucible whoami [--json]
  crucible status [--json]

Market & Backtesting:
  crucible snapshot [symbol] [--market US|INDIA|BOTH] [--json]
  crucible backtest <symbol> [--strategy EMA_CROSSOVER|SMA_CROSSOVER|RSI_MEAN_REVERSION|MOMENTUM_BREAKOUT]
                             [--period 3mo|1y|3y|5y] [--market US|INDIA] [--capital 10000] [--sl 3] [--tp 7] [--json]
  crucible compare <symbol> [--strategies EMA_CROSSOVER,RSI_MEAN_REVERSION,MOMENTUM_BREAKOUT] [--period 1y] [--market US|INDIA] [--json]
  crucible screener [query] [--market US|INDIA|ALL] [--limit 15] [--json]

Strategy Studio & Export:
  crucible synthesize <prompt> [--market US|INDIA] [--json]
  crucible strategies <list|get|save|delete> [--id <id>] [--name <name>] [--prompt <prompt>] [--market US|INDIA] [--json]
  crucible audit <symbol> [--strategy EMA_CROSSOVER] [--period 2y] [--trials 12] [--market US|INDIA] [--json]  (Pro+)
  crucible export [--id <id> | --prompt <prompt>] [--format python|pine] [--symbol SPY] [--out <file>] [--json] (Pro+)

Portfolio Desk, HRP & TCA:
  crucible portfolio <summary|list|get|save> [--id <id>] [--name <name>] [--market US|INDIA] [--capital 10000] [--weights <json>] [--json]
  crucible rebalance <weights.json | JSON> [--market US|INDIA] [--json]
  crucible tlh preview [--market US|INDIA] [--min-loss 100] [--hold-cash] [--dry-run] [--json]
  crucible hrp <sym1,sym2,...> [--market US|INDIA] [--period 1y] [--json]   (Institutional)
  crucible tca [--limit 25] [--json]                                         (Institutional)

Brokers, Paper Trading, Bots & Safety:
  crucible broker <list|holdings|probe|connect> [ZERODHA|DHAN|ALPACA|TRADIER|PUBLIC] [--paper] [--json]
  crucible paper <buy|sell|status> <symbolOrOrderId> [--qty 1] [--broker ALPACA|TRADIER|PUBLIC] [--client-order-id <id>] [--json]
  crucible bots <list|pause|resume> [--id <deploymentId>] [--json]            (Pro+)
  crucible kill-switch [--broker <name>] [--reason <text>] [--json]          (Institutional)
  crucible mcp                                                               (stdio MCP bridge)
`;

function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i++;
      }
    } else {
      positionals.push(token);
    }
  }
  return { positionals, flags };
}

function formatNum(val, suffix = '') {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '-';
  return `${Number(val).toFixed(2)}${suffix}`;
}

function printOut(data, flags, prettyFn) {
  if (flags.json) {
    console.log(JSON.stringify(data, null, 2));
    return;
  }
  prettyFn(data);
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  if (!command || command === '-h' || command === '--help' || command === 'help') {
    console.log(HELP.trim());
    return;
  }

  const { positionals, flags } = parseArgs(rest);

  if (command === 'mcp') {
    const mcpBin = path.join(path.dirname(fileURLToPath(import.meta.url)), 'crucible-mcp.mjs');
    const child = spawn(process.execPath, [mcpBin], { stdio: 'inherit' });
    child.on('exit', (code) => process.exit(code ?? 0));
    return;
  }

  if (command === 'login') {
    const existing = loadConfig();
    const endpoint = typeof flags.endpoint === 'string' ? flags.endpoint : existing.endpoint || DEFAULT_ENDPOINT;
    let key = positionals[0];
    if (!key) {
      const mcpUrl = `${resolveAppBaseUrl(endpoint)}/mcp`;
      console.log(`Create or copy your scoped API key (cr_live_*) at: ${mcpUrl}`);
      key = await promptMasked('Paste Crucible API Key: ');
    }
    if (!key) {
      console.error('Login aborted: no API key provided.');
      process.exit(1);
    }
    const account = await callTool('get_account_status', {}, { endpoint, apiKey: key.trim() });
    saveConfig({ ...existing, apiKey: key.trim(), endpoint });
    printOut({ savedTo: CONFIG_PATH, ...account }, flags, (d) => {
      console.log(`Authenticated as ${d.email || d.userId} (${d.tierName} tier).`);
      console.log(`Credentials saved with 0600 permissions to ${CONFIG_PATH}`);
    });
    return;
  }

  if (command === 'logout') {
    const existing = loadConfig();
    delete existing.apiKey;
    saveConfig(existing);
    printOut({ loggedOut: true, configPath: CONFIG_PATH }, flags, () => {
      console.log('Removed saved Crucible API key.');
    });
    return;
  }

  if (command === 'whoami') {
    const data = await callTool('get_account_status', {});
    printOut(data, flags, (d) => {
      console.log(`User:      ${d.email || d.userId}`);
      console.log(`Tier:      ${d.tierName} (${d.tier})`);
      console.log(`Quotas:    ${d.quotas?.dailyPrompts} prompts/day | ${d.quotas?.maxBrokers} brokers | ${d.quotas?.maxLivePortfolios} live portfolios`);
      console.log(`Usage:     ${d.usage?.savedStrategies} strategies | ${d.usage?.activeDeployments} active bots | ${d.usage?.connectedBrokers} brokers`);
      const brokers = (d.connectedBrokers || []).map((b) => `${b.broker}${b.isPaper ? '(PAPER)' : ''}`).join(', ') || 'None';
      console.log(`Brokers:   ${brokers}`);
    });
    return;
  }

  if (command === 'status') {
    const conn = resolveConnection();
    const init = await callMcpRpc('initialize', { protocolVersion: '2025-03-26' });
    const tools = await callMcpRpc('tools/list', {});
    const payload = {
      endpoint: conn.endpoint,
      authenticated: Boolean(conn.apiKey),
      server: init?.serverInfo,
      tools: tools?.tools?.map((t) => t.name) ?? [],
    };
    printOut(payload, flags, () => console.log(JSON.stringify(payload, null, 2)));
    return;
  }

  if (command === 'snapshot') {
    const symbol = positionals[0];
    const market = typeof flags.market === 'string' ? flags.market.toUpperCase() : 'BOTH';
    const data = await callTool('get_market_snapshot', { market, ...(symbol ? { symbol } : {}) });
    printOut(data, flags, (d) => {
      if (d.quote) {
        console.log(`${d.symbol} (${d.market}) - Price: ${d.quote.price} | Source: ${d.quote.source || 'Crucible'}`);
      } else {
        console.log(JSON.stringify(d, null, 2));
      }
    });
    return;
  }

  if (command === 'backtest') {
    const symbol = positionals[0];
    if (!symbol) {
      console.error('Usage: crucible backtest <symbol> [--strategy EMA_CROSSOVER] [--period 1y] [--market US|INDIA]');
      process.exit(1);
    }
    const strategyType = typeof flags.strategy === 'string' ? flags.strategy.toUpperCase() : 'EMA_CROSSOVER';
    const period = typeof flags.period === 'string' ? flags.period : '1y';
    const params = {};
    if (flags.capital) params.capital = Number(flags.capital);
    if (flags.sl) params.stopLossPct = Number(flags.sl);
    if (flags.tp) params.takeProfitPct = Number(flags.tp);

    const data = await callTool('run_backtest', {
      symbol,
      strategyType,
      period,
      ...(typeof flags.market === 'string' ? { market: flags.market.toUpperCase() } : {}),
      params,
    });
    printOut(data, flags, (d) => {
      const m = d.metrics || {};
      console.log(`\n=== ${d.strategyName} (${d.symbol} | ${d.market} | ${d.period}) ===`);
      console.log(`CAGR:         ${formatNum(m.cagrPct ?? m.cagr, '%')}`);
      console.log(`Total Return: ${formatNum(m.totalReturnPct ?? m.total_return_pct, '%')}`);
      console.log(`Sharpe Ratio: ${formatNum(m.sharpeRatio ?? m.sharpe_ratio)}`);
      console.log(`Max Drawdown: ${formatNum(m.maxDrawdownPct ?? m.max_drawdown_pct, '%')}`);
      console.log(`Win Rate:     ${formatNum(m.winRatePct ?? m.win_rate, '%')}`);
      console.log(`Trades:       ${d.totalTradesReturned ?? m.totalTrades ?? '-'}\n`);
    });
    return;
  }

  if (command === 'compare') {
    const symbol = positionals[0];
    if (!symbol) {
      console.error('Usage: crucible compare <symbol> [--strategies EMA_CROSSOVER,RSI_MEAN_REVERSION] [--period 1y] [--json]');
      process.exit(1);
    }
    const strategies = typeof flags.strategies === 'string'
      ? flags.strategies.split(',').map((s) => s.trim().toUpperCase())
      : ['EMA_CROSSOVER', 'RSI_MEAN_REVERSION', 'MOMENTUM_BREAKOUT'];
    const data = await callTool('compare_strategies', {
      symbol,
      strategies,
      period: typeof flags.period === 'string' ? flags.period : '1y',
      ...(typeof flags.market === 'string' ? { market: flags.market.toUpperCase() } : {}),
    });
    printOut(data, flags, (d) => {
      console.log(`\n=== Strategy Comparison: ${d.symbol} (${d.period}) | Best: ${d.bestBySharpe} ===`);
      console.table(d.comparisons);
    });
    return;
  }

  if (command === 'screener') {
    const query = positionals.join(' ') || 'high momentum quality stocks';
    const data = await callTool('screen_market', {
      query,
      market: typeof flags.market === 'string' ? flags.market.toUpperCase() : 'ALL',
      limit: flags.limit ? Number(flags.limit) : 15,
    });
    printOut(data, flags, (d) => {
      console.log(`\n=== Market Screener (${d.market}): ${d.totalMatches} matches ===`);
      console.table((d.results || []).map((r) => ({ symbol: r.symbol, price: r.price, changePct: r.changePct, sector: r.sector })));
    });
    return;
  }

  if (command === 'synthesize') {
    const prompt = positionals.join(' ');
    if (!prompt) {
      console.error('Usage: crucible synthesize "<plain-English rules>" [--market US|INDIA] [--json]');
      process.exit(1);
    }
    const data = await callTool('synthesize_strategy', {
      prompt,
      market: typeof flags.market === 'string' ? flags.market.toUpperCase() : 'US',
    });
    printOut(data, flags, (d) => console.log(JSON.stringify(d.spec, null, 2)));
    return;
  }

  if (command === 'strategies') {
    const action = (positionals[0] || 'list').toLowerCase();
    const data = await callTool('manage_strategies', {
      action,
      ...(flags.id ? { strategyId: String(flags.id) } : {}),
      ...(flags.name ? { name: String(flags.name) } : {}),
      ...(flags.prompt ? { prompt: String(flags.prompt) } : {}),
      ...(flags.market ? { market: String(flags.market).toUpperCase() } : {}),
    });
    printOut(data, flags, (d) => {
      if (d.strategies) console.table(d.strategies.map((s) => ({ id: s.id, name: s.name, market: s.market, status: s.status })));
      else console.log(JSON.stringify(d, null, 2));
    });
    return;
  }

  if (command === 'audit') {
    const symbol = positionals[0];
    if (!symbol) {
      console.error('Usage: crucible audit <symbol> [--strategy EMA_CROSSOVER] [--period 2y] [--trials 12] [--json]');
      process.exit(1);
    }
    const data = await callTool('run_overfit_audit', {
      symbol,
      strategyType: typeof flags.strategy === 'string' ? flags.strategy.toUpperCase() : 'EMA_CROSSOVER',
      period: typeof flags.period === 'string' ? flags.period : '2y',
      trials: flags.trials ? Number(flags.trials) : 12,
      ...(flags.market ? { market: String(flags.market).toUpperCase() } : {}),
    });
    printOut(data, flags, (d) => {
      console.log(`\n=== Overfit & DSR Audit (${d.symbol} | Grade: ${d.survivalGrade}) ===`);
      console.log(`In-Sample Sharpe:   ${formatNum(d.inSampleSharpe)}`);
      console.log(`Deflated Sharpe:    ${formatNum(d.deflatedSharpeRatio)}`);
      console.log(`Haircut Sharpe:     ${formatNum(d.haircutSharpe)}`);
      console.log(`Overfit Prob (PBO): ${formatNum(d.probabilityOfOverfittingPct, '%')}`);
      console.log(`Walk-Forward Eff:   ${formatNum(d.walkForwardEfficiencyPct, '%')}`);
      console.log(`Verdict:            ${d.verdict}\n`);
    });
    return;
  }

  if (command === 'export') {
    const format = typeof flags.format === 'string' ? flags.format.toLowerCase() : 'python';
    const data = await callTool('export_strategy_code', {
      format,
      ...(flags.id ? { strategyId: String(flags.id) } : {}),
      ...(flags.prompt ? { prompt: String(flags.prompt) } : {}),
      ...(flags.symbol ? { symbol: String(flags.symbol) } : {}),
      ...(flags.market ? { market: String(flags.market).toUpperCase() } : {}),
    });
    if (typeof flags.out === 'string') {
      fs.writeFileSync(flags.out, data.code || '', 'utf8');
      console.log(`Exported ${format} code to ${flags.out}`);
      return;
    }
    printOut(data, flags, (d) => console.log(d.code));
    return;
  }

  if (command === 'portfolio') {
    const sub = (positionals[0] || 'summary').toLowerCase();
    if (sub === 'summary' || sub === 'US' || sub === 'INDIA' || sub === 'BOTH') {
      const market = typeof flags.market === 'string' ? flags.market.toUpperCase() : 'BOTH';
      const data = await callTool('get_portfolio_summary', { market });
      printOut(data, flags, (d) => console.log(JSON.stringify(d, null, 2)));
      return;
    }
    let weights;
    if (typeof flags.weights === 'string') {
      weights = fs.existsSync(flags.weights)
        ? JSON.parse(fs.readFileSync(flags.weights, 'utf8'))
        : JSON.parse(flags.weights);
    }
    const data = await callTool('manage_portfolio', {
      action: sub,
      ...(flags.id ? { portfolioId: String(flags.id) } : {}),
      ...(flags.name ? { name: String(flags.name) } : {}),
      ...(flags.market ? { market: String(flags.market).toUpperCase() } : {}),
      ...(flags.capital ? { capital: Number(flags.capital) } : {}),
      ...(weights ? { weights } : {}),
    });
    printOut(data, flags, (d) => console.log(JSON.stringify(d, null, 2)));
    return;
  }

  if (command === 'rebalance') {
    const rawTarget = positionals[0];
    if (!rawTarget) {
      console.error('Usage: crucible rebalance <weights.json | JSON> [--market US|INDIA] [--json]');
      process.exit(1);
    }
    const weights = fs.existsSync(rawTarget)
      ? JSON.parse(fs.readFileSync(rawTarget, 'utf8'))
      : JSON.parse(rawTarget);
    const market = typeof flags.market === 'string' ? flags.market.toUpperCase() : 'US';
    const data = await callTool('preview_rebalance', { market, targetWeights: weights });
    printOut(data, flags, (d) => {
      console.log(`\n=== Staged Rebalance Preview (${d.market} • ${d.currency}) ===`);
      console.log(`Estimated Fees: ${d.estimatedFees} ${d.currency}`);
      console.log(`Approval URL:   ${d.approvalUrl}`);
      console.log(`\n${d.safetyNotice}\n`);
    });
    return;
  }

  if (command === 'tlh') {
    const sub = (positionals[0] || 'preview').toLowerCase();
    if (sub !== 'preview') {
      console.error('Usage: crucible tlh preview [--market US|INDIA] [--min-loss <amount>] [--hold-cash] [--dry-run] [--json]');
      process.exit(1);
    }
    const market = typeof flags.market === 'string' ? flags.market.toUpperCase() : 'US';
    const data = await callTool('preview_tax_loss_harvest', {
      market,
      ...(flags['min-loss'] ? { minLossThreshold: Number(flags['min-loss']) } : {}),
      holdCashMode: Boolean(flags['hold-cash']),
      dryRun: Boolean(flags['dry-run']),
    });
    printOut(data, flags, (d) => {
      console.log(`\n=== Tax-Loss Harvesting Preview (${d.market} | ${d.lotPrecision}) ===`);
      console.log(`Harvestable Loss: ${d.totalHarvestableLoss} ${d.currency}`);
      console.log(`Est. Tax Savings: ${d.totalEstimatedTaxSavings} ${d.currency}`);
      console.log(`Est. Round-Trip:  ${d.totalEstimatedRoundTripCost} ${d.currency}`);
      console.log(`Net Tax Alpha:    ${d.netTaxAlpha} ${d.currency}`);
      if (d.eligibleCandidates?.length) {
        console.table(
          d.eligibleCandidates.map((c) => ({
            symbol: c.symbol,
            term: c.taxTerm,
            loss: c.unrealizedLoss,
            taxSaved: c.estimatedTaxSavings,
            proxy: c.proxy?.proxySymbol || 'CASH',
          }))
        );
      }
      if (d.approvalUrl) console.log(`Approval URL:     ${d.approvalUrl}`);
      if (d.warnings?.length) d.warnings.forEach((w) => console.log(`Notice: ${w}`));
      console.log(`\n${d.taxDisclosure}\n`);
    });
    return;
  }

  if (command === 'hrp') {
    const rawSyms = positionals[0];
    if (!rawSyms) {
      console.error('Usage: crucible hrp <SYM1,SYM2,...> [--market US|INDIA] [--period 1y] [--json]');
      process.exit(1);
    }
    const symbols = rawSyms.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
    const data = await callTool('run_hrp_allocation', {
      symbols,
      market: typeof flags.market === 'string' ? flags.market.toUpperCase() : 'US',
      period: typeof flags.period === 'string' ? flags.period : '1y',
    });
    printOut(data, flags, (d) => {
      console.log(`\n=== HRP Allocation (${d.market} | Est. Vol: ${d.estimatedPortfolioVolPct}%) ===`);
      console.table(d.allocations);
    });
    return;
  }

  if (command === 'tca') {
    const data = await callTool('analyze_tca_slippage', {
      limit: flags.limit ? Number(flags.limit) : 25,
    });
    printOut(data, flags, (d) => {
      console.log(`\n=== TCA Slippage Analysis (${d.ordersAnalyzed} orders | Fill Rate: ${d.fillRatePct}%) ===`);
      console.log(`Total Executed Notional: $${d.totalExecutedNotionalUsd}`);
      if (d.recentExecutions?.length) console.table(d.recentExecutions);
    });
    return;
  }

  if (command === 'broker') {
    const action = (positionals[0] || 'list').toLowerCase();
    const broker = positionals[1]?.toUpperCase();
    if (action === 'connect') {
      if (!broker || !['ZERODHA', 'DHAN', 'ALPACA', 'TRADIER', 'PUBLIC'].includes(broker)) {
        console.error('Usage: crucible broker connect <ZERODHA|DHAN|ALPACA|TRADIER|PUBLIC> [--paper]');
        process.exit(1);
      }
      const payload = { broker, is_paper: Boolean(flags.paper) };
      if (broker === 'ALPACA') {
        payload.api_key = await promptLine('Alpaca API Key ID: ');
        payload.api_secret = await promptMasked('Alpaca API Secret Key: ');
      } else if (broker === 'TRADIER') {
        payload.access_token = await promptMasked(`Tradier ${flags.paper ? 'Sandbox' : 'Live'} Access Token: `);
      } else if (broker === 'PUBLIC') {
        payload.api_secret = await promptMasked('Public.com API Secret Key: ');
      } else if (broker === 'DHAN') {
        payload.account_id = await promptLine('Dhan Client ID: ');
        payload.access_token = await promptMasked('Dhan Access Token: ');
      } else if (broker === 'ZERODHA') {
        payload.api_key = await promptLine('Kite API Key: ');
        payload.api_secret = await promptMasked('Kite API Secret: ');
      }
      const res = await callCliRest('/api/cli/broker-connect', payload);
      printOut(res, flags, (d) => console.log(`Connected ${d.broker} (account: ${d.accountId}).`));
      return;
    }

    const data = await callTool('manage_brokers', { action, ...(broker ? { broker } : {}) });
    printOut(data, flags, (d) => {
      if (d.connectedBrokers) console.table(d.connectedBrokers);
      else console.log(JSON.stringify(d, null, 2));
    });
    return;
  }

  if (command === 'paper') {
    const actionRaw = (positionals[0] || '').toLowerCase();
    const broker = typeof flags.broker === 'string' ? flags.broker.toUpperCase() : 'ALPACA';
    if (actionRaw === 'status') {
      const clientOrderId = positionals[1] || String(flags['client-order-id'] || '');
      const data = await callTool('run_paper_order', { action: 'status', broker, clientOrderId });
      printOut(data, flags, (d) => console.log(JSON.stringify(d, null, 2)));
      return;
    }
    if (actionRaw === 'buy' || actionRaw === 'sell') {
      const symbol = positionals[1];
      const qty = flags.qty ? Number(flags.qty) : 1;
      const clientOrderId = String(flags['client-order-id'] || `cli_${Date.now()}_${symbol}`);
      const data = await callTool('run_paper_order', {
        action: 'submit',
        broker,
        symbol,
        side: actionRaw,
        qty,
        clientOrderId,
      });
      printOut(data, flags, (d) => console.log(JSON.stringify(d, null, 2)));
      return;
    }
    console.error('Usage: crucible paper <buy|sell|status> <symbol|clientOrderId> [--qty 1] [--broker ALPACA|TRADIER|PUBLIC]');
    process.exit(1);
  }

  if (command === 'bots') {
    const action = (positionals[0] || 'list').toLowerCase();
    const data = await callTool('manage_deployments', {
      action,
      ...(flags.id ? { deploymentId: String(flags.id) } : {}),
    });
    printOut(data, flags, (d) => {
      if (d.deployments) console.table(d.deployments);
      else console.log(JSON.stringify(d, null, 2));
    });
    return;
  }

  if (command === 'kill-switch') {
    const data = await callTool('trigger_kill_switch', {
      reason: typeof flags.reason === 'string' ? flags.reason : 'Emergency halt via Crucible CLI',
      ...(flags.broker ? { brokerName: String(flags.broker).toUpperCase() } : {}),
    });
    printOut(data, flags, (d) => console.log(JSON.stringify(d, null, 2)));
    return;
  }

  console.error(`Unknown command: "${command}"\n`);
  console.log(HELP.trim());
  process.exit(1);
}

main().catch((err) => {
  const payload = err?.payload;
  if (payload && typeof payload === 'object' && payload.code === 'TIER_UPGRADE_REQUIRED') {
    console.error(`Entitlement error: ${payload.error}`);
    console.error(`Upgrade at: ${payload.upgradeUrl}`);
    process.exit(2);
  }
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
