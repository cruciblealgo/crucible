export interface LegacyBasketItem {
  symbol: string;
  exchange?: 'NSE' | 'BSE' | 'NASDAQ' | 'NYSE';
  transaction_type: 'BUY' | 'SELL';
  quantity: number;
  order_type?: 'MARKET' | 'LIMIT';
  price?: number;
  product?: 'CNC';
}
