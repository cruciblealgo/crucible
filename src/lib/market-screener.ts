export interface ScreenerStock {
  symbol: string;
  name: string;
  sector: string;
  base_price: number;
  currency?: 'USD' | 'INR';
  change_pct: number;
  day_high?: number | null;
  day_low?: number | null;
  volume?: number | null;
  quote_time?: string | null;
  strategy_prompt?: string;
  data_source?: string;
}

export type ScreenerSort = 'MOVE_DESC' | 'MOVE_ASC' | 'PRICE_DESC' | 'SYMBOL';

export function filterAndSortStocks(
  stocks: ScreenerStock[],
  filter: string,
  sector: string,
  search: string,
  sort: ScreenerSort,
): ScreenerStock[] {
  const query = search.trim().toLowerCase();
  const filtered = stocks.filter(stock => {
    if (sector !== 'ALL' && stock.sector.toLowerCase() !== sector.toLowerCase()) return false;
    if (query) {
      const canonicalQuery = query.replace(/^(nse:|bse:|nfo:|bfo:)/i, '').trim();
      if (!`${stock.symbol} ${stock.name}`.toLowerCase().includes(canonicalQuery)) return false;
    }
    const high = stock.day_high;
    const low = stock.day_low;
    switch (filter) {
      case 'GAINERS': return stock.change_pct > 0;
      case 'LOSERS': return stock.change_pct < 0;
      case 'MOVERS': return Math.abs(stock.change_pct) >= 1;
      case 'NEAR_DAY_HIGH':
        return high != null && low != null && high > low && high > 0 && stock.base_price >= high * 0.995;
      default: return true;
    }
  });

  return filtered.sort((a, b) => {
    if (sort === 'MOVE_ASC') return a.change_pct - b.change_pct;
    if (sort === 'PRICE_DESC') return b.base_price - a.base_price;
    if (sort === 'SYMBOL') return a.symbol.localeCompare(b.symbol);
    return b.change_pct - a.change_pct;
  });
}

export function getScreenerSectors(stocks: ScreenerStock[]): string[] {
  return [...new Set(stocks.map(stock => stock.sector).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}
