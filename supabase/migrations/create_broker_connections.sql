-- Migration: create_broker_connections.sql
create table if not exists broker_accounts (
    id              uuid primary key default gen_random_uuid(),
    user_id         text not null default 'anonymous',
    broker_name     text not null check (broker_name in ('DHAN', 'FYERS', 'SHOONYA', 'ANGELONE', 'UPSTOX', 'KOTAK', 'ZERODHA')),
    account_id      text not null,
    api_key         text not null,
    api_secret      text,
    totp_secret     text,
    pin             text,
    access_token    text,
    token_expiry    timestamp with time zone,
    is_active       boolean not null default true,
    created_at      timestamp with time zone default timezone('utc'::text, now()),
    updated_at      timestamp with time zone default timezone('utc'::text, now())
);

create unique index if not exists idx_broker_accounts_user_broker 
    on broker_accounts (user_id, broker_name);

create table if not exists live_trades (
    id                  uuid primary key default gen_random_uuid(),
    deployment_id       text not null,
    user_id             text not null default 'anonymous',
    broker_name         text not null,
    order_id            text,
    symbol              text not null,
    transaction_type    text not null check (transaction_type in ('BUY', 'SELL', 'LONG', 'SHORT')),
    order_type          text not null default 'MARKET' check (order_type in ('MARKET', 'LIMIT', 'SL', 'SL-M')),
    qty                 integer not null default 1,
    price               numeric not null default 0.0,
    status              text not null default 'PENDING' check (status in ('PENDING', 'EXECUTED', 'CANCELLED', 'REJECTED')),
    pnl                 numeric not null default 0.0,
    error_message       text,
    created_at          timestamp with time zone default timezone('utc'::text, now())
);

create index if not exists idx_live_trades_user_id on live_trades(user_id);
create index if not exists idx_live_trades_deployment on live_trades(deployment_id);
create index if not exists idx_live_trades_status on live_trades(status);
create index if not exists idx_live_trades_created on live_trades(created_at desc);

alter table broker_accounts enable row level security;
alter table live_trades enable row level security;

create policy "Allow all read broker_accounts" on broker_accounts for select using (true);
create policy "Allow all insert broker_accounts" on broker_accounts for insert with check (true);
create policy "Allow all update broker_accounts" on broker_accounts for update using (true);
create policy "Allow all delete broker_accounts" on broker_accounts for delete using (true);

create policy "Allow all read live_trades" on live_trades for select using (true);
create policy "Allow all insert live_trades" on live_trades for insert with check (true);
create policy "Allow all update live_trades" on live_trades for update using (true);
create policy "Allow all delete live_trades" on live_trades for delete using (true);
