export interface ParsedPortfolioAllocation {
  symbol: string;
  weight: number;
}

/**
 * Parses natural-language portfolio instructions like:
 * "Build 60% NIFTYBEES, 25% GOLDBEES, 15% LIQUIDBEES" or "50% SPY 30% QQQ 20% TLT"
 */
export function parsePortfolioPromptAllocations(prompt: string): ParsedPortfolioAllocation[] {
  const results: ParsedPortfolioAllocation[] = [];
  const seen = new Set<string>();

  // Pattern 1: "60% NIFTYBEES" or "60 % NIFTYBEES"
  const pctFirst = /(\d+(?:\.\d+)?)\s*%\s*([A-Za-z0-9._-]{1,18})/g;
  let m: RegExpExecArray | null;
  while ((m = pctFirst.exec(prompt)) !== null) {
    const weight = Number(m[1]);
    const symbol = m[2].toUpperCase().replace(/\.(NS|BO)$/i, '');
    if (weight > 0 && symbol && !seen.has(symbol)) {
      seen.add(symbol);
      results.push({ symbol, weight });
    }
  }

  // Pattern 2: "NIFTYBEES 60%" or "NIFTYBEES:60" or "NIFTYBEES: 60%"
  const symFirst = /\b([A-Za-z][A-Za-z0-9._-]{0,17})\s*(?::|\s)\s*(\d+(?:\.\d+)?)\s*%?/g;
  while ((m = symFirst.exec(prompt)) !== null) {
    const symbol = m[1].toUpperCase().replace(/\.(NS|BO)$/i, '');
    const weight = Number(m[2]);
    if (
      weight > 0 &&
      weight <= 100 &&
      !seen.has(symbol) &&
      !['BUILD', 'CREATE', 'ADD', 'MAKE', 'WITH', 'CASH', 'DRIFT', 'ON', 'FOR'].includes(symbol)
    ) {
      seen.add(symbol);
      results.push({ symbol, weight });
    }
  }

  if (results.length === 0) return [];

  const total = results.reduce((s, r) => s + r.weight, 0);
  if (Math.abs(total - 100) > 0.5 && total > 0) {
    return results.map((r) => ({
      symbol: r.symbol,
      weight: Number(((r.weight / total) * 100).toFixed(2)),
    }));
  }
  return results;
}

/**
 * Parses natural-language "add client ..." command for Advisor Desk.
 * Example: "Add client Sharma Family on Zerodha with 60% NIFTYBEES, 40% GOLDBEES, cash 100000"
 */
export function parseAddClientPrompt(prompt: string): {
  client_label: string;
  market: 'US' | 'IN';
  broker: string;
  cash_available: number;
  allocations: ParsedPortfolioAllocation[];
} | null {
  const lower = prompt.toLowerCase();
  if (!lower.includes('add client') && !lower.includes('new client') && !lower.includes('create client')) {
    return null;
  }

  const nameMatch = prompt.match(/(?:add|new|create)\s+client\s+([A-Za-z0-9\s.&'-]{2,40}?)(?:\s+on\s+|\s+with\s+|\s+in\s+|,|$)/i);
  const client_label = nameMatch?.[1]?.trim() || 'New Client';

  const brokerMatch = prompt.match(/\b(zerodha|kite|dhan|upstox|angel\s*one|alpaca|schwab|ibkr)\b/i);
  let broker = brokerMatch?.[1]?.toUpperCase().replace(/\s+/g, '_') || 'ZERODHA';
  if (broker === 'KITE') broker = 'ZERODHA';

  const isUsBroker = ['ALPACA', 'SCHWAB', 'IBKR'].includes(broker);
  const market: 'US' | 'IN' =
    /\b(us|usa|nasdaq|nyse)\b/i.test(prompt) || isUsBroker ? 'US' : 'IN';

  const cashMatch = prompt.match(/cash\s*(?:of|is|=|:)?\s*(?:₹|\$|rs\.?|inr|usd)?\s*([\d,]+(?:\.\d+)?)/i);
  const cash_available = cashMatch ? Number(cashMatch[1].replace(/,/g, '')) : 100000;

  const allocations = parsePortfolioPromptAllocations(prompt);
  return { client_label, market, broker, cash_available, allocations };
}
