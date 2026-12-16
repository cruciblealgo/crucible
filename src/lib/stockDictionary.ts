/**
 * Comprehensive Indian Stock & Index Dictionary
 * Maps aliases, abbreviations, slang, and common misspellings to canonical NSE symbols.
 *
 * Usage:
 *   resolveStockFromPrompt("tata") → [TATASTEEL, TATAMOTORS, TATAPOWER, ...]
 *   resolveStockFromPrompt("bnf") → [BANKNIFTY]
 */

import { getUsInstrument, resolveUsTickersFromPrompt } from './us-market-instruments';

export interface StockEntry {
  symbol: string;
  name: string;
  aliases: string[];
  sector?: string;
  exchange: 'NSE' | 'NFO' | 'BSE' | 'MCX' | 'BINANCE' | 'DELTA_EXCHANGE' | 'BYBIT' | 'NASDAQ' | 'NYSE' | 'AMEX' | 'CBOE' | 'CME';
  assetClass: 'INDEX' | 'EQUITY' | 'FUTURES' | 'INDEX_FUTURES' | 'INDEX_OPTIONS' | 'COMMODITY' | 'CRYPTO' | 'ETF';
}

// ═══════════════════════════════════════════════════════════════════════════════
// INDICES & INDEX DERIVATIVES
// ═══════════════════════════════════════════════════════════════════════════════

const INDICES: StockEntry[] = [
  { symbol: 'NIFTY50', name: 'Nifty 50', aliases: ['nifty', 'nf', 'n50', 'nifty50', 'nifty 50', 'cnx nifty', 'index', 'nifty fut', 'nifty future', 'nifty opt'], exchange: 'NFO', assetClass: 'INDEX', sector: 'Index' },
  { symbol: 'BANKNIFTY', name: 'Bank Nifty', aliases: ['banknifty', 'bank nifty', 'bnf', 'bfn', 'bnifty', 'bank n', 'bn', 'bankn', 'bank fut', 'bank futures', 'bnf fut', 'bnf future', 'bfn fut', 'bfn future', 'niftybank', 'nifty bank', 'bank index', 'bank'], exchange: 'NFO', assetClass: 'INDEX', sector: 'Index' },
  { symbol: 'FINNIFTY', name: 'Fin Nifty', aliases: ['finnifty', 'fin nifty', 'fnf', 'ffn', 'fin n', 'financial nifty', 'nifty financial', 'finnifty fut', 'fnf fut'], exchange: 'NFO', assetClass: 'INDEX', sector: 'Index' },
  { symbol: 'MIDCPNIFTY', name: 'Midcap Nifty', aliases: ['midcpnifty', 'midcap nifty', 'mcn', 'midcap n', 'midcap', 'nifty midcap', 'midcpnifty fut'], exchange: 'NFO', assetClass: 'INDEX', sector: 'Index' },
  { symbol: 'SENSEX', name: 'BSE Sensex', aliases: ['sensex', 'bse30', 'bse', 'bse sensex', 's&p bse', 'sensex fut'], exchange: 'BSE', assetClass: 'INDEX', sector: 'Index' },
  { symbol: 'NIFTY500', name: 'Nifty 500', aliases: ['nifty500', 'nifty 500', 'n500', 'nifty broad'], exchange: 'NSE', assetClass: 'INDEX', sector: 'Index' },
  { symbol: 'NIFTYIT', name: 'Nifty IT', aliases: ['niftyit', 'nifty it', 'it index', 'tech index'], exchange: 'NSE', assetClass: 'INDEX', sector: 'Index' },
  { symbol: 'NIFTYBANK', name: 'Nifty Bank', aliases: ['niftybank', 'nifty bank'], exchange: 'NSE', assetClass: 'INDEX', sector: 'Index' },
];

// ═══════════════════════════════════════════════════════════════════════════════
// NIFTY 50 STOCKS
// ═══════════════════════════════════════════════════════════════════════════════

const NIFTY50: StockEntry[] = [
  { symbol: 'RELIANCE', name: 'Reliance Industries', aliases: ['reliance', 'ril', 'rel', 'reliance industries', 'jio', 'mukesh'], sector: 'Oil & Gas', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'TCS', name: 'Tata Consultancy Services', aliases: ['tcs', 'tata consultancy', 'tata cs'], sector: 'IT', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'HDFCBANK', name: 'HDFC Bank', aliases: ['hdfcbank', 'hdfc bank', 'hdfc', 'hdb'], sector: 'Banking', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'INFY', name: 'Infosys', aliases: ['infy', 'infosys', 'info'], sector: 'IT', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ICICIBANK', name: 'ICICI Bank', aliases: ['icicibank', 'icici bank', 'icici', 'icicib'], sector: 'Banking', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'HINDUNILVR', name: 'Hindustan Unilever', aliases: ['hindunilvr', 'hul', 'hindustan unilever', 'unilever', 'lever'], sector: 'FMCG', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'BHARTIARTL', name: 'Bharti Airtel', aliases: ['bhartiartl', 'airtel', 'bharti', 'bharti airtel'], sector: 'Telecom', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ITC', name: 'ITC Limited', aliases: ['itc', 'itc limited'], sector: 'FMCG', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SBIN', name: 'State Bank of India', aliases: ['sbin', 'sbi', 'state bank', 'statebank'], sector: 'Banking', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'KOTAKBANK', name: 'Kotak Mahindra Bank', aliases: ['kotakbank', 'kotak', 'kotak bank', 'kotak mahindra', 'kmb'], sector: 'Banking', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'LT', name: 'Larsen & Toubro', aliases: ['lt', 'larsen', 'l&t', 'larsen toubro', 'lnt'], sector: 'Infrastructure', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'AXISBANK', name: 'Axis Bank', aliases: ['axisbank', 'axis bank', 'axis', 'axisb'], sector: 'Banking', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'BAJFINANCE', name: 'Bajaj Finance', aliases: ['bajfinance', 'bajaj finance', 'bajfin', 'bajaj fin', 'bf'], sector: 'NBFC', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'BAJFINSV', name: 'Bajaj Finserv', aliases: ['bajfinsv', 'bajaj finserv', 'bajajfinsv', 'bajfinserv'], sector: 'NBFC', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ASIANPAINT', name: 'Asian Paints', aliases: ['asianpaint', 'asian paints', 'asian paint', 'ap'], sector: 'Consumer', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'MARUTI', name: 'Maruti Suzuki', aliases: ['maruti', 'maruti suzuki', 'msil', 'marutisuzuki'], sector: 'Automobile', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'TITAN', name: 'Titan Company', aliases: ['titan', 'titan company', 'tanishq'], sector: 'Consumer', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SUNPHARMA', name: 'Sun Pharmaceutical', aliases: ['sunpharma', 'sun pharma', 'sun pharmaceutical', 'sun'], sector: 'Pharma', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'WIPRO', name: 'Wipro', aliases: ['wipro'], sector: 'IT', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'HCLTECH', name: 'HCL Technologies', aliases: ['hcltech', 'hcl tech', 'hcl', 'hcl technologies'], sector: 'IT', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'TATAMOTORS', name: 'Tata Motors', aliases: ['tatamotors', 'tata motors', 'tatamoto', 'tamo'], sector: 'Automobile', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'TATASTEEL', name: 'Tata Steel', aliases: ['tatasteel', 'tata steel', 'tisco'], sector: 'Metals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'POWERGRID', name: 'Power Grid Corp', aliases: ['powergrid', 'power grid', 'pgcil', 'powergrid corp'], sector: 'Power', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'NTPC', name: 'NTPC Limited', aliases: ['ntpc', 'ntpc limited'], sector: 'Power', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ULTRACEMCO', name: 'UltraTech Cement', aliases: ['ultracemco', 'ultratech', 'ultratech cement', 'utc'], sector: 'Cement', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'NESTLEIND', name: 'Nestle India', aliases: ['nestleind', 'nestle', 'nestle india', 'maggi'], sector: 'FMCG', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'TECHM', name: 'Tech Mahindra', aliases: ['techm', 'tech mahindra', 'techmahindra', 'tech m'], sector: 'IT', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ONGC', name: 'Oil & Natural Gas Corp', aliases: ['ongc', 'oil india', 'oil natural gas'], sector: 'Oil & Gas', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'INDUSINDBK', name: 'IndusInd Bank', aliases: ['indusindbk', 'indusind', 'indusind bank', 'iib'], sector: 'Banking', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ADANIENT', name: 'Adani Enterprises', aliases: ['adanient', 'adani enterprises', 'adani ent', 'adani'], sector: 'Conglomerate', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ADANIPORTS', name: 'Adani Ports', aliases: ['adaniports', 'adani ports', 'apsez', 'adani port'], sector: 'Infrastructure', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'COALINDIA', name: 'Coal India', aliases: ['coalindia', 'coal india', 'cil', 'coal'], sector: 'Mining', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'GRASIM', name: 'Grasim Industries', aliases: ['grasim', 'grasim industries'], sector: 'Cement', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'DIVISLAB', name: 'Divis Laboratories', aliases: ['divislab', 'divis', 'divis lab', 'divi'], sector: 'Pharma', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'DRREDDY', name: "Dr Reddy's Laboratories", aliases: ['drreddy', 'dr reddy', 'drl', 'dr reddys'], sector: 'Pharma', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'CIPLA', name: 'Cipla', aliases: ['cipla'], sector: 'Pharma', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'EICHERMOT', name: 'Eicher Motors', aliases: ['eichermot', 'eicher', 'eicher motors', 'royal enfield', 'enfield', 're'], sector: 'Automobile', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'APOLLOHOSP', name: 'Apollo Hospitals', aliases: ['apollohosp', 'apollo', 'apollo hospitals', 'apollo hosp'], sector: 'Healthcare', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'HEROMOTOCO', name: 'Hero MotoCorp', aliases: ['heromotoco', 'hero', 'hero motocorp', 'hero moto', 'hmcl'], sector: 'Automobile', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'BAJAJ-AUTO', name: 'Bajaj Auto', aliases: ['bajaj-auto', 'bajaj auto', 'bajaj', 'bajajauto'], sector: 'Automobile', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'BRITANNIA', name: 'Britannia Industries', aliases: ['britannia', 'brit', 'britannia industries'], sector: 'FMCG', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'JSWSTEEL', name: 'JSW Steel', aliases: ['jswsteel', 'jsw steel', 'jsw', 'jindal steel'], sector: 'Metals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'M&M', name: 'Mahindra & Mahindra', aliases: ['m&m', 'mahindra', 'mm', 'mnm', 'mahindra mahindra', 'thar'], sector: 'Automobile', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'TATACONSUM', name: 'Tata Consumer Products', aliases: ['tataconsum', 'tata consumer', 'tcpl', 'tata tea'], sector: 'FMCG', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'HINDALCO', name: 'Hindalco Industries', aliases: ['hindalco', 'hind aluminium', 'novelis'], sector: 'Metals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SBILIFE', name: 'SBI Life Insurance', aliases: ['sbilife', 'sbi life', 'sbi life insurance'], sector: 'Insurance', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'HDFCLIFE', name: 'HDFC Life Insurance', aliases: ['hdfclife', 'hdfc life', 'hdfc life insurance'], sector: 'Insurance', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'BPCL', name: 'Bharat Petroleum', aliases: ['bpcl', 'bharat petroleum', 'bharat petro'], sector: 'Oil & Gas', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'UPL', name: 'UPL Limited', aliases: ['upl', 'upl limited'], sector: 'Chemicals', exchange: 'NSE', assetClass: 'EQUITY' },
];

// ═══════════════════════════════════════════════════════════════════════════════
// EXTENDED NIFTY NEXT 50 + NIFTY 200 (frequently traded)
// ═══════════════════════════════════════════════════════════════════════════════

const NIFTY_EXTENDED: StockEntry[] = [
  { symbol: 'TATAPOWER', name: 'Tata Power', aliases: ['tatapower', 'tata power', 'tpwr'], sector: 'Power', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'TATAELXSI', name: 'Tata Elxsi', aliases: ['tataelxsi', 'tata elxsi', 'elxsi'], sector: 'IT', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'TATACOMM', name: 'Tata Communications', aliases: ['tatacomm', 'tata communications', 'tata comm'], sector: 'Telecom', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'TATACHEM', name: 'Tata Chemicals', aliases: ['tatachem', 'tata chemicals', 'tata chem'], sector: 'Chemicals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ZOMATO', name: 'Zomato', aliases: ['zomato', 'zom'], sector: 'Internet', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'PAYTM', name: 'One97 Communications', aliases: ['paytm', 'one97', 'paytm money'], sector: 'Fintech', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'DMART', name: 'Avenue Supermarts', aliases: ['dmart', 'avenue supermarts', 'avenue'], sector: 'Retail', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'PIDILITIND', name: 'Pidilite Industries', aliases: ['pidilitind', 'pidilite', 'fevicol'], sector: 'Chemicals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SIEMENS', name: 'Siemens', aliases: ['siemens'], sector: 'Capital Goods', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'HAVELLS', name: 'Havells India', aliases: ['havells', 'havells india'], sector: 'Consumer', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'DABUR', name: 'Dabur India', aliases: ['dabur', 'dabur india'], sector: 'FMCG', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'GODREJCP', name: 'Godrej Consumer', aliases: ['godrejcp', 'godrej', 'godrej consumer'], sector: 'FMCG', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'MARICO', name: 'Marico', aliases: ['marico', 'parachute'], sector: 'FMCG', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'BERGEPAINT', name: 'Berger Paints', aliases: ['bergepaint', 'berger', 'berger paints'], sector: 'Consumer', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'COLPAL', name: 'Colgate-Palmolive', aliases: ['colpal', 'colgate', 'colgate palmolive'], sector: 'FMCG', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'BIOCON', name: 'Biocon', aliases: ['biocon'], sector: 'Pharma', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'LUPIN', name: 'Lupin', aliases: ['lupin'], sector: 'Pharma', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'AUROPHARMA', name: 'Aurobindo Pharma', aliases: ['auropharma', 'aurobindo', 'aurobindo pharma'], sector: 'Pharma', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'TORNTPHARM', name: 'Torrent Pharma', aliases: ['torntpharm', 'torrent pharma', 'torrent'], sector: 'Pharma', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'IDFCFIRSTB', name: 'IDFC First Bank', aliases: ['idfcfirstb', 'idfc first', 'idfc first bank', 'idfc', 'idfcb'], sector: 'Banking', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'BANDHANBNK', name: 'Bandhan Bank', aliases: ['bandhanbnk', 'bandhan', 'bandhan bank'], sector: 'Banking', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'FEDERALBNK', name: 'Federal Bank', aliases: ['federalbnk', 'federal bank', 'federal', 'fedb'], sector: 'Banking', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'PNB', name: 'Punjab National Bank', aliases: ['pnb', 'punjab national', 'punjab national bank'], sector: 'Banking', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'BANKBARODA', name: 'Bank of Baroda', aliases: ['bankbaroda', 'bank of baroda', 'bob', 'baroda'], sector: 'Banking', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'CANBK', name: 'Canara Bank', aliases: ['canbk', 'canara', 'canara bank'], sector: 'Banking', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'VEDL', name: 'Vedanta', aliases: ['vedl', 'vedanta', 'vedanta limited'], sector: 'Mining', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'JINDALSTEL', name: 'Jindal Steel & Power', aliases: ['jindalstel', 'jindal steel power'], sector: 'Metals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SAIL', name: 'Steel Authority of India', aliases: ['sail', 'steel authority'], sector: 'Metals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'NMDC', name: 'NMDC', aliases: ['nmdc'], sector: 'Mining', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'HAL', name: 'Hindustan Aeronautics', aliases: ['hal', 'hindustan aeronautics', 'hal limited'], sector: 'Defence', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'BEL', name: 'Bharat Electronics', aliases: ['bel', 'bharat electronics'], sector: 'Defence', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'BHEL', name: 'Bharat Heavy Electricals', aliases: ['bhel', 'bharat heavy'], sector: 'Capital Goods', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'IOC', name: 'Indian Oil Corporation', aliases: ['ioc', 'indian oil', 'indianoil'], sector: 'Oil & Gas', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'GAIL', name: 'GAIL India', aliases: ['gail', 'gail india'], sector: 'Oil & Gas', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'IRCTC', name: 'IRCTC', aliases: ['irctc', 'railway catering'], sector: 'Tourism', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'IRFC', name: 'Indian Railway Finance', aliases: ['irfc', 'railway finance'], sector: 'NBFC', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'RECLTD', name: 'REC Limited', aliases: ['recltd', 'rec', 'rec limited'], sector: 'NBFC', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'PFC', name: 'Power Finance Corp', aliases: ['pfc', 'power finance'], sector: 'NBFC', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'MUTHOOTFIN', name: 'Muthoot Finance', aliases: ['muthootfin', 'muthoot', 'muthoot finance'], sector: 'NBFC', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'CHOLAFIN', name: 'Cholamandalam Finance', aliases: ['cholafin', 'chola', 'cholamandalam'], sector: 'NBFC', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SHRIRAMFIN', name: 'Shriram Finance', aliases: ['shriramfin', 'shriram', 'shriram finance'], sector: 'NBFC', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'MANAPPURAM', name: 'Manappuram Finance', aliases: ['manappuram', 'manappuram finance'], sector: 'NBFC', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'LICHSGFIN', name: 'LIC Housing Finance', aliases: ['lichsgfin', 'lic housing', 'lic hfl'], sector: 'NBFC', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'LICI', name: 'Life Insurance Corporation', aliases: ['lici', 'lic', 'life insurance'], sector: 'Insurance', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'NYKAA', name: 'FSN E-Commerce (Nykaa)', aliases: ['nykaa', 'fsn', 'nyka'], sector: 'Internet', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'POLICYBZR', name: 'PB Fintech (PolicyBazaar)', aliases: ['policybzr', 'policybazaar', 'policy bazaar', 'pbfintech'], sector: 'Fintech', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ADANIGREEN', name: 'Adani Green Energy', aliases: ['adanigreen', 'adani green', 'agel'], sector: 'Power', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ADANIPOWER', name: 'Adani Power', aliases: ['adanipower', 'adani power'], sector: 'Power', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ATGL', name: 'Adani Total Gas', aliases: ['atgl', 'adani gas', 'adani total gas'], sector: 'Oil & Gas', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'AWL', name: 'Adani Wilmar', aliases: ['awl', 'adani wilmar', 'fortune'], sector: 'FMCG', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'DLF', name: 'DLF', aliases: ['dlf'], sector: 'Real Estate', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'GODREJPROP', name: 'Godrej Properties', aliases: ['godrejprop', 'godrej properties', 'godrej prop'], sector: 'Real Estate', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'OBEROIRLTY', name: 'Oberoi Realty', aliases: ['oberoirlty', 'oberoi', 'oberoi realty'], sector: 'Real Estate', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'LODHA', name: 'Macrotech Developers (Lodha)', aliases: ['lodha', 'macrotech', 'lodha group'], sector: 'Real Estate', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'JUBLFOOD', name: 'Jubilant Foodworks', aliases: ['jublfood', 'jubilant', 'dominos', "domino's", 'jubilant food'], sector: 'Consumer', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'TRENT', name: 'Trent', aliases: ['trent', 'westside', 'zudio'], sector: 'Retail', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'PAGEIND', name: 'Page Industries', aliases: ['pageind', 'page', 'page industries', 'jockey'], sector: 'Consumer', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'DIXON', name: 'Dixon Technologies', aliases: ['dixon', 'dixon tech', 'dixon technologies'], sector: 'Electronics', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'MPHASIS', name: 'Mphasis', aliases: ['mphasis'], sector: 'IT', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'LTIM', name: 'LTIMindtree', aliases: ['ltim', 'ltimindtree', 'mindtree', 'lti'], sector: 'IT', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'PERSISTENT', name: 'Persistent Systems', aliases: ['persistent', 'persistent systems', 'psys'], sector: 'IT', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'COFORGE', name: 'Coforge', aliases: ['coforge', 'niit tech'], sector: 'IT', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'INDIGO', name: 'InterGlobe Aviation (IndiGo)', aliases: ['indigo', 'interglobe', 'indigo airline'], sector: 'Aviation', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'MAXHEALTH', name: 'Max Healthcare', aliases: ['maxhealth', 'max healthcare', 'max health', 'max hospital'], sector: 'Healthcare', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'FORTIS', name: 'Fortis Healthcare', aliases: ['fortis', 'fortis healthcare'], sector: 'Healthcare', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'LAURUSLABS', name: 'Laurus Labs', aliases: ['lauruslabs', 'laurus', 'laurus labs'], sector: 'Pharma', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SYNGENE', name: 'Syngene International', aliases: ['syngene', 'syngene international'], sector: 'Pharma', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ABBOTINDIA', name: 'Abbott India', aliases: ['abbotindia', 'abbott', 'abbott india'], sector: 'Pharma', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'MOTHERSON', name: 'Samvardhana Motherson', aliases: ['motherson', 'samvardhana', 'motherson sumi', 'mssl'], sector: 'Auto Ancillary', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'BOSCHLTD', name: 'Bosch', aliases: ['boschltd', 'bosch', 'bosch limited'], sector: 'Auto Ancillary', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'MFSL', name: 'Max Financial Services', aliases: ['mfsl', 'max financial', 'max life'], sector: 'Insurance', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ICICIPRULI', name: 'ICICI Pru Life', aliases: ['icicipruli', 'icici pru', 'icici prudential life', 'icici pru life'], sector: 'Insurance', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ICICIGI', name: 'ICICI Lombard', aliases: ['icicigi', 'icici lombard', 'icici general'], sector: 'Insurance', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'CUMMINSIND', name: 'Cummins India', aliases: ['cumminsind', 'cummins', 'cummins india'], sector: 'Capital Goods', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ABB', name: 'ABB India', aliases: ['abb', 'abb india'], sector: 'Capital Goods', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'CGPOWER', name: 'CG Power & Industrial', aliases: ['cgpower', 'cg power', 'crompton greaves power'], sector: 'Capital Goods', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'VOLTAS', name: 'Voltas', aliases: ['voltas', 'tata voltas'], sector: 'Consumer', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'POLYCAB', name: 'Polycab India', aliases: ['polycab', 'polycab india'], sector: 'Capital Goods', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ASTRAL', name: 'Astral', aliases: ['astral', 'astral limited', 'astral pipes'], sector: 'Building Materials', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'AMBUJACEM', name: 'Ambuja Cements', aliases: ['ambujacem', 'ambuja', 'ambuja cements'], sector: 'Cement', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ACC', name: 'ACC Cement', aliases: ['acc', 'acc cement', 'acc limited'], sector: 'Cement', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SHREECEM', name: 'Shree Cement', aliases: ['shreecem', 'shree cement'], sector: 'Cement', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'HINDPETRO', name: 'Hindustan Petroleum', aliases: ['hindpetro', 'hpcl', 'hindustan petroleum'], sector: 'Oil & Gas', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'PETRONET', name: 'Petronet LNG', aliases: ['petronet', 'petronet lng', 'plng'], sector: 'Oil & Gas', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'IDEA', name: 'Vodafone Idea', aliases: ['idea', 'vodafone idea', 'vi', 'voda idea'], sector: 'Telecom', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'JIOFINANCE', name: 'Jio Financial Services', aliases: ['jiofinance', 'jio financial', 'jio fin', 'jiofin', 'jfs'], sector: 'NBFC', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SOLARINDS', name: 'Solar Industries', aliases: ['solarinds', 'solar industries', 'solar'], sector: 'Defence', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'MAZAGON', name: 'Mazagon Dock', aliases: ['mazagon', 'mazagon dock', 'mdl'], sector: 'Defence', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'COCHINSHIP', name: 'Cochin Shipyard', aliases: ['cochinship', 'cochin shipyard', 'cochin ship'], sector: 'Defence', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'NHPC', name: 'NHPC', aliases: ['nhpc'], sector: 'Power', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SJVN', name: 'SJVN', aliases: ['sjvn'], sector: 'Power', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'TATATECH', name: 'Tata Technologies', aliases: ['tatatech', 'tata technologies', 'tata tech'], sector: 'IT', exchange: 'NSE', assetClass: 'EQUITY' },
];

// ═══════════════════════════════════════════════════════════════════════════════
// NIFTY MIDCAP 150
// ═══════════════════════════════════════════════════════════════════════════════

const NIFTY_MIDCAP: StockEntry[] = [
  { symbol: 'ALKEM', name: 'Alkem Laboratories', aliases: ['alkem', 'alkem labs', 'alkem laboratories'], sector: 'Pharma', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ABCAPITAL', name: 'Aditya Birla Capital', aliases: ['abcapital', 'aditya birla capital', 'ab capital', 'birla capital'], sector: 'NBFC', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ABFRL', name: 'Aditya Birla Fashion & Retail', aliases: ['abfrl', 'aditya birla fashion', 'pantaloons', 'ab fashion'], sector: 'Retail', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ANGELONE', name: 'Angel One', aliases: ['angelone', 'angel one', 'angel broking', 'angel'], sector: 'Broking', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ATUL', name: 'Atul Limited', aliases: ['atul', 'atul limited', 'atul ltd'], sector: 'Chemicals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'AUBANK', name: 'AU Small Finance Bank', aliases: ['aubank', 'au bank', 'au small finance', 'au sfb'], sector: 'Banking', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'BAJAJHLDNG', name: 'Bajaj Holdings', aliases: ['bajajhldng', 'bajaj holdings'], sector: 'NBFC', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'BALKRISIND', name: 'Balkrishna Industries', aliases: ['balkrisind', 'bkt', 'balkrishna', 'bkt tyres'], sector: 'Auto Ancillary', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'BATAINDIA', name: 'Bata India', aliases: ['bataindia', 'bata', 'bata india'], sector: 'Consumer', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'BBTC', name: 'Bombay Burmah Trading', aliases: ['bbtc', 'bombay burmah'], sector: 'Conglomerate', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'BHARATFORG', name: 'Bharat Forge', aliases: ['bharatforg', 'bharat forge', 'bfl'], sector: 'Auto Ancillary', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'CAMS', name: 'Computer Age Management Services', aliases: ['cams', 'cams ltd'], sector: 'Fintech', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'CANFINHOME', name: 'Can Fin Homes', aliases: ['canfinhome', 'can fin homes', 'canfin'], sector: 'NBFC', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'CARBORUNIV', name: 'Carborundum Universal', aliases: ['carboruniv', 'cumi', 'carborundum'], sector: 'Capital Goods', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'CASTROLIND', name: 'Castrol India', aliases: ['castrolind', 'castrol', 'castrol india'], sector: 'Oil & Gas', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'CDSL', name: 'CDSL', aliases: ['cdsl', 'central depository'], sector: 'Fintech', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'CHALET', name: 'Chalet Hotels', aliases: ['chalet', 'chalet hotels'], sector: 'Hotels', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'CONCOR', name: 'Container Corp of India', aliases: ['concor', 'container corp', 'container corporation'], sector: 'Logistics', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'CROMPTON', name: 'Crompton Greaves Consumer', aliases: ['crompton', 'crompton greaves consumer', 'cg consumer'], sector: 'Consumer', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'CUB', name: 'City Union Bank', aliases: ['cub', 'city union bank', 'cityunion'], sector: 'Banking', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'DEEPAKNTR', name: 'Deepak Nitrite', aliases: ['deepakntr', 'deepak nitrite', 'deepak ntr'], sector: 'Chemicals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'DELHIVERY', name: 'Delhivery', aliases: ['delhivery'], sector: 'Logistics', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ELGIEQUIP', name: 'Elgi Equipments', aliases: ['elgiequip', 'elgi', 'elgi equipments'], sector: 'Capital Goods', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'EMAMILTD', name: 'Emami', aliases: ['emamiltd', 'emami', 'emami limited'], sector: 'FMCG', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ENDURANCE', name: 'Endurance Technologies', aliases: ['endurance', 'endurance tech'], sector: 'Auto Ancillary', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'EQUITASBNK', name: 'Equitas Small Finance Bank', aliases: ['equitasbnk', 'equitas', 'equitas bank'], sector: 'Banking', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ESCORTS', name: 'Escorts Kubota', aliases: ['escorts', 'escorts kubota', 'escorts tractor'], sector: 'Automobile', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'FINEORG', name: 'Fine Organic Industries', aliases: ['fineorg', 'fine organic'], sector: 'Chemicals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'FLUOROCHEM', name: 'Gujarat Fluorochemicals', aliases: ['fluorochem', 'gujarat fluoro', 'gfl'], sector: 'Chemicals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'GLAND', name: 'Gland Pharma', aliases: ['gland', 'gland pharma'], sector: 'Pharma', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'GLAXO', name: 'GlaxoSmithKline Pharma', aliases: ['glaxo', 'gsk', 'glaxo pharma', 'gsk pharma'], sector: 'Pharma', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'GMRAIRPORT', name: 'GMR Airports Infrastructure', aliases: ['gmrairport', 'gmr airports', 'gmr'], sector: 'Infrastructure', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'GNFC', name: 'GNFC', aliases: ['gnfc', 'gujarat narmada'], sector: 'Chemicals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'GODREJIND', name: 'Godrej Industries', aliases: ['godrejind', 'godrej industries'], sector: 'Conglomerate', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'GRINDWELL', name: 'Grindwell Norton', aliases: ['grindwell', 'grindwell norton', 'saint gobain'], sector: 'Capital Goods', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'GSPL', name: 'Gujarat State Petronet', aliases: ['gspl', 'gujarat state petronet'], sector: 'Oil & Gas', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'HAPPSTMNDS', name: 'Happiest Minds', aliases: ['happstmnds', 'happiest minds', 'happiestminds'], sector: 'IT', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'HDFCAMC', name: 'HDFC AMC', aliases: ['hdfcamc', 'hdfc amc', 'hdfc mutual fund'], sector: 'AMC', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'HONAUT', name: 'Honeywell Automation', aliases: ['honaut', 'honeywell', 'honeywell automation'], sector: 'Capital Goods', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'IEX', name: 'Indian Energy Exchange', aliases: ['iex', 'indian energy exchange'], sector: 'Power', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'IIFL', name: 'IIFL Finance', aliases: ['iifl', 'iifl finance', 'iifl securities'], sector: 'NBFC', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'INDIANB', name: 'Indian Bank', aliases: ['indianb', 'indian bank'], sector: 'Banking', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'INDIAMART', name: 'IndiaMART', aliases: ['indiamart', 'india mart', 'indiamartinter'], sector: 'Internet', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'INDUSTOWER', name: 'Indus Towers', aliases: ['industower', 'indus towers', 'bharti infratel'], sector: 'Telecom', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ISEC', name: 'ICICI Securities', aliases: ['isec', 'icici securities', 'icicisec'], sector: 'Broking', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'JKCEMENT', name: 'JK Cement', aliases: ['jkcement', 'jk cement'], sector: 'Cement', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'JSPL', name: 'Jindal Steel & Power', aliases: ['jspl', 'jindal power', 'jindal sp'], sector: 'Metals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'KAJARIACER', name: 'Kajaria Ceramics', aliases: ['kajariacer', 'kajaria', 'kajaria ceramics'], sector: 'Building Materials', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'KPITTECH', name: 'KPIT Technologies', aliases: ['kpittech', 'kpit', 'kpit tech'], sector: 'IT', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'LALPATHLAB', name: 'Dr Lal PathLabs', aliases: ['lalpathlab', 'dr lal', 'lal path labs', 'lalpathlab'], sector: 'Healthcare', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'LAXMIMACH', name: 'Lakshmi Machine Works', aliases: ['laxmimach', 'lmw', 'lakshmi machine'], sector: 'Capital Goods', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'LTTS', name: 'L&T Technology Services', aliases: ['ltts', 'l&t tech', 'l&t technology services', 'lnt tech'], sector: 'IT', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'METROPOLIS', name: 'Metropolis Healthcare', aliases: ['metropolis', 'metropolis healthcare'], sector: 'Healthcare', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'MIDHANI', name: 'Mishra Dhatu Nigam', aliases: ['midhani', 'mishra dhatu'], sector: 'Defence', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'MRPL', name: 'MRPL', aliases: ['mrpl', 'mangalore refinery'], sector: 'Oil & Gas', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'NATCOPHARM', name: 'Natco Pharma', aliases: ['natcopharm', 'natco', 'natco pharma'], sector: 'Pharma', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'NBCC', name: 'NBCC India', aliases: ['nbcc', 'nbcc india'], sector: 'Real Estate', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'NCC', name: 'NCC Limited', aliases: ['ncc', 'ncc limited', 'nagarjuna construction'], sector: 'Infrastructure', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'NLCINDIA', name: 'NLC India', aliases: ['nlcindia', 'nlc india', 'nlc'], sector: 'Power', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'NSLNISP', name: 'NMDC Steel', aliases: ['nslnisp', 'nmdc steel'], sector: 'Metals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'OIL', name: 'Oil India', aliases: ['oil', 'oil india', 'oilindia'], sector: 'Oil & Gas', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'OLECTRA', name: 'Olectra Greentech', aliases: ['olectra', 'olectra greentech', 'ev bus'], sector: 'Automobile', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ORIENTELEC', name: 'Orient Electric', aliases: ['orientelec', 'orient electric'], sector: 'Consumer', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'PATANJALI', name: 'Patanjali Foods', aliases: ['patanjali', 'patanjali foods', 'baba ramdev'], sector: 'FMCG', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'PFIZER', name: 'Pfizer India', aliases: ['pfizer', 'pfizer india'], sector: 'Pharma', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'PHOENIXLTD', name: 'Phoenix Mills', aliases: ['phoenixltd', 'phoenix', 'phoenix mills', 'pm retail'], sector: 'Real Estate', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'PRESTIGE', name: 'Prestige Estates', aliases: ['prestige', 'prestige estates', 'prestige group'], sector: 'Real Estate', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'PRINCEPIPE', name: 'Prince Pipes', aliases: ['princepipe', 'prince pipes', 'prince pipe'], sector: 'Building Materials', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'PVRINOX', name: 'PVR Inox', aliases: ['pvrinox', 'pvr', 'inox', 'pvr inox', 'multiplex'], sector: 'Entertainment', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'RADICO', name: 'Radico Khaitan', aliases: ['radico', 'radico khaitan', 'rampur whisky'], sector: 'FMCG', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'RAINBOW', name: 'Rainbow Childrens Medicare', aliases: ['rainbow', 'rainbow children', 'rainbow medicare'], sector: 'Healthcare', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'RAJESHEXPO', name: 'Rajesh Exports', aliases: ['rajeshexpo', 'rajesh exports', 'rajesh expo'], sector: 'Consumer', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'RAMCOCEM', name: 'Ramco Cements', aliases: ['ramcocem', 'ramco cement', 'ramco cements'], sector: 'Cement', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'RKFORGE', name: 'Ramkrishna Forgings', aliases: ['rkforge', 'ramkrishna forgings', 'rkf'], sector: 'Auto Ancillary', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ROUTE', name: 'Route Mobile', aliases: ['route', 'route mobile'], sector: 'IT', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SAFARI', name: 'Safari Industries', aliases: ['safari', 'safari industries', 'safari luggage'], sector: 'Consumer', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SCHAEFFLER', name: 'Schaeffler India', aliases: ['schaeffler', 'schaeffler india', 'fag'], sector: 'Auto Ancillary', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SONATSOFTW', name: 'Sonata Software', aliases: ['sonatsoftw', 'sonata', 'sonata software'], sector: 'IT', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'STAR', name: 'Star Health Insurance', aliases: ['star', 'star health', 'star health insurance'], sector: 'Insurance', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SUNDARMFIN', name: 'Sundaram Finance', aliases: ['sundarmfin', 'sundaram finance', 'sundaram'], sector: 'NBFC', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SUPREMEIND', name: 'Supreme Industries', aliases: ['supremeind', 'supreme industries', 'supreme pipes'], sector: 'Building Materials', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SUVENPHAR', name: 'Suven Pharmaceuticals', aliases: ['suvenphar', 'suven', 'suven pharma'], sector: 'Pharma', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SWSOLAR', name: 'Sterling & Wilson Solar', aliases: ['swsolar', 'sterling wilson solar', 'sw solar'], sector: 'Power', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'TATAINVEST', name: 'Tata Investment Corp', aliases: ['tatainvest', 'tata investment', 'tic'], sector: 'Finance', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'TEAMLEASE', name: 'TeamLease Services', aliases: ['teamlease', 'team lease', 'staffing'], sector: 'Services', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'THYROCARE', name: 'Thyrocare Technologies', aliases: ['thyrocare', 'thyrocare tech'], sector: 'Healthcare', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'TIMKEN', name: 'Timken India', aliases: ['timken', 'timken india'], sector: 'Auto Ancillary', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'TRIDENT', name: 'Trident', aliases: ['trident', 'trident limited', 'trident towel'], sector: 'Textiles', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'TRITURBINE', name: 'Triveni Turbine', aliases: ['triturbine', 'triveni turbine', 'triveni'], sector: 'Capital Goods', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'UFLEX', name: 'UFLEX', aliases: ['uflex', 'uflex limited'], sector: 'Packaging', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'UJJIVANSFB', name: 'Ujjivan Small Finance Bank', aliases: ['ujjivansfb', 'ujjivan', 'ujjivan sfb', 'ujjivan bank'], sector: 'Banking', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'UNIONBANK', name: 'Union Bank of India', aliases: ['unionbank', 'union bank', 'ubi'], sector: 'Banking', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'V2RETAIL', name: 'V2 Retail', aliases: ['v2retail', 'v2 retail'], sector: 'Retail', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'VGUARD', name: 'V-Guard Industries', aliases: ['vguard', 'v guard', 'v-guard'], sector: 'Consumer', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'VINATIORGA', name: 'Vinati Organics', aliases: ['vinatiorga', 'vinati', 'vinati organics'], sector: 'Chemicals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'WHIRLPOOL', name: 'Whirlpool of India', aliases: ['whirlpool', 'whirlpool india'], sector: 'Consumer', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'WOCKPHARMA', name: 'Wockhardt', aliases: ['wockpharma', 'wockhardt', 'wock'], sector: 'Pharma', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ZYDUSLIFE', name: 'Zydus Lifesciences', aliases: ['zyduslife', 'zydus', 'cadila', 'zydus cadila'], sector: 'Pharma', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'KFINTECH', name: 'KFin Technologies', aliases: ['kfintech', 'kfin', 'kfin technologies'], sector: 'Fintech', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'NUVAMA', name: 'Nuvama Wealth Management', aliases: ['nuvama', 'nuvama wealth', 'edelweiss wealth'], sector: 'Finance', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'DOMS', name: 'DOMS Industries', aliases: ['doms', 'doms industries', 'doms stationery'], sector: 'Consumer', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'CAMPUS', name: 'Campus Activewear', aliases: ['campus', 'campus activewear', 'campus shoes'], sector: 'Consumer', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'DEVYANI', name: 'Devyani International', aliases: ['devyani', 'devyani international', 'kfc india', 'pizza hut india'], sector: 'Consumer', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ETHOS', name: 'Ethos', aliases: ['ethos', 'ethos watches'], sector: 'Consumer', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'GLOBAL', name: 'Global Surfaces', aliases: ['global', 'global surfaces'], sector: 'Building Materials', exchange: 'NSE', assetClass: 'EQUITY' },
];

// ═══════════════════════════════════════════════════════════════════════════════
// NIFTY SMALLCAP 250 (key constituents)
// ═══════════════════════════════════════════════════════════════════════════════

const NIFTY_SMALLCAP: StockEntry[] = [
  { symbol: 'AAVAS', name: 'Aavas Financiers', aliases: ['aavas', 'aavas financiers'], sector: 'NBFC', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ACCELYA', name: 'Accelya Solutions', aliases: ['accelya', 'accelya solutions', 'kana software'], sector: 'IT', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'AIAENG', name: 'AIA Engineering', aliases: ['aiaeng', 'aia engineering', 'aia'], sector: 'Capital Goods', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'AKZOINDIA', name: 'Akzo Nobel India', aliases: ['akzoindia', 'akzo', 'dulux', 'ici paints'], sector: 'Consumer', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'APARINDS', name: 'Apar Industries', aliases: ['aparinds', 'apar', 'apar industries'], sector: 'Capital Goods', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ARVINDFASN', name: 'Arvind Fashions', aliases: ['arvindfasn', 'arvind fashions', 'us polo', 'arrow'], sector: 'Retail', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ASAHIINDIA', name: 'Asahi India Glass', aliases: ['asahiindia', 'asahi', 'asahi glass'], sector: 'Auto Ancillary', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ASHOKLEY', name: 'Ashok Leyland', aliases: ['ashokley', 'ashok leyland', 'hinduja'], sector: 'Automobile', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ASKDEMO', name: 'ASK Automotive', aliases: ['askdemo', 'ask automotive'], sector: 'Auto Ancillary', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'AVANTIFEED', name: 'Avanti Feeds', aliases: ['avantifeed', 'avanti feeds', 'avanti'], sector: 'Aquaculture', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'BAJAJCON', name: 'Bajaj Consumer Care', aliases: ['bajajcon', 'bajaj consumer', 'bajaj almond oil'], sector: 'FMCG', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'BALRAMCHIN', name: 'Balrampur Chini Mills', aliases: ['balramchin', 'balrampur chini', 'balrampur sugar'], sector: 'Sugar', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'BASF', name: 'BASF India', aliases: ['basf', 'basf india'], sector: 'Chemicals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'BAYERCROP', name: 'Bayer Cropscience', aliases: ['bayercrop', 'bayer', 'bayer crop', 'bayer india'], sector: 'Chemicals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'BLUESTARCO', name: 'Blue Star', aliases: ['bluestarco', 'blue star', 'bluestar'], sector: 'Consumer', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'BORORENEW', name: 'Borosil Renewables', aliases: ['bororenew', 'borosil renewables', 'borosil solar'], sector: 'Power', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'CCL', name: 'CCL Products', aliases: ['ccl', 'ccl products', 'continental coffee'], sector: 'FMCG', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'CENTURYPLY', name: 'Century Plyboards', aliases: ['centuryply', 'century ply', 'century plywood'], sector: 'Building Materials', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'CENTURYTEX', name: 'Century Textiles', aliases: ['centurytex', 'century textiles', 'century tex'], sector: 'Textiles', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'CLEAN', name: 'Clean Science & Technology', aliases: ['clean', 'clean science', 'clean science tech'], sector: 'Chemicals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'CLNINDIA', name: 'CLN India', aliases: ['clnindia'], sector: 'Finance', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'CPSEETF', name: 'CPSE ETF', aliases: ['cpseetf', 'cpse etf'], sector: 'ETF', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'CRAFTSMAN', name: 'Craftsman Automation', aliases: ['craftsman', 'craftsman automation'], sector: 'Auto Ancillary', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'DALBHARAT', name: 'Dalmia Bharat', aliases: ['dalbharat', 'dalmia', 'dalmia bharat', 'dalmia cement'], sector: 'Cement', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'DATAPATTNS', name: 'Data Patterns', aliases: ['datapattns', 'data patterns', 'dpil'], sector: 'Defence', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'DCB', name: 'DCB Bank', aliases: ['dcb', 'dcb bank', 'development credit bank'], sector: 'Banking', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'DCMSHRIRAM', name: 'DCM Shriram', aliases: ['dcmshriram', 'dcm shriram'], sector: 'Chemicals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'DREAMFOLKS', name: 'Dreamfolks Services', aliases: ['dreamfolks', 'dreamfolks services', 'lounge access'], sector: 'Services', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'EIDPARRY', name: 'EID Parry', aliases: ['eidparry', 'eid parry', 'parry sugar'], sector: 'Sugar', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ELECON', name: 'Elecon Engineering', aliases: ['elecon', 'elecon engineering'], sector: 'Capital Goods', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'EPL', name: 'EPL Limited', aliases: ['epl', 'epl limited', 'essel propack'], sector: 'Packaging', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'EXIDEIND', name: 'Exide Industries', aliases: ['exideind', 'exide', 'exide battery'], sector: 'Auto Ancillary', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'FIVESTAR', name: 'Five-Star Business Finance', aliases: ['fivestar', 'five star', 'five star finance'], sector: 'NBFC', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'FSL', name: 'Firstsource Solutions', aliases: ['fsl', 'firstsource', 'firstsource solutions'], sector: 'IT', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'GESHIP', name: 'Great Eastern Shipping', aliases: ['geship', 'great eastern shipping', 'ges'], sector: 'Shipping', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'GICRE', name: 'GIC Re', aliases: ['gicre', 'gic re', 'general insurance corp'], sector: 'Insurance', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'GPIL', name: 'Godawari Power & Ispat', aliases: ['gpil', 'godawari power', 'gpil india'], sector: 'Metals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'GREAVESCOT', name: 'Greaves Cotton', aliases: ['greavescot', 'greaves', 'greaves cotton'], sector: 'Capital Goods', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'GREENPANEL', name: 'Greenpanel Industries', aliases: ['greenpanel', 'greenpanel industries', 'mdf panel'], sector: 'Building Materials', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'GUJGASLTD', name: 'Gujarat Gas', aliases: ['gujgasltd', 'gujarat gas', 'ggl'], sector: 'Oil & Gas', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'HARSHA', name: 'Harsha Engineers', aliases: ['harsha', 'harsha engineers', 'harsha bearings'], sector: 'Auto Ancillary', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'HFCL', name: 'HFCL', aliases: ['hfcl', 'htl'], sector: 'Telecom', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'HIKAL', name: 'Hikal', aliases: ['hikal', 'hikal limited'], sector: 'Chemicals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'HLEGLAS', name: 'HLE Glascoat', aliases: ['hleglas', 'hle glascoat', 'hle'], sector: 'Capital Goods', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'IBREALEST', name: 'Indiabulls Real Estate', aliases: ['ibrealest', 'indiabulls real estate', 'ibrel'], sector: 'Real Estate', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ICIL', name: 'Indo Count Industries', aliases: ['icil', 'indo count', 'indo count industries'], sector: 'Textiles', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'IFCI', name: 'IFCI', aliases: ['ifci'], sector: 'NBFC', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'IFGLEXPOR', name: 'IFGL Refractories', aliases: ['ifglexpor', 'ifgl', 'ifgl refractories'], sector: 'Capital Goods', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'IGARASHI', name: 'Igarashi Motors', aliases: ['igarashi', 'igarashi motors'], sector: 'Auto Ancillary', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'INGERRAND', name: 'Ingersoll Rand India', aliases: ['ingerrand', 'ingersoll rand'], sector: 'Capital Goods', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'INOXWIND', name: 'Inox Wind', aliases: ['inoxwind', 'inox wind'], sector: 'Power', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'IOB', name: 'Indian Overseas Bank', aliases: ['iob', 'indian overseas bank'], sector: 'Banking', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ITI', name: 'ITI Limited', aliases: ['iti', 'iti limited'], sector: 'Telecom', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'JCHAC', name: 'Johnson Controls-Hitachi AC', aliases: ['jchac', 'hitachi ac', 'johnson controls hitachi'], sector: 'Consumer', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'JMB', name: 'JM Financial', aliases: ['jmb', 'jm financial'], sector: 'Finance', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'JYOTICNC', name: 'Jyoti CNC Automation', aliases: ['jyoticnc', 'jyoti cnc', 'cnc machines'], sector: 'Capital Goods', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'JYOTHYLAB', name: 'Jyothy Labs', aliases: ['jyothylab', 'jyothy', 'jyothy labs', 'ujala'], sector: 'FMCG', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'KALPATPOWR', name: 'Kalpataru Power Transmission', aliases: ['kalpatpowr', 'kalpataru', 'kalpataru power'], sector: 'Infrastructure', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'KIOCL', name: 'KIOCL', aliases: ['kiocl', 'kudremukh iron ore'], sector: 'Mining', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'KNRCON', name: 'KNR Constructions', aliases: ['knrcon', 'knr', 'knr constructions'], sector: 'Infrastructure', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'KRBL', name: 'KRBL', aliases: ['krbl', 'india gate rice'], sector: 'FMCG', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'KSCL', name: 'Kaveri Seed Company', aliases: ['kscl', 'kaveri seed', 'kaveri'], sector: 'Agriculture', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'MASFIN', name: 'MAS Financial Services', aliases: ['masfin', 'mas financial'], sector: 'NBFC', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'MASTEK', name: 'Mastek', aliases: ['mastek'], sector: 'IT', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'MEDANTA', name: 'Global Health (Medanta)', aliases: ['medanta', 'global health', 'medanta hospital'], sector: 'Healthcare', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'MEDICAMEQ', name: 'Medica Synergie', aliases: ['medicameq', 'medica'], sector: 'Healthcare', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'MINDACORP', name: 'Minda Corporation', aliases: ['mindacorp', 'minda corp', 'minda corporation'], sector: 'Auto Ancillary', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'MMTC', name: 'MMTC', aliases: ['mmtc', 'minerals metals trading'], sector: 'Trading', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'MTAR', name: 'MTAR Technologies', aliases: ['mtar', 'mtar technologies'], sector: 'Defence', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'NACLIND', name: 'NACL Industries', aliases: ['naclind', 'nacl', 'nagarjuna agro chemicals'], sector: 'Chemicals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'NAUKRI', name: 'Info Edge (Naukri)', aliases: ['naukri', 'info edge', 'infoedge', '99acres', 'jeevansathi'], sector: 'Internet', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'NETWORK18', name: 'Network18 Media', aliases: ['network18', 'network 18', 'cn18'], sector: 'Media', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'NIACL', name: 'New India Assurance', aliases: ['niacl', 'new india assurance', 'new india'], sector: 'Insurance', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'NUCLEUS', name: 'Nucleus Software', aliases: ['nucleus', 'nucleus software'], sector: 'IT', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'OMINFRA', name: 'OM Infra', aliases: ['ominfra', 'om infra'], sector: 'Infrastructure', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ORIENTREF', name: 'Orient Refractories', aliases: ['orientref', 'orient refractories'], sector: 'Capital Goods', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'PARAS', name: 'Paras Defence', aliases: ['paras', 'paras defence', 'paras space'], sector: 'Defence', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'PARADEEP', name: 'Paradeep Phosphates', aliases: ['paradeep', 'paradeep phosphates'], sector: 'Chemicals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'PCBL', name: 'PCBL', aliases: ['pcbl', 'phillips carbon'], sector: 'Chemicals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'PRISMJOHNS', name: 'Prism Johnson', aliases: ['prismjohns', 'prism johnson', 'rmc readymix'], sector: 'Cement', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'QUICKHEAL', name: 'Quick Heal Technologies', aliases: ['quickheal', 'quick heal', 'seqrite'], sector: 'IT', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'RATNAMANI', name: 'Ratnamani Metals', aliases: ['ratnamani', 'ratnamani metals', 'rml'], sector: 'Metals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'REDINGTON', name: 'Redington', aliases: ['redington', 'redington india'], sector: 'IT', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'RESPONIND', name: 'Responsive Industries', aliases: ['responind', 'responsive industries'], sector: 'Building Materials', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'RHFL', name: 'Reliance Home Finance', aliases: ['rhfl', 'reliance home finance'], sector: 'NBFC', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'RITES', name: 'RITES', aliases: ['rites', 'rites limited'], sector: 'Infrastructure', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ROSSARI', name: 'Rossari Biotech', aliases: ['rossari', 'rossari biotech'], sector: 'Chemicals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'RPOWER', name: 'Reliance Power', aliases: ['rpower', 'reliance power', 'adag power'], sector: 'Power', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'RUSHIL', name: 'Rushil Decor', aliases: ['rushil', 'rushil decor'], sector: 'Building Materials', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SCI', name: 'Shipping Corp of India', aliases: ['sci', 'shipping corp', 'shipping corporation'], sector: 'Shipping', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SEPC', name: 'SEPC', aliases: ['sepc', 'shriram epc'], sector: 'Infrastructure', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SHRIRAMCIT', name: 'Shriram City Union Finance', aliases: ['shriramcit', 'shriram city', 'shriram city union'], sector: 'NBFC', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SIGNATURE', name: 'Signature Global', aliases: ['signature', 'signature global'], sector: 'Real Estate', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SKIPPER', name: 'Skipper', aliases: ['skipper', 'skipper limited'], sector: 'Capital Goods', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SOLARA', name: 'Solara Active Pharma', aliases: ['solara', 'solara active pharma'], sector: 'Pharma', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SOUTHBANK', name: 'South Indian Bank', aliases: ['southbank', 'south indian bank', 'sib'], sector: 'Banking', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SPANDANA', name: 'Spandana Sphoorty', aliases: ['spandana', 'spandana sphoorty', 'ssfl'], sector: 'NBFC', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'STLTECH', name: 'Sterlite Technologies', aliases: ['stltech', 'sterlite', 'sterlite tech'], sector: 'Telecom', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'STYRENIX', name: 'Styrenix Performance Materials', aliases: ['styrenix', 'styrenix performance', 'abs plastic'], sector: 'Chemicals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SUNFLAG', name: 'Sunflag Iron & Steel', aliases: ['sunflag', 'sunflag iron', 'sunflag steel'], sector: 'Metals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SUPRAJIT', name: 'Suprajit Engineering', aliases: ['suprajit', 'suprajit engineering'], sector: 'Auto Ancillary', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SURYAROSNI', name: 'Surya Roshni', aliases: ['suryarosni', 'surya roshni', 'surya'], sector: 'Consumer', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'SWANENERGY', name: 'Swan Energy', aliases: ['swanenergy', 'swan energy'], sector: 'Textiles', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'TANLA', name: 'Tanla Platforms', aliases: ['tanla', 'tanla platforms', 'tanla solutions'], sector: 'IT', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'TBOTEK', name: 'TBO Tek', aliases: ['tbotek', 'tbo tek', 'travel boutique'], sector: 'IT', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'THOMASCOOK', name: 'Thomas Cook India', aliases: ['thomascook', 'thomas cook', 'thomas cook india'], sector: 'Travel', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'TORNTPOWER', name: 'Torrent Power', aliases: ['torntpower', 'torrent power'], sector: 'Power', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'TTKPRESTIG', name: 'TTK Prestige', aliases: ['ttkprestig', 'ttk prestige', 'prestige kitchen'], sector: 'Consumer', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'TV18BRDCST', name: 'TV18 Broadcast', aliases: ['tv18brdcst', 'tv18', 'cnbc tv18'], sector: 'Media', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'TVSSCS', name: 'TVS Supply Chain Solutions', aliases: ['tvsscs', 'tvs supply chain', 'tvs scs'], sector: 'Logistics', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'UCOBANK', name: 'UCO Bank', aliases: ['ucobank', 'uco bank'], sector: 'Banking', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'UTIAMC', name: 'UTI AMC', aliases: ['utiamc', 'uti amc', 'uti mutual fund', 'uti'], sector: 'AMC', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'VAIBHAVGBL', name: 'Vaibhav Global', aliases: ['vaibhavgbl', 'vaibhav global', 'shop lc'], sector: 'Retail', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'VBL', name: 'Varun Beverages', aliases: ['vbl', 'varun beverages', 'pepsi bottler'], sector: 'FMCG', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'VIPIND', name: 'VIP Industries', aliases: ['vipind', 'vip industries', 'vip luggage', 'skybags'], sector: 'Consumer', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'WELCORP', name: 'Welspun Corp', aliases: ['welcorp', 'welspun corp', 'wl'], sector: 'Metals', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'WELSPUNLIV', name: 'Welspun Living', aliases: ['welspunliv', 'welspun living', 'welspun home'], sector: 'Textiles', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'WESTLIFE', name: "Westlife Foodworld (McDonald's)", aliases: ['westlife', 'westlife foodworld', "mcdonald's india", 'mcdonalds india'], sector: 'Consumer', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'WONDERLA', name: 'Wonderla Holidays', aliases: ['wonderla', 'wonderla holidays', 'amusement park'], sector: 'Tourism', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'YATHARTH', name: 'Yatharth Hospital', aliases: ['yatharth', 'yatharth hospital'], sector: 'Healthcare', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ZEEL', name: 'Zee Entertainment', aliases: ['zeel', 'zee', 'zee entertainment', 'zee tv'], sector: 'Media', exchange: 'NSE', assetClass: 'EQUITY' },
  { symbol: 'ZENTEC', name: 'Zen Technologies', aliases: ['zentec', 'zen technologies', 'zen tech'], sector: 'Defence', exchange: 'NSE', assetClass: 'EQUITY' },
];

// ═══════════════════════════════════════════════════════════════════════════════
// US EQUITIES, INDEX ETFS & COMMODITY ETFS (NYSE / NASDAQ)
// ═══════════════════════════════════════════════════════════════════════════════

const US_EQUITIES_AND_ETFS: StockEntry[] = [
  // US Major Index ETFs
  { symbol: 'SPX', name: 'S&P 500 Index', aliases: ['spx', 's&p 500 index', 'spx500'], sector: 'Index', exchange: 'CBOE', assetClass: 'INDEX' },
  { symbol: 'SPY', name: 'SPDR S&P 500 ETF Trust', aliases: ['spy', 's&p', 's&p 500', 'sp500', 's&p500', 'us market'], sector: 'Broad Market ETF', exchange: 'NYSE', assetClass: 'ETF' },
  { symbol: 'QQQ', name: 'Invesco QQQ Trust (Nasdaq-100)', aliases: ['qqq', 'nasdaq 100', 'nasdaq 100 etf', 'tech index', 'triple q'], sector: 'Tech ETF', exchange: 'NASDAQ', assetClass: 'ETF' },
  { symbol: 'IWM', name: 'iShares Russell 2000 ETF', aliases: ['iwm', 'russell', 'russell 2000', 'small cap us'], sector: 'Small Cap ETF', exchange: 'NYSE', assetClass: 'ETF' },
  { symbol: 'DIA', name: 'SPDR Dow Jones Industrial Average ETF', aliases: ['dia', 'dow', 'dow jones', 'djia'], sector: 'Mega Cap ETF', exchange: 'NYSE', assetClass: 'ETF' },

  // US Commodity & Macro ETFs (Physical Exposure Without Futures Drag)
  { symbol: 'GLD', name: 'SPDR Gold Shares', aliases: ['gld', 'gold etf', 'us gold', 'gold trust', 'spdr gold'], sector: 'Precious Metals', exchange: 'NYSE', assetClass: 'COMMODITY' },
  { symbol: 'SLV', name: 'iShares Silver Trust', aliases: ['slv', 'silver etf', 'us silver', 'silver trust'], sector: 'Precious Metals', exchange: 'NYSE', assetClass: 'COMMODITY' },
  { symbol: 'USO', name: 'United States Oil Fund', aliases: ['uso', 'crude etf', 'oil etf', 'wti etf', 'us oil'], sector: 'Energy', exchange: 'NYSE', assetClass: 'COMMODITY' },
  { symbol: 'UNG', name: 'United States Natural Gas Fund', aliases: ['ung', 'natgas etf', 'gas etf', 'natural gas etf'], sector: 'Energy', exchange: 'NYSE', assetClass: 'COMMODITY' },
  { symbol: 'TLT', name: 'iShares 20+ Year Treasury Bond ETF', aliases: ['tlt', 'treasury etf', 'bonds etf', 'bond etf', '20y treasury', 'us bonds'], sector: 'Fixed Income', exchange: 'NASDAQ', assetClass: 'ETF' },

  // US Mega-Cap & High-Beta Equities
  { symbol: 'NVDA', name: 'NVIDIA Corporation', aliases: ['nvda', 'nvidia', 'nvdia'], sector: 'Semiconductors', exchange: 'NASDAQ', assetClass: 'EQUITY' },
  { symbol: 'AAPL', name: 'Apple Inc.', aliases: ['aapl', 'apple', 'aple'], sector: 'Consumer Electronics', exchange: 'NASDAQ', assetClass: 'EQUITY' },
  { symbol: 'MSFT', name: 'Microsoft Corporation', aliases: ['msft', 'microsoft', 'ms'], sector: 'Software', exchange: 'NASDAQ', assetClass: 'EQUITY' },
  { symbol: 'TSLA', name: 'Tesla Inc.', aliases: ['tsla', 'tesla', 'elon'], sector: 'Automotive / EV', exchange: 'NASDAQ', assetClass: 'EQUITY' },
  { symbol: 'AMZN', name: 'Amazon.com Inc.', aliases: ['amzn', 'amazon', 'amz'], sector: 'E-Commerce / Cloud', exchange: 'NASDAQ', assetClass: 'EQUITY' },
  { symbol: 'META', name: 'Meta Platforms Inc.', aliases: ['meta', 'facebook', 'fb'], sector: 'Social Media', exchange: 'NASDAQ', assetClass: 'EQUITY' },
  { symbol: 'GOOGL', name: 'Alphabet Inc. (Google)', aliases: ['googl', 'goog', 'google', 'alphabet'], sector: 'Internet Search', exchange: 'NASDAQ', assetClass: 'EQUITY' },
  { symbol: 'AMD', name: 'Advanced Micro Devices', aliases: ['amd', 'advanced micro'], sector: 'Semiconductors', exchange: 'NASDAQ', assetClass: 'EQUITY' },
  { symbol: 'COIN', name: 'Coinbase Global Inc.', aliases: ['coin', 'coinbase'], sector: 'Fintech', exchange: 'NASDAQ', assetClass: 'EQUITY' },
];

// ═══════════════════════════════════════════════════════════════════════════════
// MASTER DICTIONARY — combine all
// ═══════════════════════════════════════════════════════════════════════════════

export const STOCK_DICTIONARY: StockEntry[] = [
  ...INDICES,
  ...NIFTY50,
  ...NIFTY_EXTENDED,
  ...NIFTY_MIDCAP,
  ...NIFTY_SMALLCAP,
  ...US_EQUITIES_AND_ETFS,
];

// Pre-built inverted index: alias → StockEntry[]
const ALIAS_INDEX = new Map<string, StockEntry[]>();
for (const entry of STOCK_DICTIONARY) {
  for (const alias of entry.aliases) {
    const key = alias.toLowerCase().replace(/\s+/g, '');
    if (!ALIAS_INDEX.has(key)) ALIAS_INDEX.set(key, []);
    ALIAS_INDEX.get(key)!.push(entry);
  }
  // Also index by symbol
  const symKey = entry.symbol.toLowerCase().replace(/[-&]/g, '');
  if (!ALIAS_INDEX.has(symKey)) ALIAS_INDEX.set(symKey, []);
  ALIAS_INDEX.get(symKey)!.push(entry);
}

// Common trading words and indicator terms that MUST NEVER be matched as stock aliases
export const STOPWORDS_AND_INDICATORS = new Set([
  // Indicators & Overlays
  'ema', 'sma', 'wma', 'dema', 'tema', 'vwap', 'rsi', 'macd', 'supertrend', 'st',
  'bollinger', 'bb', 'band', 'bands', 'upper', 'lower', 'middle', 'midline', 'basis',
  'atr', 'adx', 'cci', 'stoch', 'stochastic', 'stochrsi', 'pivot', 'pivots', 'cpr',
  'volume', 'vol', 'oi', 'openinterest', 'donchian', 'ichimoku', 'keltner', 'sar', 'psar',
  'orb', 'vcp', 'pead', 'darvas', 'trend', 'trendline', 'channel', 'channels',
  // Quant concepts, screeners & math
  'mean', 'reversion', 'statistical', 'scanner', 'scan', 'filter', 'executor',
  'momentum', 'breakout', 'breakdown', 'pullback', 'divergence', 'crossover', 'crossunder',
  'multi', 'level', 'levels', 'zone', 'zones', 'signal', 'signals',
  // Trading actions, orders, legs & sides
  'buy', 'sell', 'long', 'short', 'entry', 'enter', 'exit', 'close', 'open', 'high', 'low',
  'cross', 'crosses', 'crossing', 'above', 'below', 'greater', 'less', 'equal', 'equals',
  'reverse', 'bounce', 'break', 'stock', 'stocks', 'share', 'shares', 'equity', 'cash',
  'fut', 'futs', 'future', 'futures', 'opt', 'opts', 'option', 'options', 'call', 'put',
  'ce', 'pe', 'atm', 'otm', 'itm', 'delta', 'theta', 'gamma', 'vega', 'iv', 'straddle',
  'strangle', 'spread', 'condor', 'butterfly', 'iron', 'ratio', 'calendar', 'diagonal',
  'collar', 'jade', 'lizard', 'synthetic',
  // Risk & Parameters
  'sl', 'tp', 'tsl', 'tgt', 'target', 'stoploss', 'stop', 'loss', 'profit', 'trail', 'trailing',
  'pts', 'points', 'pct', 'percent', 'percentage', 'lot', 'lots', 'qty', 'quantity', 'capital',
  'margin', 'risk', 'reward', 'rr', 'drawdown', 'maxdd', 'max', 'min', 'hard', 'soft',
  // Styles & Timeframes
  'intraday', 'mis', 'cnc', 'nrml', 'swing', 'positional', 'scalp', 'scalping', 'btst', 'delivery',
  'min', 'mins', 'minute', 'minutes', 'hour', 'hours', 'day', 'days', 'daily', 'week', 'weeks', 'weekly',
  'candle', 'candles', 'bar', 'bars', 'timeframe', 'tf', 'candlestick', 'next', 'previous', 'prev',
  // General English / Hinglish grammar & connectors
  'when', 'and', 'or', 'then', 'with', 'for', 'from', 'to', 'in', 'on', 'at', 'by', 'of', 'if', 'the',
  'is', 'are', 'was', 'were', 'an', 'a', 'as', 'than', 'after', 'before', 'between', 'during', 'per',
  'each', 'every', 'all', 'both', 'either', 'neither', 'only', 'also', 'jab', 'tab', 'karo', 'kare',
  'aur', 'par', 'pe', 'se', 'me', 'mein', 'ko', 'hai', 'tabhi', 'must', 'closes', 'strategy', 'algo', 'bot', 'trade', 'trades', 'trading'
]);

export interface StockResolution {
  exact: StockEntry | null;
  candidates: StockEntry[];
  isAmbiguous: boolean;
  matchedTerm: string;
}

/**
 * Resolve a stock/index from natural language prompt.
 * Returns exact match if unambiguous, or multiple candidates for disambiguation.
 */
export function resolveStockFromPrompt(prompt: string): StockResolution {
  const venueQualified = prompt.match(/\b(NSE|BSE|NFO|BFO|NASDAQ|NYSE|AMEX|CBOE|CME):([A-Z][A-Z0-9]*)\b/);
  if (venueQualified) {
    const [, matchedVenue, symbol] = venueQualified;
    const venue = matchedVenue as StockEntry['exchange'];
    if (['NASDAQ', 'NYSE', 'AMEX', 'CBOE', 'CME'].includes(venue)) {
      const instrument = getUsInstrument(symbol);
      if (instrument) {
        const exact = { symbol, name: instrument.symbol, aliases: [...instrument.aliases], exchange: instrument.venue, assetClass: instrument.kind } satisfies StockEntry;
        return { exact, candidates: [exact], isAmbiguous: false, matchedTerm: venueQualified[0] };
      }
    }
    const sanitizedSymbol = symbol.toLowerCase();
    const candidates = STOCK_DICTIONARY.filter(entry => entry.symbol.toLowerCase() === sanitizedSymbol && entry.exchange === venue);
    if (candidates.length === 1) return { exact: candidates[0], candidates, isAmbiguous: false, matchedTerm: venueQualified[0] };
    if (candidates.length > 1) return { exact: null, candidates, isAmbiguous: true, matchedTerm: venueQualified[0] };
    // An unknown explicitly qualified symbol remains in that venue; never
    // reinterpret it using another market's colliding ticker.
    const exact = { symbol, name: symbol, aliases: [sanitizedSymbol], exchange: venue, assetClass: 'EQUITY' } satisfies StockEntry;
    return { exact, candidates: [exact], isAmbiguous: false, matchedTerm: venueQualified[0] };
  }

  const indianVenueQualified = /\b(?:NSE|BSE|NFO|BFO):/i.test(prompt);
  const usMatches = indianVenueQualified ? [] : resolveUsTickersFromPrompt(prompt);
  if (!indianVenueQualified && usMatches.length > 0) {
    const candidates = usMatches.map(instrument => ({
      symbol: instrument.symbol,
      name: instrument.symbol,
      aliases: [...instrument.aliases],
      exchange: instrument.venue,
      assetClass: instrument.kind,
    } satisfies StockEntry));
    if (candidates.length > 1) {
      return { exact: null, candidates, isAmbiguous: true, matchedTerm: candidates.map(candidate => candidate.symbol).join(', ') };
    }
    return { exact: candidates[0], candidates, isAmbiguous: false, matchedTerm: candidates[0].symbol };
  }

  // Strip all punctuation and special characters into clean whitespace tokens
  const sanitized = prompt.toLowerCase().replace(/[^a-z0-9\s]/g, ' ');
  const words = sanitized.split(/\s+/).filter(Boolean);

  // 1. Try exact alias match (longest match first, up to 3 words)
  let bestMatch: StockEntry | null = null;
  let bestMatchLen = 0;
  let bestTerm = '';
  let allCandidates: StockEntry[] = [];

  const ngrams: string[] = [];
  for (let n = 3; n >= 1; n--) {
    for (let i = 0; i <= words.length - n; i++) {
      const slice = words.slice(i, i + n);
      // Skip if single word is a known indicator/stopword
      if (slice.length === 1 && STOPWORDS_AND_INDICATORS.has(slice[0])) {
        continue;
      }
      ngrams.push(slice.join(' '));
    }
  }

  for (const ngram of ngrams) {
    const cleaned = ngram.replace(/\s+/g, '');
    if (!cleaned || STOPWORDS_AND_INDICATORS.has(cleaned)) continue;

    if (ALIAS_INDEX.has(cleaned)) {
      const matches = ALIAS_INDEX.get(cleaned)!;
      // Prioritization:
      // 1. Exact symbol match (e.g. RELIANCE, TCS)
      // 2. Index match (e.g. BNF, NIFTY)
      // 3. Exact alias match
      // 4. Single candidate
      const exactSymbolMatch = matches.find(m => m.symbol.toLowerCase() === cleaned);
      const indexMatch = matches.find(m => m.assetClass === 'INDEX');
      const exactAliasMatch = matches.find(m => m.aliases.some(a => a.toLowerCase().replace(/\s+/g, '') === cleaned));
      const chosenMatch = exactSymbolMatch || indexMatch || exactAliasMatch || (matches.length === 1 ? matches[0] : null);

      if (cleaned.length > bestMatchLen) {
        bestMatchLen = cleaned.length;
        bestTerm = ngram;
        if (chosenMatch) {
          bestMatch = chosenMatch;
          allCandidates = matches;
        } else {
          bestMatch = null;
          allCandidates = matches;
        }
      }
    }
  }

  // 2. If no exact alias match, try strict word match on non-stopwords with length >= 4
  if (!bestMatch && allCandidates.length === 0) {
    const partialMatches: StockEntry[] = [];
    for (const word of words) {
      if (word.length < 4 || STOPWORDS_AND_INDICATORS.has(word)) continue;
      for (const entry of STOCK_DICTIONARY) {
        const symbolExact = entry.symbol.toLowerCase() === word;
        const aliasExact = entry.aliases.some(a => a.toLowerCase() === word);
        const nameWords = entry.name.toLowerCase().split(/\s+/);
        const nameWordExact = nameWords.includes(word);
        if ((symbolExact || aliasExact || nameWordExact) && !partialMatches.includes(entry)) {
          partialMatches.push(entry);
        }
      }
    }
    if (partialMatches.length === 1) {
      bestMatch = partialMatches[0];
    }
    allCandidates = partialMatches;
    bestTerm = words.find(w => w.length >= 4 && !STOPWORDS_AND_INDICATORS.has(w)) || '';
  }

  return {
    exact: bestMatch,
    candidates: allCandidates,
    isAmbiguous: bestMatch === null && allCandidates.length > 1,
    matchedTerm: bestTerm,
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
// TRADING TERMINOLOGY DICTIONARY
// Maps Indian trader slang / abbreviations → canonical field names
// ═══════════════════════════════════════════════════════════════════════════════

export interface TradingTermEntry {
  canonical: string;      // the field name used in the schema
  category: 'risk' | 'order' | 'product' | 'indicator' | 'pattern' | 'option' | 'misc';
  description: string;
}

export const TRADING_TERMS: Record<string, TradingTermEntry> = {
  // ── Risk Management ──────────────────────────────────────────────────────
  'sl':              { canonical: 'stop_loss',          category: 'risk', description: 'Stop Loss' },
  'stoploss':        { canonical: 'stop_loss',          category: 'risk', description: 'Stop Loss' },
  'stop':            { canonical: 'stop_loss',          category: 'risk', description: 'Stop Loss' },
  'stop loss':       { canonical: 'stop_loss',          category: 'risk', description: 'Stop Loss' },
  'cutloss':         { canonical: 'stop_loss',          category: 'risk', description: 'Stop Loss' },
  'cut loss':        { canonical: 'stop_loss',          category: 'risk', description: 'Stop Loss' },
  'tp':              { canonical: 'take_profit',        category: 'risk', description: 'Take Profit / Target' },
  'tgt':             { canonical: 'take_profit',        category: 'risk', description: 'Target' },
  'target':          { canonical: 'take_profit',        category: 'risk', description: 'Target' },
  'takeprofit':      { canonical: 'take_profit',        category: 'risk', description: 'Take Profit' },
  'take profit':     { canonical: 'take_profit',        category: 'risk', description: 'Take Profit' },
  'profit target':   { canonical: 'take_profit',        category: 'risk', description: 'Profit Target' },
  'tsl':             { canonical: 'trailing_stop_loss', category: 'risk', description: 'Trailing Stop Loss' },
  'trail':           { canonical: 'trailing_stop_loss', category: 'risk', description: 'Trailing Stop Loss' },
  'trailing':        { canonical: 'trailing_stop_loss', category: 'risk', description: 'Trailing Stop Loss' },
  'trailing sl':     { canonical: 'trailing_stop_loss', category: 'risk', description: 'Trailing Stop Loss' },
  'trailing stop':   { canonical: 'trailing_stop_loss', category: 'risk', description: 'Trailing Stop Loss' },
  'tsloss':          { canonical: 'trailing_stop_loss', category: 'risk', description: 'Trailing Stop Loss' },
  'rr':              { canonical: 'risk_reward_ratio',  category: 'risk', description: 'Risk:Reward Ratio' },
  'r:r':             { canonical: 'risk_reward_ratio',  category: 'risk', description: 'Risk:Reward Ratio' },
  'risk reward':     { canonical: 'risk_reward_ratio',  category: 'risk', description: 'Risk:Reward Ratio' },
  'atr sl':          { canonical: 'atr_stop_loss',      category: 'risk', description: 'ATR-based Stop Loss' },
  'atr stop':        { canonical: 'atr_stop_loss',      category: 'risk', description: 'ATR-based Stop Loss' },
  'max loss':        { canonical: 'max_loss_per_trade', category: 'risk', description: 'Maximum Loss Per Trade' },
  'position size':   { canonical: 'position_sizing',   category: 'risk', description: 'Position Sizing' },
  'qty':             { canonical: 'quantity',           category: 'risk', description: 'Quantity / Lot Size' },
  'lot':             { canonical: 'lot_size',           category: 'risk', description: 'Lot Size' },
  'lots':            { canonical: 'lot_size',           category: 'risk', description: 'Lot Size' },
  // ── Exit / Square Off ────────────────────────────────────────────────────
  'sq':              { canonical: 'square_off',         category: 'order', description: 'Square Off (close position)' },
  'sqo':             { canonical: 'square_off',         category: 'order', description: 'Square Off' },
  'squareoff':       { canonical: 'square_off',         category: 'order', description: 'Square Off' },
  'square off':      { canonical: 'square_off',         category: 'order', description: 'Square Off' },
  'sot':             { canonical: 'square_off',         category: 'order', description: 'Square Off at end of day' },
  'eod exit':        { canonical: 'square_off',         category: 'order', description: 'End of Day Square Off' },
  'moc':             { canonical: 'market_on_close',    category: 'order', description: 'Market On Close' },
  'book':            { canonical: 'book_profit',        category: 'order', description: 'Book Profit' },
  'book profit':     { canonical: 'book_profit',        category: 'order', description: 'Book Profit' },
  'booking':         { canonical: 'book_profit',        category: 'order', description: 'Book Profit' },
  'partial':         { canonical: 'partial_exit',       category: 'order', description: 'Partial Exit' },
  'partial exit':    { canonical: 'partial_exit',       category: 'order', description: 'Partial Exit' },
  'partial book':    { canonical: 'partial_exit',       category: 'order', description: 'Partial Profit Booking' },
  'scale out':       { canonical: 'partial_exit',       category: 'order', description: 'Scale Out (partial exit)' },
  'avg':             { canonical: 'average_down',       category: 'order', description: 'Average Down / Add to position' },
  'average':         { canonical: 'average_down',       category: 'order', description: 'Average Down' },
  'add':             { canonical: 'add_to_position',    category: 'order', description: 'Add to position (pyramid)' },
  'pyramid':         { canonical: 'pyramid',            category: 'order', description: 'Pyramid (add on profit)' },
  'scale in':        { canonical: 'scale_in',           category: 'order', description: 'Scale In (add to winning position)' },
  're-entry':        { canonical: 're_entry',           category: 'order', description: 'Re-entry after stop' },
  'reentry':         { canonical: 're_entry',           category: 'order', description: 'Re-entry' },
  // ── Order Types ──────────────────────────────────────────────────────────
  'mo':              { canonical: 'market_order',       category: 'order', description: 'Market Order' },
  'lo':              { canonical: 'limit_order',        category: 'order', description: 'Limit Order' },
  'slo':             { canonical: 'stop_limit_order',   category: 'order', description: 'Stop-Limit Order' },
  'slm':             { canonical: 'stop_market_order',  category: 'order', description: 'Stop-Market Order (SL-M)' },
  'sl-m':            { canonical: 'stop_market_order',  category: 'order', description: 'Stop-Market Order' },
  'bracket order':   { canonical: 'bracket_order',      category: 'order', description: 'Bracket Order (BO)' },
  'bo':              { canonical: 'breakout',           category: 'pattern', description: 'Breakout (or Bracket Order)' },
  'cover order':     { canonical: 'cover_order',        category: 'order', description: 'Cover Order (CO)' },
  'co':              { canonical: 'cover_order',        category: 'order', description: 'Cover Order' },
  'gtc':             { canonical: 'good_till_cancelled', category: 'order', description: 'Good Till Cancelled' },
  'gtt':             { canonical: 'good_till_trigger',  category: 'order', description: 'Good Till Trigger' },
  // ── Product / Holding Type ───────────────────────────────────────────────
  'mis':             { canonical: 'intraday',           category: 'product', description: 'MIS — Intraday (Margin Intraday Square-off)' },
  'intraday':        { canonical: 'intraday',           category: 'product', description: 'Intraday' },
  'scalp':           { canonical: 'intraday',           category: 'product', description: 'Scalping (ultra short intraday)' },
  'cnc':             { canonical: 'delivery',           category: 'product', description: 'CNC — Cash and Carry (delivery)' },
  'delivery':        { canonical: 'delivery',           category: 'product', description: 'Delivery (CNC)' },
  'nrml':            { canonical: 'overnight',          category: 'product', description: 'NRML — Overnight F&O' },
  'btst':            { canonical: 'buy_today_sell_tomorrow', category: 'product', description: 'Buy Today Sell Tomorrow' },
  'stbt':            { canonical: 'sell_today_buy_tomorrow', category: 'product', description: 'Sell Today Buy Tomorrow' },
  'atst':            { canonical: 'sell_today_buy_tomorrow', category: 'product', description: 'Same as STBT' },
  'positional':      { canonical: 'positional',        category: 'product', description: 'Positional (multi-day, not delivery)' },
  'swing':           { canonical: 'swing',              category: 'product', description: 'Swing Trading (days to weeks)' },
  // ── Indicators ───────────────────────────────────────────────────────────
  'ema':             { canonical: 'ema',                category: 'indicator', description: 'Exponential Moving Average' },
  'sma':             { canonical: 'sma',                category: 'indicator', description: 'Simple Moving Average' },
  'ma':              { canonical: 'sma',                category: 'indicator', description: 'Moving Average' },
  'wma':             { canonical: 'wma',                category: 'indicator', description: 'Weighted Moving Average' },
  'dema':            { canonical: 'dema',               category: 'indicator', description: 'Double EMA' },
  'tema':            { canonical: 'tema',               category: 'indicator', description: 'Triple EMA' },
  'rsi':             { canonical: 'rsi',                category: 'indicator', description: 'Relative Strength Index' },
  'macd':            { canonical: 'macd',               category: 'indicator', description: 'MACD (Moving Average Convergence Divergence)' },
  'bb':              { canonical: 'bollinger_bands',    category: 'indicator', description: 'Bollinger Bands' },
  'bband':           { canonical: 'bollinger_bands',    category: 'indicator', description: 'Bollinger Bands' },
  'bbands':          { canonical: 'bollinger_bands',    category: 'indicator', description: 'Bollinger Bands' },
  'st':              { canonical: 'supertrend',         category: 'indicator', description: 'Supertrend' },
  'supertrend':      { canonical: 'supertrend',         category: 'indicator', description: 'Supertrend' },
  'vwap':            { canonical: 'vwap',               category: 'indicator', description: 'Volume Weighted Average Price' },
  'adx':             { canonical: 'adx',                category: 'indicator', description: 'Average Directional Index' },
  'atr':             { canonical: 'atr',                category: 'indicator', description: 'Average True Range' },
  'cci':             { canonical: 'cci',                category: 'indicator', description: 'Commodity Channel Index' },
  'stoch':           { canonical: 'stochastic',         category: 'indicator', description: 'Stochastic Oscillator' },
  'stochastic':      { canonical: 'stochastic',         category: 'indicator', description: 'Stochastic Oscillator' },
  'obv':             { canonical: 'obv',                category: 'indicator', description: 'On-Balance Volume' },
  'mfi':             { canonical: 'mfi',                category: 'indicator', description: 'Money Flow Index' },
  'ichimoku':        { canonical: 'ichimoku',           category: 'indicator', description: 'Ichimoku Cloud' },
  'cloud':           { canonical: 'ichimoku',           category: 'indicator', description: 'Ichimoku Cloud' },
  'pvt':             { canonical: 'pvt',                category: 'indicator', description: 'Price Volume Trend' },
  'pivot':           { canonical: 'pivot_points',       category: 'indicator', description: 'Pivot Points' },
  'camarilla':       { canonical: 'camarilla_pivots',   category: 'indicator', description: 'Camarilla Pivots' },
  'psar':            { canonical: 'parabolic_sar',      category: 'indicator', description: 'Parabolic SAR' },
  'sar':             { canonical: 'parabolic_sar',      category: 'indicator', description: 'Parabolic SAR' },
  'williams':        { canonical: 'williams_r',         category: 'indicator', description: "Williams %R" },
  'wpr':             { canonical: 'williams_r',         category: 'indicator', description: "Williams %R" },
  'donchian':        { canonical: 'donchian_channel',   category: 'indicator', description: 'Donchian Channel' },
  'keltner':         { canonical: 'keltner_channel',    category: 'indicator', description: 'Keltner Channel' },
  // ── Patterns & Setups ────────────────────────────────────────────────────
  'orb':             { canonical: 'opening_range_breakout', category: 'pattern', description: 'Opening Range Breakout (first 15/30 min)' },
  'opening range':   { canonical: 'opening_range_breakout', category: 'pattern', description: 'Opening Range Breakout' },
  'ob':              { canonical: 'opening_range_breakout', category: 'pattern', description: 'Opening Breakout' },
  '15min orb':       { canonical: 'orb_15min',          category: 'pattern', description: '15-minute ORB' },
  '30min orb':       { canonical: 'orb_30min',          category: 'pattern', description: '30-minute ORB' },
  'bd':              { canonical: 'breakdown',           category: 'pattern', description: 'Breakdown (below support)' },
  'breakdown':       { canonical: 'breakdown',           category: 'pattern', description: 'Breakdown below support' },
  'breakout':        { canonical: 'breakout',            category: 'pattern', description: 'Breakout above resistance' },
  'bu':              { canonical: 'breakout',            category: 'pattern', description: 'Breakout' },
  'crossover':       { canonical: 'crossover',           category: 'pattern', description: 'Moving Average Crossover' },
  'golden cross':    { canonical: 'golden_crossover',    category: 'pattern', description: 'Golden Cross (50/200 EMA bullish crossover)' },
  'death cross':     { canonical: 'death_crossover',     category: 'pattern', description: 'Death Cross (50/200 EMA bearish crossover)' },
  'engulfing':       { canonical: 'engulfing_candle',    category: 'pattern', description: 'Engulfing Candle Pattern' },
  'doji':            { canonical: 'doji',                category: 'pattern', description: 'Doji Candle' },
  'pinbar':          { canonical: 'pin_bar',             category: 'pattern', description: 'Pin Bar / Hammer / Shooting Star' },
  'hammer':          { canonical: 'hammer',              category: 'pattern', description: 'Hammer Candle' },
  'shooting star':   { canonical: 'shooting_star',       category: 'pattern', description: 'Shooting Star' },
  'inside bar':      { canonical: 'inside_bar',          category: 'pattern', description: 'Inside Bar / NR4 / NR7' },
  'nr4':             { canonical: 'nr4',                 category: 'pattern', description: 'Narrow Range 4 (4-bar low range)' },
  'nr7':             { canonical: 'nr7',                 category: 'pattern', description: 'Narrow Range 7 (7-bar low range)' },
  'head and shoulders': { canonical: 'head_and_shoulders', category: 'pattern', description: 'Head & Shoulders pattern' },
  'hs':              { canonical: 'head_and_shoulders',  category: 'pattern', description: 'Head & Shoulders' },
  'double top':      { canonical: 'double_top',          category: 'pattern', description: 'Double Top (bearish reversal)' },
  'double bottom':   { canonical: 'double_bottom',       category: 'pattern', description: 'Double Bottom (bullish reversal)' },
  // ── Options Terminology ──────────────────────────────────────────────────
  'ce':              { canonical: 'call_option',         category: 'option', description: 'Call Option' },
  'call':            { canonical: 'call_option',         category: 'option', description: 'Call Option' },
  'pe':              { canonical: 'put_option',          category: 'option', description: 'Put Option' },
  'put':             { canonical: 'put_option',          category: 'option', description: 'Put Option' },
  'atm':             { canonical: 'at_the_money',        category: 'option', description: 'At The Money (strike ≈ spot price)' },
  'itm':             { canonical: 'in_the_money',        category: 'option', description: 'In The Money' },
  'otm':             { canonical: 'out_of_the_money',    category: 'option', description: 'Out of The Money' },
  'dtm':             { canonical: 'deep_in_the_money',   category: 'option', description: 'Deep In The Money' },
  'iv':              { canonical: 'implied_volatility',  category: 'option', description: 'Implied Volatility' },
  'vix':             { canonical: 'vix',                 category: 'option', description: 'India VIX (volatility index)' },
  'india vix':       { canonical: 'vix',                 category: 'option', description: 'India VIX' },
  'premium':         { canonical: 'option_premium',      category: 'option', description: 'Option Premium' },
  'delta':           { canonical: 'delta',               category: 'option', description: 'Option Delta' },
  'gamma':           { canonical: 'gamma',               category: 'option', description: 'Option Gamma' },
  'theta':           { canonical: 'theta',               category: 'option', description: 'Option Theta (time decay)' },
  'vega':            { canonical: 'vega',                category: 'option', description: 'Option Vega (vol sensitivity)' },
  'expiry':          { canonical: 'expiry',              category: 'option', description: 'Option Expiry Date' },
  'exp':             { canonical: 'expiry',              category: 'option', description: 'Expiry' },
  'weekly expiry':   { canonical: 'weekly_expiry',       category: 'option', description: 'Weekly Expiry (every Thursday)' },
  'monthly expiry':  { canonical: 'monthly_expiry',      category: 'option', description: 'Monthly Expiry (last Thursday)' },
  'fut':             { canonical: 'futures',             category: 'option', description: 'Futures Contract' },
  'future':          { canonical: 'futures',             category: 'option', description: 'Futures Contract' },
  'futures':         { canonical: 'futures',             category: 'option', description: 'Futures Contract' },
  'fno':             { canonical: 'futures_and_options', category: 'option', description: 'Futures & Options segment' },
  'f&o':             { canonical: 'futures_and_options', category: 'option', description: 'Futures & Options' },
  'bull call spread': { canonical: 'bull_call_spread',   category: 'option', description: 'Bull Call Spread (buy lower CE, sell higher CE)' },
  'bear put spread': { canonical: 'bear_put_spread',     category: 'option', description: 'Bear Put Spread' },
  'iron condor':     { canonical: 'iron_condor',         category: 'option', description: 'Iron Condor (range-bound strategy)' },
  'straddle':        { canonical: 'straddle',            category: 'option', description: 'Straddle (buy CE + PE at same strike)' },
  'strangle':        { canonical: 'strangle',            category: 'option', description: 'Strangle (buy OTM CE + OTM PE)' },
  'covered call':    { canonical: 'covered_call',        category: 'option', description: 'Covered Call' },
  'protective put':  { canonical: 'protective_put',      category: 'option', description: 'Protective Put' },
  // ── Misc Market Terms ─────────────────────────────────────────────────────
  'mtm':             { canonical: 'mark_to_market',      category: 'misc', description: 'Mark-to-Market (daily P&L settlement for F&O)' },
  'pnl':             { canonical: 'profit_and_loss',     category: 'misc', description: 'Profit & Loss' },
  'p&l':             { canonical: 'profit_and_loss',     category: 'misc', description: 'Profit & Loss' },
  'cagr':            { canonical: 'cagr',                category: 'misc', description: 'Compound Annual Growth Rate' },
  'dd':              { canonical: 'drawdown',            category: 'misc', description: 'Drawdown (peak-to-trough decline)' },
  'maxdd':           { canonical: 'max_drawdown',        category: 'misc', description: 'Maximum Drawdown' },
  'mdd':             { canonical: 'max_drawdown',        category: 'misc', description: 'Maximum Drawdown' },
  'sharpe':          { canonical: 'sharpe_ratio',        category: 'misc', description: 'Sharpe Ratio (risk-adjusted return)' },
  'sortino':         { canonical: 'sortino_ratio',       category: 'misc', description: 'Sortino Ratio' },
  'winrate':         { canonical: 'win_rate',            category: 'misc', description: 'Win Rate (% of profitable trades)' },
  'win rate':        { canonical: 'win_rate',            category: 'misc', description: 'Win Rate' },
  'pf':              { canonical: 'profit_factor',       category: 'misc', description: 'Profit Factor (gross profit / gross loss)' },
  'ltp':             { canonical: 'last_traded_price',   category: 'misc', description: 'Last Traded Price' },
  'oi':              { canonical: 'open_interest',       category: 'misc', description: 'Open Interest' },
  'pcr':             { canonical: 'put_call_ratio',      category: 'misc', description: 'Put-Call Ratio' },
  'fii':             { canonical: 'fii_flows',           category: 'misc', description: 'Foreign Institutional Investor flows' },
  'dii':             { canonical: 'dii_flows',           category: 'misc', description: 'Domestic Institutional Investor flows' },
  'bulk deal':       { canonical: 'bulk_deal',           category: 'misc', description: 'Bulk Deal (>0.5% of equity traded)' },
  'block deal':      { canonical: 'block_deal',          category: 'misc', description: 'Block Deal (pre-negotiated large trade)' },
  'circuit':         { canonical: 'circuit_breaker',     category: 'misc', description: 'Circuit Breaker (upper/lower circuit limit)' },
  'uc':              { canonical: 'upper_circuit',       category: 'misc', description: 'Upper Circuit' },
  'lc':              { canonical: 'lower_circuit',       category: 'misc', description: 'Lower Circuit' },
  'upper circuit':   { canonical: 'upper_circuit',       category: 'misc', description: 'Upper Circuit' },
  'lower circuit':   { canonical: 'lower_circuit',       category: 'misc', description: 'Lower Circuit' },
  'support':         { canonical: 'support_level',       category: 'misc', description: 'Support Level' },
  'resistance':      { canonical: 'resistance_level',    category: 'misc', description: 'Resistance Level' },
  'sr':              { canonical: 'support_resistance',  category: 'misc', description: 'Support & Resistance' },
  'trend line':      { canonical: 'trend_line',          category: 'misc', description: 'Trend Line' },
  'channel':         { canonical: 'price_channel',       category: 'misc', description: 'Price Channel' },
  'gap up':          { canonical: 'gap_up',              category: 'misc', description: 'Gap Up Opening' },
  'gap down':        { canonical: 'gap_down',            category: 'misc', description: 'Gap Down Opening' },
  'sideways':        { canonical: 'range_bound',         category: 'misc', description: 'Sideways / Range-Bound Market' },
  'range bound':     { canonical: 'range_bound',         category: 'misc', description: 'Range-Bound Market' },
  'trending':        { canonical: 'trending',            category: 'misc', description: 'Trending Market' },
  'bull':            { canonical: 'bullish',             category: 'misc', description: 'Bullish (upward trend)' },
  'bear':            { canonical: 'bearish',             category: 'misc', description: 'Bearish (downward trend)' },
  'bullish':         { canonical: 'bullish',             category: 'misc', description: 'Bullish' },
  'bearish':         { canonical: 'bearish',             category: 'misc', description: 'Bearish' },
  'long':            { canonical: 'long',                category: 'misc', description: 'Long position (buy)' },
  'short':           { canonical: 'short',               category: 'misc', description: 'Short position (sell)' },
  'buy':             { canonical: 'buy',                 category: 'misc', description: 'Buy / Go Long' },
  'sell':            { canonical: 'sell',                category: 'misc', description: 'Sell / Go Short' },
};

/**
 * Resolve a trading term (slang/abbreviation) to its canonical schema field name.
 * Returns undefined if not found.
 */
export function resolveTradingTerm(term: string): TradingTermEntry | undefined {
  const key = term.toLowerCase().trim().replace(/\s+/g, ' ');
  return TRADING_TERMS[key];
}

/**
 * Given a raw user term like "tata", return all matching stock entries for disambiguation UI.
 */
export function getStockSuggestions(term: string): StockEntry[] {
  const cleaned = term.toLowerCase().trim().replace(/\s+/g, '');

  // Exact alias match
  if (ALIAS_INDEX.has(cleaned)) {
    return ALIAS_INDEX.get(cleaned)!;
  }

  // Partial match — symbol or name contains the term
  const results: StockEntry[] = [];
  for (const entry of STOCK_DICTIONARY) {
    if (entry.symbol.toLowerCase().includes(cleaned) ||
        entry.name.toLowerCase().includes(cleaned) ||
        entry.aliases.some(a => a.toLowerCase().replace(/\s+/g, '').includes(cleaned))) {
      results.push(entry);
    }
  }
  return results;
}

/**
 * Returns all Indian equities from the master dictionary formatted for UI selectors.
 */
export function getAllIndianEquities(): Array<{ value: string; label: string; sector: string }> {
  const seen = new Set<string>();
  const list: Array<{ value: string; label: string; sector: string }> = [];
  
  for (const entry of STOCK_DICTIONARY) {
    if ((entry.exchange === 'NSE' || entry.exchange === 'BSE') && entry.assetClass === 'EQUITY') {
      if (!seen.has(entry.symbol)) {
        seen.add(entry.symbol);
        list.push({
          value: entry.symbol,
          label: `${entry.symbol} · ${entry.name}`,
          sector: entry.sector || 'Equities',
        });
      }
    }
  }
  return list.sort((a, b) => a.value.localeCompare(b.value));
}

