export const MACRO_SERIES_IDS = [
  'DCOILBRENTEU',
  'DGS10',
  'T10Y2Y',
  'FEDFUNDS',
  'CPIAUCSL',
  'UNRATE',
  'BZ=F',
  'CL=F',
  'GC=F',
  'USDINR=X',
  'DX-Y.NYB',
  '^VIX',
  '^INDIAVIX',
  '^TNX',
] as const;

export type MacroSeriesId = (typeof MACRO_SERIES_IDS)[number];

export interface MacroSeriesMeta {
  id: MacroSeriesId;
  label: string;
  category: 'COMMODITY' | 'RATES' | 'INFLATION' | 'FX' | 'VOLATILITY';
  unit: 'USD' | 'PCT' | 'BPS' | 'INDEX' | 'INR';
  source: 'FRED' | 'YAHOO';
  yahooFallback?: string;
  description: string;
}

export const MACRO_CATALOG: Record<MacroSeriesId, MacroSeriesMeta> = {
  DCOILBRENTEU: {
    id: 'DCOILBRENTEU',
    label: 'Brent Crude Oil',
    category: 'COMMODITY',
    unit: 'USD',
    source: 'FRED',
    yahooFallback: 'BZ=F',
    description: 'Global Brent crude spot/futures benchmark ($/barrel).',
  },
  DGS10: {
    id: 'DGS10',
    label: 'US 10-Year Treasury Yield',
    category: 'RATES',
    unit: 'PCT',
    source: 'FRED',
    yahooFallback: '^TNX',
    description: '10-year US Treasury constant maturity yield (%).',
  },
  T10Y2Y: {
    id: 'T10Y2Y',
    label: 'US 10Y–2Y Yield Curve Spread',
    category: 'RATES',
    unit: 'PCT',
    source: 'FRED',
    description: '10-year minus 2-year Treasury spread; negative indicates inversion.',
  },
  FEDFUNDS: {
    id: 'FEDFUNDS',
    label: 'Fed Funds Effective Rate',
    category: 'RATES',
    unit: 'PCT',
    source: 'FRED',
    description: 'US Federal Reserve effective overnight policy rate (%).',
  },
  CPIAUCSL: {
    id: 'CPIAUCSL',
    label: 'US CPI (All Urban Consumers)',
    category: 'INFLATION',
    unit: 'INDEX',
    source: 'FRED',
    description: 'US Consumer Price Index (seasonally adjusted).',
  },
  UNRATE: {
    id: 'UNRATE',
    label: 'US Unemployment Rate',
    category: 'INFLATION',
    unit: 'PCT',
    source: 'FRED',
    description: 'US civilian unemployment rate (%).',
  },
  'BZ=F': {
    id: 'BZ=F',
    label: 'Brent Crude Futures',
    category: 'COMMODITY',
    unit: 'USD',
    source: 'YAHOO',
    description: 'ICE Brent Crude front-month futures ($/barrel).',
  },
  'CL=F': {
    id: 'CL=F',
    label: 'WTI Crude Futures',
    category: 'COMMODITY',
    unit: 'USD',
    source: 'YAHOO',
    description: 'NYMEX WTI Crude front-month futures ($/barrel).',
  },
  'GC=F': {
    id: 'GC=F',
    label: 'Gold Futures',
    category: 'COMMODITY',
    unit: 'USD',
    source: 'YAHOO',
    description: 'COMEX Gold front-month futures ($/oz).',
  },
  'USDINR=X': {
    id: 'USDINR=X',
    label: 'USD / INR Exchange Rate',
    category: 'FX',
    unit: 'INR',
    source: 'YAHOO',
    description: 'Indian Rupees per 1 US Dollar.',
  },
  'DX-Y.NYB': {
    id: 'DX-Y.NYB',
    label: 'US Dollar Index (DXY)',
    category: 'FX',
    unit: 'INDEX',
    source: 'YAHOO',
    description: 'ICE US Dollar Index against major global currencies.',
  },
  '^VIX': {
    id: '^VIX',
    label: 'CBOE Volatility Index (VIX)',
    category: 'VOLATILITY',
    unit: 'INDEX',
    source: 'YAHOO',
    description: '30-day implied S&P 500 volatility.',
  },
  '^INDIAVIX': {
    id: '^INDIAVIX',
    label: 'India VIX',
    category: 'VOLATILITY',
    unit: 'INDEX',
    source: 'YAHOO',
    description: 'NSE NIFTY 50 30-day implied volatility.',
  },
  '^TNX': {
    id: '^TNX',
    label: 'US 10Y Treasury Yield (Index)',
    category: 'RATES',
    unit: 'PCT',
    source: 'YAHOO',
    description: 'CBOE 10-Year US Treasury Note Yield (%).',
  },
};

export type MacroTransform = 'LEVEL' | 'CHANGE_PCT_20D' | 'CHANGE_BPS_30D' | 'VS_SMA_200';
