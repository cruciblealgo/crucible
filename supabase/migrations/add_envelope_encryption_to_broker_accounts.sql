-- Migration: add_envelope_encryption_to_broker_accounts.sql
-- Add envelope encryption support to broker_accounts table
-- Run this migration against your Supabase / PostgreSQL database

-- Add encrypted_data_key column to store the KMS-encrypted data key per record
alter table broker_accounts 
add column if not exists encrypted_data_key text;

-- Add comment
comment on column broker_accounts.encrypted_data_key is 'Base64-encoded KMS-encrypted data key (envelope encryption). Each record has unique data key encrypted by AWS KMS / GCP KMS.';

-- Make api_key nullable (we store encrypted version)
alter table broker_accounts 
alter column api_key drop not null;

-- Add index for faster lookups by user
create index if not exists idx_broker_accounts_user_id 
    on broker_accounts (user_id);

-- Add column for token expiry tracking
alter table broker_accounts
add column if not exists token_expiry timestamp with time zone;

comment on column broker_accounts.token_expiry is 'Expiry timestamp for broker access token. Used for proactive refresh.';

-- Add column for broker-specific refresh token
alter table broker_accounts
add column if not exists refresh_token text;

comment on column broker_accounts.refresh_token is 'Encrypted refresh token for brokers that support OAuth refresh (e.g., Angel One, Upstox). Stored in encrypted_secret.';

-- Add column for last refresh attempt
alter table broker_accounts
add column if not exists last_refresh_attempt timestamp with time zone;

comment on column broker_accounts.last_refresh_attempt is 'Timestamp of last token refresh attempt (success or failure).';

-- Add column for refresh failure count
alter table broker_accounts
add column if not exists refresh_failure_count integer default 0;

comment on column broker_accounts.refresh_failure_count is 'Consecutive token refresh failures. Reset on success.';

-- Add column for broker metadata (JSON)
alter table broker_accounts
add column if not exists broker_metadata jsonb default '{}';

comment on column broker_accounts.broker_metadata is 'Broker-specific metadata: rate limits, market permissions, algo_id, etc.';