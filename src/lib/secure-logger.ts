const SENSITIVE_FIELDS = new Set([
  'api_key', 'api_secret', 'access_token', 'refresh_token',
  'totp_secret', 'pin', 'mpin', 'password', 'client_secret',
  'secret_key', 'private_key', 'secret', 'token', 'credential',
  'auth_token', 'bearer_token', 'jwt', 'authorization',
  'encrypted_secret', 'iv', 'auth_tag', 'encrypted_data_key',
  'encryption_key', 'master_key', 'data_key', 'kms_key',
  'aws_secret_access_key', 'aws_secret', 'gcp_secret',
  'webhook_secret', 'signing_secret', 'hmac_secret',
  'consumer_secret', 'apiSecret', 'apiSecret', 'api_secret',
  'clientSecret', 'client_secret', 'refreshToken', 'accessToken',
  'totpSecret', 'totp_secret', 'mPin', 'm_pin',
]);

const SENSITIVE_PATTERNS = [
  /eyJ[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}/g,
  /gsk_[a-zA-Z0-9]{32,}/g,
  /AKIA[A-Z0-9]{16}/g,
  /[a-zA-Z0-9+/]{40,}={0,2}/g,
  /[a-fA-F0-9]{64}/g,
];

function redactValue(key: string, value: unknown): unknown {
  const lowerKey = key.toLowerCase();

  if (SENSITIVE_FIELDS.has(lowerKey)) {
    return '[REDACTED]';
  }

  if (typeof value === 'string') {
    let redacted = value;
    for (const pattern of SENSITIVE_PATTERNS) {
      redacted = redacted.replace(pattern, '[REDACTED]');
    }
    if (redacted !== value) return redacted;
  }

  return value;
}

export function redactObject(obj: unknown, depth = 0): unknown {
  if (depth > 10) return '[MAX_DEPTH_REACHED]';
  if (obj === null || obj === undefined) return obj;

  if (typeof obj === 'string') {
    let redacted = obj;
    for (const pattern of SENSITIVE_PATTERNS) {
      redacted = redacted.replace(pattern, '[REDACTED]');
    }
    return redacted;
  }

  if (Array.isArray(obj)) {
    return obj.map(item => redactObject(item, depth + 1));
  }

  if (typeof obj === 'object') {
    const redacted: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      redacted[key] = redactValue(key, redactObject(value, depth + 1));
    }
    return redacted;
  }

  return obj;
}

export function createSecureLogger(prefix: string) {
  const logLevels = ['debug', 'info', 'warn', 'error'] as const;
  type LogLevel = typeof logLevels[number];

  function formatArgs(args: unknown[]): unknown[] {
    return args.map(arg => redactObject(arg));
  }

  const logger = {
    debug: (...args: unknown[]) => {
      if (process.env.LOG_LEVEL === 'debug') {
        console.debug(`[${prefix}]`, ...formatArgs(args));
      }
    },
    info: (...args: unknown[]) => {
      console.info(`[${prefix}]`, ...formatArgs(args));
    },
    warn: (...args: unknown[]) => {
      console.warn(`[${prefix}]`, ...formatArgs(args));
    },
    error: (...args: unknown[]) => {
      console.error(`[${prefix}]`, ...formatArgs(args));
    },
    log: (level: LogLevel, ...args: unknown[]) => {
      const fn = logger[level] || logger.info;
      fn(...args);
    },
  };

  return logger;
}

export const secureLog = createSecureLogger('APP');

export function redactForLog(data: unknown): unknown {
  return redactObject(data);
}

export function redactError(error: Error): Error {
  const redactedMessage = typeof error.message === 'string'
    ? error.message.replace(/eyJ[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}/g, '[REDACTED_JWT]')
        .replace(/gsk_[a-zA-Z0-9]{32,}/g, '[REDACTED_GROQ_KEY]')
        .replace(/AKIA[A-Z0-9]{16}/g, '[REDACTED_AWS_KEY]')
        .replace(/[a-zA-Z0-9+/]{40,}={0,2}/g, '[REDACTED_BASE64]')
    : error.message;

  const newError = new Error(redactedMessage);
  newError.name = error.name;
  newError.stack = error.stack;
  return newError;
}