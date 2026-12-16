/**
 * Crucible — Broker & Exchange Partner Referral Links
 * Multi-market coverage: US Equities & Options (NYSE/NASDAQ) and Indian Equities & Derivatives (NSE/BSE).
 */

export const BROKER_AFFILIATE_LINKS = {
  // 🇺🇸 US / Global API-Native Brokers
  ALPACA: process.env.NEXT_PUBLIC_ALPACA_REF_URL || "https://alpaca.markets",
  IBKR: process.env.NEXT_PUBLIC_IBKR_REF_URL || "https://www.interactivebrokers.com",
  INTERACTIVE_BROKERS: process.env.NEXT_PUBLIC_IBKR_REF_URL || "https://www.interactivebrokers.com",
  TRADIER: process.env.NEXT_PUBLIC_TRADIER_REF_URL || "https://tradier.com",
  PUBLIC: process.env.NEXT_PUBLIC_PUBLIC_REF_URL || "https://public.com",
  SCHWAB: process.env.NEXT_PUBLIC_SCHWAB_REF_URL || "https://developer.schwab.com",

  // 🇮🇳 Indian Equities & Derivatives Brokers
  UPSTOX: process.env.NEXT_PUBLIC_UPSTOX_REF_URL || "https://upstox.onelink.me/0H1s/5FAR9T",
  ANGELONE: process.env.NEXT_PUBLIC_ANGEL_REF_URL || "https://angel-one.onelink.me/Wjgr/fqf67cmb",
  KOTAK_NEO: process.env.NEXT_PUBLIC_KOTAK_REF_URL || "https://kneo.onelink.me/MRGO/er2if7pf?s=rne_profile",
  DHAN: process.env.NEXT_PUBLIC_DHAN_REF_URL || "https://invite.dhan.co/?join=QUANT_ALGO",
  FYERS: process.env.NEXT_PUBLIC_FYERS_REF_URL || "https://open-account.fyers.in/?utm-source=QUANT_ALGO",
  SHOONYA: "https://prism.finvasia.com/",
  ZERODHA: process.env.NEXT_PUBLIC_ZERODHA_REF_URL || "https://zerodha.com/open-account?c=QUANT_ALGO",
  ALICE_BLUE: "https://aliceblueonline.com/open-account-fill-kyc-details/",
  ICICI_DIRECT: "https://secure.icicidirect.com/accountopening",
  FIVE_PAISA: "https://www.5paisa.com/open-demat-account",
  HDFC_SKY: "https://hdfcsky.com/open-demat-account",
  IIFL: "https://www.iifl.com/open-demat-account",
};

export const BROKER_REFERRAL_CODES = {};

export const BROKER_PERKS = {
  // 🇺🇸 US / Global API-Native Brokers
  ALPACA: "Zero Commission US Stocks & Options • $100,000 Cloud Paper Trading Sandbox • Real-Time IEX Market Data",
  IBKR: "Global Institutional Grade • 150+ Markets • OAuth 2.0 Web API • Fractional US Equities",
  INTERACTIVE_BROKERS: "Global Institutional Grade • 150+ Markets • TWS & Web API Support • Professional Quant Standard",
  TRADIER: "US Equity & Index Options API • Flat Rate Pricing • Free Developer Sandbox",
  PUBLIC: "Self-Serve Secret Key API • US Stocks, ETFs & Options • Zero Partner Approval Required",
  SCHWAB: "Zero Commission US Equities & ETFs • Trader API v1 OAuth 2.0 • Institutional Custody",

  // 🇮🇳 Indian Equities & Multi-Segment
  UPSTOX: "Low-Latency WebSockets • Free API Access • Real-time Greeks & Index Derivatives",
  ANGELONE: "Institutional SmartAPI • Lifetime Free AMC • Free Historical Feed Support",
  KOTAK_NEO: "Zero Brokerage Intraday for Youth (<30) • Neo Trade API • Free API Access",
  DHAN: "Free Developer APIs • Dedicated Algo Demat • Lightning Fast NSE/BSE Execution",
  FYERS: "Direct API v3 Gateway • Zero Brokerage F&O API • Low Latency WebSockets",
  SHOONYA: "Zero Brokerage Intraday & Delivery • Free Noren API • Lifetime Free Equity F&O",
  ZERODHA: "KiteConnect API v3 • Largest Institutional Liquidity • Equity & F&O Support",
  ALICE_BLUE: "Zero Brokerage Equity Delivery • Low Margin F&O • ANT API Suite",
  ICICI_DIRECT: "Breeze Python & REST APIs • 3-in-1 Bank Demat • Instant Margin Funding",
  FIVE_PAISA: "Flat ₹10/Order Platinum Plan • Developer APIs • High Leverage",
  HDFC_SKY: "Flat ₹20/Order • HDFC Bank Backing • Modern Mobile & API Experience",
  IIFL: "TT Blaze High Frequency Engine • Deep Research Feeds • Pro Terminal",
};

export const REFERRAL_DISCLOSURE = "Affiliate / Referral Disclosure: Crucible operates strictly on a Bring Your Own Broker / Key (BYOB/BYOK) model. You trade using your personal broker credentials. All API fees charged by respective brokers (e.g. Zerodha Kite Connect ₹2,000/mo, or free APIs on Alpaca, Dhan, Upstox, and Interactive Brokers) are billed directly by your broker. Crucible never charges broker markups or acts as a fund custodian.";
