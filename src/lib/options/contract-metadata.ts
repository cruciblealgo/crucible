/**
 * Dynamic Options Contract Metadata (US & India F&O)
 * ===================================================
 * Resolves lot sizes, tick sizes, freeze quantities, weekly/monthly expiry
 * eligibility, and pricing model dynamically from broker instrument-master
 * overrides when available, falling back to accurate 2026 NSE/BSE & US defaults.
 */

export type OptionsMarket = 'US' | 'INDIA';
export type OptionsPricingModel = 'BLACK_76' | 'BSM_AMERICAN_APPROX';

export interface ContractMetadata {
  symbol: string;
  market: OptionsMarket;
  exchange: 'NSE' | 'BSE' | 'OPRA';
  currency: 'INR' | 'USD';
  lotSize: number;
  tickSize: number;
  freezeQty: number;
  strikeStep: number;
  hasWeeklyExpiry: boolean;
  /** 0=Sun..6=Sat (2=Tuesday for NSE NIFTY, 4=Thursday for BSE SENSEX, 5=Friday for US) */
  weeklyExpiryDay: number | null;
  pricingModel: OptionsPricingModel;
  riskFreeRate: number;
  source: 'BROKER_MASTER' | 'EXCHANGE_2026_DEFAULT';
}

export interface BrokerContractOverride {
  lotSize?: number;
  tickSize?: number;
  freezeQty?: number;
  strikeStep?: number;
  hasWeeklyExpiry?: boolean;
  availableExpiries?: string[];
}

const US_INDEX_OR_EQUITY_EXCLUSIONS = new Set([
  'NIFTY', 'NIFTY50', 'NIFTY 50', 'BANKNIFTY', 'FINNIFTY', 'MIDCPNIFTY',
  'NIFTYNXT50', 'SENSEX', 'BANKEX', 'INDIAVIX',
]);

export function inferOptionsMarket(symbol: string): OptionsMarket {
  const upper = String(symbol || '').trim().toUpperCase();
  if (upper.startsWith('US:') || upper.startsWith('NASDAQ:') || upper.startsWith('NYSE:') || upper.startsWith('ARCA:')) {
    return 'US';
  }
  if (upper.startsWith('NSE:') || upper.startsWith('BSE:') || upper.startsWith('NFO:') || upper.endsWith('.NS') || upper.endsWith('.BO')) {
    return 'INDIA';
  }
  const clean = upper.replace(/^(US:|NSE:|BSE:|NFO:|NASDAQ:|NYSE:|ARCA:)/, '').replace(/\.(NS|BO)$/, '');
  if (US_INDEX_OR_EQUITY_EXCLUSIONS.has(clean)) return 'INDIA';
  // Heuristic: common US equity/ETF tickers are 1-5 letters; if explicitly known Indian F&O stock, return INDIA
  const knownIndiaFnO = new Set([
    'RELIANCE', 'TCS', 'INFY', 'HDFCBANK', 'ICICIBANK', 'SBIN', 'TATAMOTORS',
    'BHARTIARTL', 'LT', 'ITC', 'ASIANPAINT', 'ONGC', 'SUNPHARMA', 'BAJFINANCE',
    'AXISBANK', 'KOTAKBANK', 'MARUTI', 'TITAN', 'WIPRO', 'ADANIENT', 'TATASTEEL',
  ]);
  if (knownIndiaFnO.has(clean)) return 'INDIA';
  return 'US';
}

export function cleanUnderlyingSymbol(symbol: string): string {
  return String(symbol || 'NIFTY')
    .trim()
    .toUpperCase()
    .replace(/^(US:|NSE:|BSE:|NFO:|NASDAQ:|NYSE:|ARCA:)/, '')
    .replace(/\.(NS|BO)$/, '');
}

const INDIA_DEFAULT_CONTRACTS: Record<string, Omit<ContractMetadata, 'symbol' | 'market' | 'currency' | 'riskFreeRate' | 'source'>> = {
  NIFTY: {
    exchange: 'NSE',
    lotSize: 65, // 2026 NSE lot size
    tickSize: 0.05,
    freezeQty: 1800,
    strikeStep: 50,
    hasWeeklyExpiry: true,
    weeklyExpiryDay: 2, // Tuesday weekly expiry
    pricingModel: 'BLACK_76',
  },
  NIFTY50: {
    exchange: 'NSE',
    lotSize: 65,
    tickSize: 0.05,
    freezeQty: 1800,
    strikeStep: 50,
    hasWeeklyExpiry: true,
    weeklyExpiryDay: 2,
    pricingModel: 'BLACK_76',
  },
  BANKNIFTY: {
    exchange: 'NSE',
    lotSize: 30,
    tickSize: 0.05,
    freezeQty: 900,
    strikeStep: 100,
    hasWeeklyExpiry: false, // Monthly expiry only
    weeklyExpiryDay: null,
    pricingModel: 'BLACK_76',
  },
  FINNIFTY: {
    exchange: 'NSE',
    lotSize: 65,
    tickSize: 0.05,
    freezeQty: 1800,
    strikeStep: 50,
    hasWeeklyExpiry: false, // Monthly expiry only
    weeklyExpiryDay: null,
    pricingModel: 'BLACK_76',
  },
  MIDCPNIFTY: {
    exchange: 'NSE',
    lotSize: 120,
    tickSize: 0.05,
    freezeQty: 2800,
    strikeStep: 25,
    hasWeeklyExpiry: false, // Monthly expiry only
    weeklyExpiryDay: null,
    pricingModel: 'BLACK_76',
  },
  SENSEX: {
    exchange: 'BSE',
    lotSize: 20,
    tickSize: 0.05,
    freezeQty: 1000,
    strikeStep: 100,
    hasWeeklyExpiry: true,
    weeklyExpiryDay: 4, // Thursday weekly expiry on BSE
    pricingModel: 'BLACK_76',
  },
  BANKEX: {
    exchange: 'BSE',
    lotSize: 30,
    tickSize: 0.05,
    freezeQty: 900,
    strikeStep: 100,
    hasWeeklyExpiry: false, // Monthly expiry only
    weeklyExpiryDay: null,
    pricingModel: 'BLACK_76',
  },
};

export function getUsRiskFreeRate(): number {
  const envVal = Number(process.env.US_RISK_FREE_RATE);
  return Number.isFinite(envVal) && envVal >= 0 && envVal < 0.25 ? envVal : 0.045; // SOFR ~4.5%
}

export function getIndiaRiskFreeRate(): number {
  const envVal = Number(process.env.INDIA_RISK_FREE_RATE);
  return Number.isFinite(envVal) && envVal >= 0 && envVal < 0.25 ? envVal : 0.065; // MIBOR ~6.5%
}

export function getContractMetadata(
  rawSymbol: string,
  marketHint?: OptionsMarket,
  brokerOverride?: BrokerContractOverride
): ContractMetadata {
  const market = marketHint || inferOptionsMarket(rawSymbol);
  const clean = cleanUnderlyingSymbol(rawSymbol);
  const canonicalSym = clean === 'NIFTY 50' || clean === 'NIFTY50' ? 'NIFTY' : clean;

  if (market === 'US') {
    const base: ContractMetadata = {
      symbol: canonicalSym,
      market: 'US',
      exchange: 'OPRA',
      currency: 'USD',
      lotSize: 100,
      tickSize: 0.01,
      freezeQty: 10000,
      strikeStep: 1,
      hasWeeklyExpiry: true,
      weeklyExpiryDay: 5, // Friday
      pricingModel: 'BSM_AMERICAN_APPROX',
      riskFreeRate: getUsRiskFreeRate(),
      source: brokerOverride?.lotSize ? 'BROKER_MASTER' : 'EXCHANGE_2026_DEFAULT',
    };
    return applyBrokerOverride(base, brokerOverride);
  }

  const indiaPreset = INDIA_DEFAULT_CONTRACTS[canonicalSym];
  const base: ContractMetadata = indiaPreset
    ? {
        symbol: canonicalSym,
        market: 'INDIA',
        currency: 'INR',
        riskFreeRate: getIndiaRiskFreeRate(),
        source: brokerOverride?.lotSize ? 'BROKER_MASTER' : 'EXCHANGE_2026_DEFAULT',
        ...indiaPreset,
      }
    : {
        // Indian single-stock F&O: monthly expiry only
        symbol: canonicalSym,
        market: 'INDIA',
        exchange: 'NSE',
        currency: 'INR',
        lotSize: 1,
        tickSize: 0.05,
        freezeQty: 50000,
        strikeStep: 10,
        hasWeeklyExpiry: false,
        weeklyExpiryDay: null,
        pricingModel: 'BLACK_76',
        riskFreeRate: getIndiaRiskFreeRate(),
        source: brokerOverride?.lotSize ? 'BROKER_MASTER' : 'EXCHANGE_2026_DEFAULT',
      };

  return applyBrokerOverride(base, brokerOverride);
}

function applyBrokerOverride(base: ContractMetadata, override?: BrokerContractOverride): ContractMetadata {
  if (!override) return base;
  let hasWeekly = base.hasWeeklyExpiry;
  if (typeof override.hasWeeklyExpiry === 'boolean') {
    hasWeekly = override.hasWeeklyExpiry;
  } else if (Array.isArray(override.availableExpiries) && override.availableExpiries.length >= 2) {
    // Infer weekly vs monthly from actual spacing between consecutive expiries
    const sorted = [...override.availableExpiries].sort();
    const d0 = Date.parse(`${sorted[0]}T00:00:00Z`);
    const d1 = Date.parse(`${sorted[1]}T00:00:00Z`);
    if (Number.isFinite(d0) && Number.isFinite(d1)) {
      const gapDays = Math.round((d1 - d0) / 86_400_000);
      hasWeekly = gapDays <= 10;
    }
  }

  return {
    ...base,
    lotSize: override.lotSize && override.lotSize > 0 ? override.lotSize : base.lotSize,
    tickSize: override.tickSize && override.tickSize > 0 ? override.tickSize : base.tickSize,
    freezeQty: override.freezeQty && override.freezeQty > 0 ? override.freezeQty : base.freezeQty,
    strikeStep: override.strikeStep && override.strikeStep > 0 ? override.strikeStep : base.strikeStep,
    hasWeeklyExpiry: hasWeekly,
    source: override.lotSize || override.availableExpiries?.length ? 'BROKER_MASTER' : base.source,
  };
}

/**
 * Validates whether a requested DTE / expiry cadence is legally supported by
 * the contract. Rejects WEEKLY / 0DTE / 1DTE on monthly-only contracts
 * (e.g. BANKNIFTY, FINNIFTY, MIDCPNIFTY, NSE single-stock F&O).
 */
export function validateExpiryPreference(
  rawSymbol: string,
  dteMode: '0DTE' | '1DTE' | 'WEEKLY' | 'MONTHLY',
  marketHint?: OptionsMarket,
  brokerOverride?: BrokerContractOverride
): { valid: boolean; reason?: string; metadata: ContractMetadata } {
  const metadata = getContractMetadata(rawSymbol, marketHint, brokerOverride);
  if ((dteMode === '0DTE' || dteMode === '1DTE' || dteMode === 'WEEKLY') && !metadata.hasWeeklyExpiry) {
    return {
      valid: false,
      reason: `INVALID_EXPIRY_CADENCE: ${metadata.symbol} (${metadata.exchange}) only supports MONTHLY expiries; ${dteMode} is not available.`,
      metadata,
    };
  }
  return { valid: true, metadata };
}
