import { createHash } from 'node:crypto';
import type { UserTierKey } from '@/lib/tier-service';

export type AdvisorMarket = 'US' | 'IN';
export type AdvisorExecutionMode = 'US_ADVISOR_DISPATCH' | 'IN_CLIENT_CONSENT_HANDOFF';
export type AdvisorSourceFormat = 'MANUAL' | 'EXCEL_CSV' | 'ORION_CSV' | 'IREBAL_CSV' | 'MPROFIT_CSV' | 'KITE_CSV';

export interface TargetAllocation {
  symbol: string;
  exchange: 'NSE' | 'BSE' | 'US';
  targetWeightPct: number;
}

export interface ClientHolding {
  symbol: string;
  quantity: number;
  price: number;
}

export interface RebalancePolicy {
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'DRIFT_BAND';
  driftThresholdPct: number;
  cashBufferPct: number;
  targetAllocations: TargetAllocation[];
}

export interface AdvisorClientRecord {
  id: string;
  advisor_user_id: string;
  client_label: string;
  client_email?: string | null;
  market: AdvisorMarket;
  broker: string;
  broker_account_id?: string | null;
  broker_connection_id?: string | null;
  strategy_name: string;
  strategy_id?: string | null;
  rebalance_policy: RebalancePolicy;
  current_holdings: ClientHolding[];
  cash_available: number;
  execution_mode: AdvisorExecutionMode;
  source_format: AdvisorSourceFormat;
  status: 'ACTIVE' | 'PAUSED';
  last_rebalance_at?: string | null;
}

export interface RebalanceLeg {
  symbol: string;
  exchange: 'NSE' | 'BSE' | 'US';
  side: 'BUY' | 'SELL';
  quantity: number;
  price: number;
  estimatedValue: number;
  currentWeightPct: number;
  targetWeightPct: number;
  driftPct: number;
}

export interface ClientRebalancePreview {
  clientId: string;
  clientLabel: string;
  market: AdvisorMarket;
  broker: string;
  executionMode: AdvisorExecutionMode;
  totalPortfolioValue: number;
  cashAvailable: number;
  maxAbsDriftPct: number;
  needsRebalance: boolean;
  twoStageRequired: boolean;
  missingPriceSymbols: string[];
  legs: RebalanceLeg[];
  planHash: string;
}

export interface ImportedAdvisorClientDraft {
  client_label: string;
  client_email?: string;
  market: AdvisorMarket;
  broker: string;
  broker_account_id?: string;
  strategy_name: string;
  source_format: AdvisorSourceFormat;
  cash_available: number;
  current_holdings: ClientHolding[];
  rebalance_policy: RebalancePolicy;
  warnings: string[];
}

export function advisorSlotLimit(tier: UserTierKey): number {
  if (tier === 'institutional') return 10;
  if (tier === 'pro') return 3;
  return 1;
}

export function defaultExecutionModeForMarket(market: AdvisorMarket): AdvisorExecutionMode {
  return market === 'IN' ? 'IN_CLIENT_CONSENT_HANDOFF' : 'US_ADVISOR_DISPATCH';
}

export function defaultBrokerForMarket(market: AdvisorMarket): string {
  return market === 'IN' ? 'ZERODHA' : 'ALPACA';
}

function normalizeSymbol(raw: string): string {
  return raw.trim().toUpperCase().replace(/\.(NS|BO)$/i, '');
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  out.push(current.trim());
  return out;
}

function findColumnIndex(headers: string[], candidates: string[]): number {
  const normalized = headers.map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  for (const cand of candidates) {
    const idx = normalized.indexOf(cand);
    if (idx !== -1) return idx;
  }
  for (const cand of candidates) {
    const idx = normalized.findIndex((h) => h.includes(cand));
    if (idx !== -1) return idx;
  }
  return -1;
}

const KNOWN_INDIA_HINTS = new Set([
  'NIFTYBEES', 'BANKBEES', 'GOLDBEES', 'LIQUIDBEES', 'JUNIORBEES', 'ITBEES',
  'RELIANCE', 'TCS', 'INFY', 'HDFCBANK', 'ICICIBANK', 'SBIN', 'BHARTIARTL', 'ITC', 'LT',
]);

function inferMarket(rawMarket: string, rawExchange: string, symbol: string): AdvisorMarket {
  const m = rawMarket.trim().toUpperCase();
  const ex = rawExchange.trim().toUpperCase();
  if (m === 'IN' || m === 'INDIA' || ex === 'NSE' || ex === 'BSE' || ex === 'NFO') return 'IN';
  if (m === 'US' || m === 'USA' || ex === 'NYSE' || ex === 'NASDAQ' || ex === 'ARCA' || ex === 'US') return 'US';
  if (KNOWN_INDIA_HINTS.has(symbol)) return 'IN';
  return 'US';
}

/**
 * Universal "Excel / Orion / iRebal / MProfit / Kite" CSV importer.
 * Groups rows by client/account column (or creates one client portfolio if omitted).
 */
export function parseAdvisorImportCsv(
  csvText: string,
  options?: { defaultClientLabel?: string; defaultMarket?: AdvisorMarket; sourceFormat?: AdvisorSourceFormat }
): { clients: ImportedAdvisorClientDraft[]; errors: string[] } {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return { clients: [], errors: ['CSV must include a header row and at least one data row.'] };
  }

  const headers = parseCsvLine(lines[0]);
  const symIdx = findColumnIndex(headers, ['symbol', 'ticker', 'tradingsymbol', 'instrument', 'security']);
  const weightIdx = findColumnIndex(headers, ['targetweight', 'weight', 'targetpct', 'allocation', 'pct']);
  const clientIdx = findColumnIndex(headers, ['client', 'clientname', 'clientlabel', 'accountname', 'household']);
  const acctIdx = findColumnIndex(headers, ['accountid', 'brokeraccountid', 'ucc', 'subaccount']);
  const emailIdx = findColumnIndex(headers, ['email', 'clientemail']);
  const marketIdx = findColumnIndex(headers, ['market', 'region', 'country']);
  const exchangeIdx = findColumnIndex(headers, ['exchange', 'venue']);
  const brokerIdx = findColumnIndex(headers, ['broker', 'custodian']);
  const stratIdx = findColumnIndex(headers, ['strategy', 'strategyname', 'model', 'modelname']);
  const qtyIdx = findColumnIndex(headers, ['quantity', 'qty', 'shares', 'units']);
  const priceIdx = findColumnIndex(headers, ['price', 'ltp', 'lastprice', 'close']);
  const cashIdx = findColumnIndex(headers, ['cash', 'cashavailable', 'availablecash']);

  if (symIdx === -1) {
    return { clients: [], errors: ['Missing required symbol/ticker column in CSV header.'] };
  }

  const grouped = new Map<string, {
    meta: {
      client_label: string;
      client_email?: string;
      market?: AdvisorMarket;
      broker?: string;
      broker_account_id?: string;
      strategy_name?: string;
      cash_available: number;
    };
    allocations: TargetAllocation[];
    holdings: ClientHolding[];
  }>();

  const errors: string[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const rawSym = cols[symIdx] || '';
    const symbol = normalizeSymbol(rawSym);
    if (!symbol) continue;

    const clientLabel = (clientIdx !== -1 && cols[clientIdx]) ? cols[clientIdx] : (options?.defaultClientLabel || 'Imported Client 1');
    const rawMarket = marketIdx !== -1 ? (cols[marketIdx] || '') : '';
    const rawExchange = exchangeIdx !== -1 ? (cols[exchangeIdx] || '') : '';
    const inferredMarket = rawMarket || rawExchange
      ? inferMarket(rawMarket, rawExchange, symbol)
      : (options?.defaultMarket || inferMarket('', '', symbol));

    const exchange: 'NSE' | 'BSE' | 'US' = inferredMarket === 'IN'
      ? (rawExchange.toUpperCase() === 'BSE' ? 'BSE' : 'NSE')
      : 'US';

    if (!grouped.has(clientLabel)) {
      grouped.set(clientLabel, {
        meta: {
          client_label: clientLabel,
          client_email: emailIdx !== -1 && cols[emailIdx] ? cols[emailIdx] : undefined,
          market: inferredMarket,
          broker: brokerIdx !== -1 && cols[brokerIdx] ? cols[brokerIdx].toUpperCase() : undefined,
          broker_account_id: acctIdx !== -1 && cols[acctIdx] ? cols[acctIdx] : undefined,
          strategy_name: stratIdx !== -1 && cols[stratIdx] ? cols[stratIdx] : undefined,
          cash_available: cashIdx !== -1 && Number.isFinite(Number(cols[cashIdx])) ? Math.max(0, Number(cols[cashIdx])) : 0,
        },
        allocations: [],
        holdings: [],
      });
    }

    const bucket = grouped.get(clientLabel)!;
    const rawWeight = weightIdx !== -1 ? Number(String(cols[weightIdx] || '').replace('%', '')) : NaN;
    if (Number.isFinite(rawWeight) && rawWeight > 0) {
      bucket.allocations.push({ symbol, exchange, targetWeightPct: rawWeight });
    }

    const qty = qtyIdx !== -1 ? Number(cols[qtyIdx]) : NaN;
    const price = priceIdx !== -1 ? Number(cols[priceIdx]) : NaN;
    if (Number.isFinite(qty) && qty >= 0 && Number.isFinite(price) && price > 0) {
      bucket.holdings.push({ symbol, quantity: Math.floor(qty), price });
    } else if (Number.isFinite(price) && price > 0) {
      bucket.holdings.push({ symbol, quantity: 0, price });
    }
  }

  const clients: ImportedAdvisorClientDraft[] = [];
  for (const [, entry] of grouped) {
    const warnings: string[] = [];
    const market = entry.meta.market || 'US';

    let allocations = entry.allocations;
    if (allocations.length === 0 && entry.holdings.length > 0) {
      const equalWeight = Number((100 / entry.holdings.length).toFixed(2));
      allocations = entry.holdings.map((h) => ({
        symbol: h.symbol,
        exchange: market === 'IN' ? 'NSE' : 'US',
        targetWeightPct: equalWeight,
      }));
      warnings.push('No target_weight column found; initialized equal target weights from holdings.');
    }

    if (allocations.length === 0) {
      errors.push(`Client "${entry.meta.client_label}" has no valid target weights or holdings.`);
      continue;
    }

    const totalWeight = allocations.reduce((s, a) => s + a.targetWeightPct, 0);
    if (Math.abs(totalWeight - 100) > 0.5) {
      warnings.push(`Target weights summed to ${totalWeight.toFixed(2)}%; normalized to 100%.`);
      allocations = allocations.map((a) => ({
        ...a,
        targetWeightPct: Number(((a.targetWeightPct / totalWeight) * 100).toFixed(2)),
      }));
    }

    clients.push({
      client_label: entry.meta.client_label,
      client_email: entry.meta.client_email,
      market,
      broker: entry.meta.broker || defaultBrokerForMarket(market),
      broker_account_id: entry.meta.broker_account_id,
      strategy_name: entry.meta.strategy_name || `${entry.meta.client_label} Model`,
      source_format: options?.sourceFormat || 'EXCEL_CSV',
      cash_available: entry.meta.cash_available,
      current_holdings: entry.holdings,
      rebalance_policy: {
        frequency: 'DRIFT_BAND',
        driftThresholdPct: 5,
        cashBufferPct: 2,
        targetAllocations: allocations,
      },
      warnings,
    });
  }

  return { clients, errors };
}

/**
 * Deterministic whole-share portfolio drift and rebalance calculator.
 * Never fabricates prices: any target symbol without a holding price or livePrice
 * is flagged in missingPriceSymbols and omitted from executable legs.
 */
export function computeClientRebalancePreview(
  client: AdvisorClientRecord,
  livePrices: Record<string, number> = {}
): ClientRebalancePreview {
  const holdingsBySymbol = new Map<string, ClientHolding>();
  for (const h of client.current_holdings || []) {
    const sym = normalizeSymbol(h.symbol);
    holdingsBySymbol.set(sym, { symbol: sym, quantity: Math.max(0, Math.floor(Number(h.quantity) || 0)), price: Number(h.price) || 0 });
  }

  const priceFor = (symbol: string): number | null => {
    const sym = normalizeSymbol(symbol);
    const live = livePrices[sym];
    if (typeof live === 'number' && Number.isFinite(live) && live > 0) return live;
    const held = holdingsBySymbol.get(sym)?.price;
    if (typeof held === 'number' && Number.isFinite(held) && held > 0) return held;
    return null;
  };

  const holdingsValue = Array.from(holdingsBySymbol.values()).reduce((sum, h) => {
    const px = priceFor(h.symbol) ?? 0;
    return sum + h.quantity * px;
  }, 0);

  const cashAvailable = Math.max(0, Number(client.cash_available) || 0);
  const totalPortfolioValue = holdingsValue + cashAvailable;

  const policy = client.rebalance_policy || {
    frequency: 'DRIFT_BAND',
    driftThresholdPct: 5,
    cashBufferPct: 2,
    targetAllocations: [],
  };

  const missingPriceSymbols: string[] = [];
  const rawLegs: RebalanceLeg[] = [];
  let maxAbsDriftPct = 0;

  if (totalPortfolioValue <= 0) {
    return {
      clientId: client.id,
      clientLabel: client.client_label,
      market: client.market,
      broker: client.broker,
      executionMode: client.execution_mode,
      totalPortfolioValue: 0,
      cashAvailable,
      maxAbsDriftPct: 0,
      needsRebalance: false,
      twoStageRequired: false,
      missingPriceSymbols: [],
      legs: [],
      planHash: createHash('sha256').update(JSON.stringify({ clientId: client.id, legs: [] })).digest('hex'),
    };
  }

  const cashBufferFraction = Math.min(0.25, Math.max(0, (Number(policy.cashBufferPct) || 0) / 100));
  const investableValue = totalPortfolioValue * (1 - cashBufferFraction);

  for (const alloc of policy.targetAllocations || []) {
    const sym = normalizeSymbol(alloc.symbol);
    const px = priceFor(sym);
    if (px === null) {
      missingPriceSymbols.push(sym);
      continue;
    }

    const heldQty = holdingsBySymbol.get(sym)?.quantity ?? 0;
    const currentVal = heldQty * px;
    const currentWeightPct = (currentVal / totalPortfolioValue) * 100;
    const driftPct = currentWeightPct - alloc.targetWeightPct;
    maxAbsDriftPct = Math.max(maxAbsDriftPct, Math.abs(driftPct));

    const targetVal = investableValue * (alloc.targetWeightPct / 100);
    const deltaVal = targetVal - currentVal;
    const wholeQty = Math.floor(Math.abs(deltaVal) / px);

    if (wholeQty > 0) {
      const side: 'BUY' | 'SELL' = deltaVal >= 0 ? 'BUY' : 'SELL';
      rawLegs.push({
        symbol: sym,
        exchange: alloc.exchange || (client.market === 'IN' ? 'NSE' : 'US'),
        side,
        quantity: wholeQty,
        price: Number(px.toFixed(2)),
        estimatedValue: Number((wholeQty * px).toFixed(2)),
        currentWeightPct: Number(currentWeightPct.toFixed(2)),
        targetWeightPct: Number(alloc.targetWeightPct.toFixed(2)),
        driftPct: Number(driftPct.toFixed(2)),
      });
    }
  }

  // Sort SELLs first, then BUYs (SEBI two-stage / cash-first ordering)
  rawLegs.sort((a, b) => (a.side === b.side ? a.symbol.localeCompare(b.symbol) : a.side === 'SELL' ? -1 : 1));

  const grossBuy = rawLegs.filter((l) => l.side === 'BUY').reduce((s, l) => s + l.estimatedValue, 0);
  const grossSell = rawLegs.filter((l) => l.side === 'SELL').reduce((s, l) => s + l.estimatedValue, 0);
  const twoStageRequired = client.market === 'IN' && grossSell > 0 && cashAvailable < grossBuy;

  const threshold = Number(policy.driftThresholdPct) || 5;
  const needsRebalance = maxAbsDriftPct >= threshold && rawLegs.length > 0;

  const planHash = createHash('sha256')
    .update(JSON.stringify({ clientId: client.id, market: client.market, broker: client.broker, legs: rawLegs }))
    .digest('hex');

  return {
    clientId: client.id,
    clientLabel: client.client_label,
    market: client.market,
    broker: client.broker,
    executionMode: client.execution_mode,
    totalPortfolioValue: Number(totalPortfolioValue.toFixed(2)),
    cashAvailable: Number(cashAvailable.toFixed(2)),
    maxAbsDriftPct: Number(maxAbsDriftPct.toFixed(2)),
    needsRebalance,
    twoStageRequired,
    missingPriceSymbols,
    legs: rawLegs,
    planHash,
  };
}
