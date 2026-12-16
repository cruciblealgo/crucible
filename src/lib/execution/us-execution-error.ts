/**
 * src/lib/execution/us-execution-error.ts
 *
 * Broker-neutral US execution error types.
 *
 * These live in their own dependency-free module so that broker adapters can
 * extend the shared error type without importing the credential client (which
 * pulls in the encrypted vault and the server-side Supabase/RDS clients).
 * Keeping the error base isolated also lets the adapters be unit tested in
 * isolation without stubbing unrelated server modules.
 */

/** Broker-neutral US execution failure. */
export class UsExecutionError extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
    this.name = 'UsExecutionError';
  }
}

/** @deprecated Prefer {@link UsExecutionError}; kept for existing Alpaca callers. */
export class AlpacaExecutionError extends UsExecutionError {
  constructor(message: string, status = 400) {
    super(message, status);
    this.name = 'AlpacaExecutionError';
  }
}
