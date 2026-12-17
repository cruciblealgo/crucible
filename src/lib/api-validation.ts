import { z } from 'zod';

export const SignalPayloadSchema = z.object({
  strategy_id: z.string().min(1).max(100),
  ticker: z.string().min(1).max(50).regex(/^[A-Z0-9&_-]+$/i),
  action: z.enum(['BUY', 'SELL', 'LONG', 'SHORT']),
  quantity: z.number().int().positive().max(10000),
});

export const BrokerCredentialsSchema = z.object({
  broker_name: z.enum([
    'DHAN',
    'FYERS',
    'SHOONYA',
    'ANGELONE',
    'UPSTOX',
    'KOTAK',
    'KOTAK_NEO',
    'ZERODHA',
    'DELTA_EXCHANGE',
    'INDmoney',
    'ALPACA',
    'IBKR',
    'INTERACTIVE_BROKERS',
    'TRADIER',
    'SCHWAB',
  ]),
  account_id: z.string().min(1).max(100),
  api_key: z.string().min(1).max(200).optional(),
  api_secret: z.string().min(1).max(500).optional(),
  totp_secret: z.string().max(100).optional(),
  pin: z.string().max(20).optional(),
  access_token: z.string().max(1000).optional(),
  refresh_token: z.string().max(1000).optional(),
  client_id: z.string().max(100).optional(),
  client_secret: z.string().max(500).optional(),
  mpin: z.string().max(10).optional(),
  password: z.string().max(100).optional(),
  imei: z.string().max(50).optional(),
  vendor_code: z.string().max(50).optional(),
  token_expiry: z.string().datetime().optional(),
  is_paper: z.boolean().optional(),
  broker_metadata: z.record(z.string(), z.unknown()).optional(),
});

export const StrategyDeploySchema = z.object({
  strategy: z.object({
    strategyName: z.string().min(1).max(200).optional(),
    strategy_name: z.string().min(1).max(200).optional(),
    description: z.string().max(2000).optional(),
    asset: z.string().max(50).optional(),
    symbol: z.string().max(50).optional(),
    timeframe: z.string().max(20).optional(),
    metrics: z.record(z.string(), z.unknown()).optional(),
  }),
  broker: z.string().min(1).max(50),
  credentials: z.object({
    accountNumber: z.string().min(1).max(100).optional(),
    apiKey: z.string().max(200).optional(),
    accessToken: z.string().max(1000).optional(),
  }).optional(),
  lotSize: z.number().int().positive().max(10000).optional(),
});

export const AIPromptSchema = z.object({
  prompt: z.string().min(1).max(5000).optional(),
  user_prompt: z.string().min(1).max(5000).optional(),
  text: z.string().min(1).max(5000).optional(),
  query: z.string().min(1).max(5000).optional(),
  message: z.string().min(1).max(5000).optional(),
  messages: z.array(z.record(z.string(), z.unknown())).max(50).optional(),
  conversation: z.array(z.record(z.string(), z.unknown())).max(50).optional(),
  previousStrategy: z.record(z.string(), z.unknown()).optional(),
  asset: z.string().max(50).optional(),
  timeframe: z.string().max(20).optional(),
  period: z.string().max(20).optional(),
  entry_time: z.string().max(20).optional(),
  square_off_time: z.string().max(20).optional(),
  initial_capital: z.number().positive().max(100000000).optional(),
  capital: z.number().positive().max(100000000).optional(),
}).refine(data => 
  data.prompt || data.user_prompt || data.text || data.query || data.message,
  { message: 'At least one prompt field is required' }
);

export const SubscriptionSchema = z.object({
  strategy_id: z.string().min(1).max(100),
  execution_mode: z.enum(['PAPER', 'LIVE_AUTO']).optional(),
  multiplier: z.number().positive().max(100).optional(),
  max_daily_loss: z.number().positive().max(10000000).optional(),
});

export const BillingCreateOrderSchema = z.object({
  plan_id: z.string().min(1).max(100).optional(),
  plan: z.string().min(1).max(100).optional(),
  plan_type: z.enum(['monthly', 'yearly', 'annual', 'lifetime']).optional(),
  billing_cycle: z.string().optional(),
  billingCycle: z.string().optional(),
  amount_inr: z.number().nonnegative().optional(),
  discount_amount: z.number().nonnegative().optional(),
  promo_code: z.string().max(50).optional(),
});

export const BillingVerifySchema = z.object({
  payment_id: z.string().min(1).max(100).optional(),
  utr_number: z.string().min(1).max(100).optional(),
  reference_id: z.string().min(1).max(100).optional(),
  payment_method: z.string().max(100).optional(),
  client_gstin: z.string().max(20).optional(),
  client_company: z.string().max(200).optional(),
  razorpay_order_id: z.string().min(1).max(100).optional(),
  razorpay_payment_id: z.string().min(1).max(100).optional(),
  razorpay_signature: z.string().min(1).max(500).optional(),
  plan_key: z.string().optional(),
  plan_name: z.string().optional(),
  amount_inr: z.number().optional(),
  billing_cycle: z.string().optional(),
});

export const AuthLoginSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(8).max(128),
  totpToken: z.string().length(6).regex(/^\d{6}$/).optional(),
  backupCode: z.string().max(20).optional(),
});

export const Auth2FASchema = z.object({
  action: z.enum(['setup', 'verify', 'disable', 'regenerate-backup-codes']),
  token: z.string().length(6).regex(/^\d{6}$/).optional(),
  password: z.string().min(8).max(128).optional(),
});

export const AuthPasswordSchema = z.object({
  currentPassword: z.string().min(8).max(128).optional(),
  newPassword: z.string().min(8).max(128),
  confirmPassword: z.string().min(8).max(128),
  revokeSessions: z.boolean().optional(),
}).refine(data => data.newPassword === data.confirmPassword, {
  message: 'Passwords do not match',
  path: ['confirmPassword'],
});

export const KillSwitchSchema = z.object({
  user_id: z.string().optional(),
  broker_name: z.string().min(1).max(50).optional(),
  account_id: z.string().max(100).optional(),
  api_key: z.string().max(200).optional(),
  access_token: z.string().max(1000).optional(),
  reason: z.string().max(500).optional(),
});

export const BacktestSchema = z.object({
  strategy: z.record(z.string(), z.unknown()),
  symbol: z.string().min(1).max(50),
  timeframe: z.string().min(1).max(20),
  start_date: z.string().datetime(),
  end_date: z.string().datetime(),
  capital: z.number().positive().max(100000000),
  risk_per_trade: z.number().positive().max(1).optional(),
  lot_size: z.number().int().positive().max(10000).optional(),
});

export const WebhookRazorpaySchema = z.object({
  event: z.string().min(1).max(100),
  payload: z.object({
    payment: z.object({
      entity: z.object({
        id: z.string(),
        order_id: z.string(),
        amount: z.number(),
        currency: z.string(),
        status: z.string(),
      }),
    }),
  }),
});

export const SANITIZATION_RULES = {
  maxStringLength: 10000,
  maxArrayLength: 1000,
  maxObjectDepth: 10,
  maxObjectKeys: 100,
};

export function sanitizeInput(obj: unknown, depth = 0): unknown {
  if (depth > SANITIZATION_RULES.maxObjectDepth) {
    return '[MAX_DEPTH_EXCEEDED]';
  }

  if (obj === null || obj === undefined) {
    return obj;
  }

  if (typeof obj === 'string') {
    if (obj.length > SANITIZATION_RULES.maxStringLength) {
      return obj.slice(0, SANITIZATION_RULES.maxStringLength) + '[TRUNCATED]';
    }
    return obj.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  }

  if (Array.isArray(obj)) {
    if (obj.length > SANITIZATION_RULES.maxArrayLength) {
      return obj.slice(0, SANITIZATION_RULES.maxArrayLength).map(item => sanitizeInput(item, depth + 1));
    }
    return obj.map(item => sanitizeInput(item, depth + 1));
  }

  if (typeof obj === 'object') {
    const entries = Object.entries(obj as Record<string, unknown>);
    if (entries.length > SANITIZATION_RULES.maxObjectKeys) {
      const truncated = Object.fromEntries(entries.slice(0, SANITIZATION_RULES.maxObjectKeys));
      return { ...(sanitizeInput(truncated, depth + 1) as Record<string, unknown>), '[TRUNCATED_KEYS]': entries.length };
    }
    const sanitized: Record<string, unknown> = {};
    for (const [key, value] of entries) {
      const cleanKey = key.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
      sanitized[cleanKey] = sanitizeInput(value, depth + 1);
    }
    return sanitized;
  }

  return obj;
}

export const ENDPOINT_SCHEMAS: Record<string, z.ZodSchema> = {
  '/api/signals': SignalPayloadSchema,
  '/api/broker': BrokerCredentialsSchema,
  '/api/strategies/deploy': StrategyDeploySchema,
  '/api/strategies/save': StrategyDeploySchema,
  '/api/ai-builder': AIPromptSchema,
  '/api/ai-builder/execute': AIPromptSchema,
  '/api/ai-builder/recompute': AIPromptSchema,
  '/api/agentic-builder': AIPromptSchema,
  '/api/backtest': BacktestSchema,
  '/api/subscriptions': SubscriptionSchema,
  '/api/billing/create-order': BillingCreateOrderSchema,
  '/api/billing/verify-payment': BillingVerifySchema,
  '/api/auth/login': AuthLoginSchema,
  '/api/auth/2fa': Auth2FASchema,
  '/api/auth/password': AuthPasswordSchema,
  '/api/broker/killswitch': KillSwitchSchema,
  '/api/webhooks/razorpay': WebhookRazorpaySchema,
};

export async function withValidation(
  req: Request,
  handler: (req: Request, validatedData: unknown) => Promise<Response>,
  schemaOverride?: z.ZodSchema
): Promise<Response> {
  try {
    const path = new URL(req.url).pathname;
    const schema = schemaOverride || ENDPOINT_SCHEMAS[path];

    if (!schema || req.method === 'GET' || req.method === 'HEAD' || req.method === 'DELETE') {
      return handler(req, {});
    }

    const contentType = req.headers.get('content-type');
    let body: unknown = {};

    if (contentType?.includes('application/json')) {
      const rawBody = await req.clone().json();
      body = sanitizeInput(rawBody);
    }

    const result = schema.safeParse(body);

    if (!result.success) {
      const errors = result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`);
      return new Response(
        JSON.stringify({ 
          error: 'Validation failed', 
          validation_errors: errors,
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return handler(req, result.data);
  } catch (err: any) {
    if (err instanceof SyntaxError) {
      return new Response(
        JSON.stringify({ error: 'Invalid JSON body' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }
    throw err;
  }
}

export function validateAndSanitize<T>(schema: z.ZodSchema<T>, data: unknown): { success: true; data: T } | { success: false; errors: string[] } {
  const sanitized = sanitizeInput(data);
  const result = schema.safeParse(sanitized);
  
  if (!result.success) {
    return { 
      success: false, 
      errors: result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`) 
    };
  }
  
  return { success: true, data: result.data };
}