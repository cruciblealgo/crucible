-- Add AES-256-GCM encryption columns to broker_accounts table
-- Run this migration against your Supabase / PostgreSQL database

-- Add encryption columns
alter table broker_accounts 
add column if not exists encrypted_secret text,
add column if not exists iv text,
add column if not exists auth_tag text;

-- Make api_key nullable since we'll store encrypted version
alter table broker_accounts 
alter column api_key drop not null;

-- Add comment
comment on column broker_accounts.encrypted_secret is 'AES-256-GCM encrypted sensitive credentials (api_key|api_secret|totp_secret|pin|access_token joined by |)';
comment on column broker_accounts.iv is 'Initialization vector for AES-256-GCM (12 bytes, hex encoded)';
comment on column broker_accounts.auth_tag is 'Authentication tag for AES-256-GCM (hex encoded)';