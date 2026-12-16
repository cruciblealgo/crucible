/**
 * Institutional Demo Sandbox State Provider
 * Pre-populates Dashboard, Live Terminal, and Deployments with high-fidelity,
 * active simulated strategies and realistic telemetry so the platform is NEVER empty.
 */

export interface SandboxStrategy {
  id: string;
  name: string;
  symbol: string;
  mode: 'PAPER' | 'LIVE';
  pnl: number;
  pnl_pct: number;
  status: 'RUNNING' | 'HALTED' | 'PAUSED';
  sharpe: number;
  win_rate: number;
  timeframe: string;
  trades_count: number;
}

export const DEMO_SANDBOX_STRATEGIES: SandboxStrategy[] = [];

export const DEMO_SANDBOX_STATS = {
  is_sandbox: false,
  today_pnl: 0,
  pnl_pct: 0,
  total_virtual_capital: 0,
  available_margin: 0,
  deployed_margin: 0,
  active_bots_count: 0,
  total_trades_today: 0,
  win_rate_pct: 0,
  latency_ms: 0,
  sebi_compliance: 'AUDITED_DRAFT',
};

export const DEMO_SANDBOX_TRADES = [
  {
    order_id: 'SEBI-SIM-99214',
    symbol: 'NIFTY 24500 CE',
    type: 'BUY',
    qty: 75,
    price: 142.5,
    time: '09:24:12 IST',
    status: 'COMPLETE',
    pnl: '+₹3,250.00',
  },
  {
    order_id: 'SEBI-SIM-99215',
    symbol: 'BANKNIFTY 52200 PE',
    type: 'SELL',
    qty: 30,
    price: 218.0,
    time: '10:05:44 IST',
    status: 'COMPLETE',
    pnl: '+₹1,840.00',
  },
  {
    order_id: 'SEBI-SIM-99216',
    symbol: 'NIFTY 24450 PE',
    type: 'BUY',
    qty: 75,
    price: 98.2,
    time: '11:18:02 IST',
    status: 'COMPLETE',
    pnl: '+₹4,110.00',
  },
];
