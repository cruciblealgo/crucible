import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user?.id) return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
  return NextResponse.json({
    success: true,
    contract_version: '1.2.0',
    engines: [{
      engine: 'CRUCIBLE_SCALAR_V1',
      status: 'RESEARCH_BACKTEST_AND_LIMITED_PAPER',
      markets: ['NSE', 'BSE'],
      asset_classes: ['EQUITY'],
      execution: {
        symbols_per_strategy: 1,
        legs_per_strategy: 1,
        directions: ['LONG'],
        order_types: ['MARKET'],
        risk_modes: ['PERCENTAGE', 'POINTS', 'RUPEES', 'ATR_MULTIPLE'],
      },
      modes: { BACKTEST: true, PAPER: true, LIVE: Boolean(process.env.BACKTEST_RUNNER_URL && process.env.BACKTEST_RUNNER_SECRET) },
      limitations: [
        'Only the explicit preflight-certified indicator and risk subset is supported.',
        'Supervisor drawdown/cooldown/open-position limits are not certified enforcement controls.',
        'No options, futures, pairs, scanners, portfolio, or US execution is certified.',
      ],
    }, {
      engine: 'US_LEAN_RESEARCH',
      status: 'PRIVATE_WORKER_CANDIDATE',
      modes: { BACKTEST: Boolean(process.env.US_LEAN_RUNNER_URL && process.env.US_LEAN_RUNNER_SECRET), PAPER: false, LIVE: false },
      limitations: ['SPY daily long-only whole-share candidate only. Requires a verified historical snapshot, private worker, and for paper a verified user Alpaca PAPER account and paper-order evidence store. No production US execution is enabled by default.'],
    }, {
      engine: 'US_ALPACA_PAPER',
      status: 'USER_BROKER_PAPER_AND_LIVE',
      modes: { BACKTEST: false, PAPER: Boolean(process.env.US_LEAN_RUNNER_URL && process.env.US_LEAN_RUNNER_SECRET), LIVE: Boolean(process.env.BACKTEST_RUNNER_URL && process.env.BACKTEST_RUNNER_SECRET) },
      limitations: ['Explicit SPY buy intents only; no autonomous scheduler or unbound sells. Requires verified Alpaca PAPER account and applied paper-order identity store. Acceptance is not a fill.'],
    }, {
      engine: 'US_LEAN_PORTFOLIO',
      status: 'IMPLEMENTED_OPERATIONAL_VERIFICATION_REQUIRED',
      modes: { BACKTEST: false, PAPER: false, LIVE: false },
      configuration: { private_portfolio_adapter_declared: Boolean(process.env.US_LEAN_PORTFOLIO_ADAPTERS?.split(',').includes('portfolio-1.0.0')), rebalance_store_declared: false },
      limitations: ['Fixed 2–5 reviewed US stocks/ETFs, long-only whole shares, monthly/quarterly. Requires exact owned revision, full immutable SIP/corporate-action bundle, pinned LEAN replay evidence, and reviewed rebalance store before enablement. Preview/approval do not dispatch orders.'],
    }],
  });
}
