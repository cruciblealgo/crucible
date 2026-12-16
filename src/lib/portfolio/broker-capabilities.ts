export const brokerIds = ['ZERODHA', 'UPSTOX', 'FYERS', 'DHAN', 'ANGELONE', 'KOTAK_NEO', 'SHOONYA', 'ICICI_DIRECT', 'GROWW'] as const;
export type IndiaBrokerId = typeof brokerIds[number];

export function brokerDisplayName(broker: string): string {
  return ({
    ZERODHA: 'Zerodha Kite', UPSTOX: 'Upstox', FYERS: 'FYERS', DHAN: 'Dhan',
    ANGELONE: 'Angel One', KOTAK_NEO: 'Kotak Neo', SHOONYA: 'Shoonya',
    ICICI_DIRECT: 'ICICI Direct', GROWW: 'Groww',
  } as Record<string, string>)[broker] || broker;
}

export interface BasketHandoff {
  mode: 'BROKER_HOSTED_REVIEW' | 'MANUAL_BROKER_APP' | 'DISABLED' | 'DIRECT_BATCH_EXECUTION';
  status: 'PILOT_CONFIGURATION_REQUIRED' | 'MANUAL_ENTRY_REQUIRED' | 'PARTNER_APPROVAL_REQUIRED' | 'INTEGRATION_UNVERIFIED' | 'DIRECT_EXECUTION_AVAILABLE';
  broker: IndiaBrokerId;
  label: string;
  explanation: string;
  official_url?: string;
  mobile_deep_link?: string;
  handoff_id?: string;
  form?: {
    action: 'https://kite.zerodha.com/connect/basket';
    method: 'POST';
    fields: { api_key: string; data: string };
  };
}
