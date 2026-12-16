export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

const STRATEGY_METADATA: Record<string, { name: string; symbols: string[]; priceRange: [number, number]; decimalPlaces: number }> = {
  'neon-pulse': {
    name: 'Neon Pulse Momentum',
    symbols: ['BTC/USDT', 'ETH/USDT', 'SOL/USDT'],
    priceRange: [140, 68000],
    decimalPlaces: 2
  },
  'vortex-grid': {
    name: 'Vortex Grid Maker',
    symbols: ['EUR/USD', 'GBP/USD', 'USD/JPY'],
    priceRange: [1.08, 155.0],
    decimalPlaces: 4
  },
  'overlord-arb': {
    name: 'Overlord Arbitrage',
    symbols: ['BTC/USD-BINANCE', 'BTC/USD-COINBASE', 'ETH/USD-BYBIT'],
    priceRange: [3400, 68100],
    decimalPlaces: 2
  },
  'black-nebula': {
    name: 'Black Nebula Trend',
    symbols: ['AAPL', 'TSLA', 'NVDA', 'MSFT'],
    priceRange: [150, 950],
    decimalPlaces: 2
  }
};

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const limit = parseInt(searchParams.get('limit') || '50', 10);
    const filterStrategy = searchParams.get('strategy_id');

    let query = supabase
      .from('trade_logs')
      .select('id, timestamp, strategy_name, strategy_id, symbol, action, quantity, price, status, pnl, message, execution_type')
      .eq('user_id', user.id)
      .order('timestamp', { ascending: false })
      .limit(limit);

    if (filterStrategy && filterStrategy !== 'all') {
      query = query.eq('strategy_id', filterStrategy);
    }

    const { data: logs, error: logsError } = await query;

    if (logsError) {
      return NextResponse.json({ error: logsError.message }, { status: 500 });
    }

    const formattedLogs = (logs || []).map((log: any) => ({
      id: log.id,
      timestamp: log.timestamp,
      strategy: log.strategy_name,
      symbol: log.symbol,
      action: log.action,
      quantity: log.quantity.toString(),
      price: log.price ? log.price.toString() : '0.00',
      status: log.status,
      pnl: log.pnl || undefined,
      message: log.message,
      execution_type: log.execution_type || 'LIVE'
    }));

    if (formattedLogs.length === 0) {
      formattedLogs.push({
        id: 'sys-standby',
        timestamp: new Date().toISOString(),
        strategy: 'SYSTEM',
        symbol: 'SYS',
        action: 'STANDBY',
        quantity: '0',
        price: '0.00',
        status: 'INFO',
        pnl: undefined,
        message: 'Awaiting first trading signal. Webhook endpoint online at /api/signals.',
        execution_type: 'LIVE'
      });
    }

    return NextResponse.json(formattedLogs);
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
