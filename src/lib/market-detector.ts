import { FurnaceMarketType } from '@/components/builder/FurnaceMarketBar';

export interface MarketDetectionResult {
  market: FurnaceMarketType;
  suggestedSymbol?: string;
  matchedKeyword?: string;
}

const US_EQUITIES_REGEX =
  /\b(spy|qqq|nvda|nvidia|aapl|apple|tsla|tesla|msft|microsoft|amzn|amazon|meta|googl|google|alpaca|ibkr|interactive brokers|nyse|nasdaq|us equities|pdt|rule 4210)\b/i;

const ETFS_REGEX =
  /\b(gld|uso|ung|tlt|iwm|spdr|ishares|commodity etf|macro etf|treasury etf)\b/i;


const STOCKS_REGEX =
  /\b(nifty|nifty50|banknifty|finnifty|sensex|midcpnifty|reliance|hdfc|hdfcbank|tcs|infy|infosys|icici|icicibank|kotak|sbin|tata|tatamotors|option|options|straddle|strangle|iron condor|call option|put option|ce|pe|strike|expiry|intraday mis|cnc|15:15|nse|bse|equity|equities|shares|cash market)\b/i;

export function detectMarketFromPrompt(promptText: string): MarketDetectionResult | null {
  if (!promptText || typeof promptText !== 'string') return null;
  const text = promptText.trim();

  // An explicitly named Indian underlying wins over incidental US data/broker
  // mentions (e.g. "NIFTY options using Nasdaq data"). Do not replace its symbol.
  const explicitIndian = text.match(/\b(banknifty|bank\s*nifty|finnifty|fin\s*nifty|midcpnifty|sensex|nifty(?:\s*50)?)\b/i);
  if (explicitIndian) {
    return {
      market: 'stocks',
      suggestedSymbol: extractStockSymbol(explicitIndian[0]),
      matchedKeyword: explicitIndian[0],
    };
  }

  // 1. Check US Equities
  const usMatch = text.match(US_EQUITIES_REGEX);
  if (usMatch) {
    return {
      market: 'us_equities',
      suggestedSymbol: extractUsEquitySymbol(text),
      matchedKeyword: usMatch[0],
    };
  }

  // 2. Check US Macro ETFs
  const etfMatch = text.match(ETFS_REGEX);
  if (etfMatch) {
    return {
      market: 'etfs',
      suggestedSymbol: extractEtfSymbol(text),
      matchedKeyword: etfMatch[0],
    };
  }

  // 3. Check Indian Stocks & Index Derivatives
  const stockMatch = text.match(STOCKS_REGEX);
  const isStock = !!stockMatch;

  if (isStock) {
    return {
      market: 'stocks',
      suggestedSymbol: extractStockSymbol(text),
      matchedKeyword: stockMatch?.[0],
    };
  }

  return null;
}

function extractUsEquitySymbol(text: string): string {
  const lower = text.toLowerCase();
  if (lower.includes('qqq')) return 'QQQ';
  if (lower.includes('nvda') || lower.includes('nvidia')) return 'NVDA';
  if (lower.includes('aapl') || lower.includes('apple')) return 'AAPL';
  if (lower.includes('tsla') || lower.includes('tesla')) return 'TSLA';
  if (lower.includes('msft') || lower.includes('microsoft')) return 'MSFT';
  if (lower.includes('amzn') || lower.includes('amazon')) return 'AMZN';
  if (lower.includes('meta')) return 'META';
  if (lower.includes('googl') || lower.includes('google')) return 'GOOGL';
  return 'SPY';
}

function extractEtfSymbol(text: string): string {
  const lower = text.toLowerCase();
  if (lower.includes('uso') || lower.includes('oil')) return 'USO';
  if (lower.includes('ung') || lower.includes('gas')) return 'UNG';
  if (lower.includes('tlt') || lower.includes('bond') || lower.includes('treasury')) return 'TLT';
  if (lower.includes('iwm') || lower.includes('russell')) return 'IWM';
  return 'GLD';
}


function extractStockSymbol(text: string): string {
  const lower = text.toLowerCase();
  if (lower.includes('banknifty') || lower.includes('bank nifty')) return 'BANKNIFTY';
  if (lower.includes('finnifty') || lower.includes('fin nifty')) return 'FINNIFTY';
  if (lower.includes('sensex')) return 'SENSEX';
  if (lower.includes('reliance')) return 'RELIANCE';
  if (lower.includes('hdfc')) return 'HDFCBANK';
  if (lower.includes('tcs')) return 'TCS';
  if (lower.includes('infy') || lower.includes('infosys')) return 'INFY';
  return 'NIFTY50';
}
