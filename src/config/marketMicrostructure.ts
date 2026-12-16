/**
 * Crucible Technologies — Market Microstructure & Regulatory Configuration
 * =========================================================================
 * Deterministic microstructure specification dictionary for dual-regime execution:
 * 1. Mode A: US_EQUITIES (NYSE / NASDAQ / NYSE Arca — 23/5 Equity & ETF Hours)
 * 2. Mode B: IN_EQUITIES_FO (NSE / BSE via Dhan, Zerodha, Kotak Neo, Upstox, etc.)
 */

export type GlobalMarketRegime = 'US_EQUITIES' | 'IN_EQUITIES_FO';

export interface UsMicrostructureConfig {
  currency: 'USD';
  currency_symbol: '$';
  timezone: 'America/New_York';
  regular_session: {
    open: string;
    close: string;
  };
  extended_session: {
    pre_open: string;
    post_close: string;
    overnight_open?: string;
    overnight_close?: string;
    maintenance_pause?: string;
    schedule_label?: string;
  };
  lot_size_rules: {
    EQUITY: number;
    ETF: number;
    OPTION: number;
    allow_fractional_equities: boolean;
    allow_multiday_equity_shorting: boolean;
  };
  friction_model: {
    base_commission_usd: number;
    sec_section_31_fee_per_dollar_sold: number;
    finra_taf_per_share_sold: number;
    finra_taf_max_per_trade_usd: number;
    options_regulatory_fee_per_contract_usd: number;
    default_slippage_bps: number;
  };
  risk_compliance: {
    enforce_finra_pdt_rule: boolean;
    pdt_min_equity_usd: number;
    pdt_max_day_trades_5d: number;
  };
  default_universe: string[];
}

export interface InMicrostructureConfig {
  currency: 'INR';
  currency_symbol: '₹';
  timezone: 'Asia/Kolkata';
  regular_session: {
    open: string;
    close: string;
  };
  lot_size_rules: {
    EQUITY: number;
    NIFTY_OPTION: number;
    allow_fractional_equities: boolean;
    allow_multiday_equity_shorting: boolean;
  };
}

export interface MarketMicrostructureDictionary {
  US_EQUITIES: UsMicrostructureConfig;
  IN_EQUITIES_FO: InMicrostructureConfig;
}

export const MARKET_MICROSTRUCTURE_CONFIG: MarketMicrostructureDictionary = {
  US_EQUITIES: {
    currency: "USD",
    currency_symbol: "$",
    timezone: "America/New_York",
    regular_session: { open: "09:30", close: "16:00" },
    extended_session: {
      pre_open: "04:00",
      post_close: "20:00",
      overnight_open: "21:00",
      overnight_close: "04:00",
      maintenance_pause: "20:00-21:00 ET (Mon-Thu)",
      schedule_label: "23/5 (Sun 21:00 ET – Fri 20:00 ET)",
    },
    lot_size_rules: {
      EQUITY: 1,
      ETF: 1,
      OPTION: 100,
      allow_fractional_equities: true,
      allow_multiday_equity_shorting: true
    },
    friction_model: {
      base_commission_usd: 0.0,
      sec_section_31_fee_per_dollar_sold: 0.0000206, // $20.60 per $1M effective April 4, 2026
      finra_taf_per_share_sold: 0.000195, // $0.00 during Oct 1–Dec 31 2026 holiday; $0.000195/sh resuming Jan 1 2027
      finra_taf_max_per_trade_usd: 9.79,
      options_regulatory_fee_per_contract_usd: 0.0388,
      default_slippage_bps: 2.0
    },
    risk_compliance: {
      enforce_finra_pdt_rule: true,
      pdt_min_equity_usd: 25000.0,
      pdt_max_day_trades_5d: 3
    },
    default_universe: [
      "SPY", "QQQ", "IWM", "DIA",
      "NVDA", "AAPL", "MSFT", "AMZN", "META", "TSLA", "GOOGL", "AMD", "NFLX", "AVGO",
      "JPM", "GS", "V", "MA", "XOM", "CVX", "LLY", "UNH",
      "GLD", "SLV", "USO", "UNG", "TLT", "SHY", "XLK", "XLF", "XLE"
    ]
  },
  IN_EQUITIES_FO: {
    currency: "INR",
    currency_symbol: "₹",
    timezone: "Asia/Kolkata",
    regular_session: { open: "09:15", close: "15:30" },
    lot_size_rules: {
      EQUITY: 1,
      NIFTY_OPTION: 65,
      allow_fractional_equities: false,
      allow_multiday_equity_shorting: false
    }
  }
};

/**
 * Normalizes any legacy or alias regime tag ('US', 'INDIA', 'US_EQUITIES', 'IN_EQUITIES_FO')
 * to the canonical GlobalMarketRegime code.
 */
export function toCanonicalRegime(regime?: string | null): GlobalMarketRegime {
  if (!regime) return 'IN_EQUITIES_FO';
  const clean = regime.toUpperCase().trim();
  if (clean === 'US' || clean === 'US_EQUITIES' || clean === 'USA' || clean === 'AMERICA') {
    return 'US_EQUITIES';
  }
  return 'IN_EQUITIES_FO';
}

/**
 * Get active microstructure config for a regime.
 */
export function getMicrostructureConfig(regime?: string | null) {
  const code = toCanonicalRegime(regime);
  return MARKET_MICROSTRUCTURE_CONFIG[code];
}
