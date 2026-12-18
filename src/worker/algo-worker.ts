#!/usr/bin/env node
/**
 * Crucible Community Edition — 24/7 Headless Algo & Rebalance Worker
 * ===================================================================
 * Runs continuously on your own Render, Railway, VPS, AWS EC2, or laptop.
 *
 * 1. Hub-Connected Worker (Recommended):
 *    Set `CRUCIBLE_HUB_URL=https://www.cruciblealgo.com` and `CRUCIBLE_API_KEY=cr_live_...`.
 *    Crucible hosts the Studio, Auth, Backtester, and Database; this worker pulls ONLY
 *    your saved portfolios & deployments and executes them strictly on your own server
 *    using your local BYOK broker keys. Zero local database required.
 *
 * 2. Full Self-Hosted Mode:
 *    Leave `CRUCIBLE_API_KEY` unset and connect to local PostgreSQL (`DATABASE_URL`)
 *    or local SQLite (`./data/crucible-local.db`).
 */

if (!process.env.SELF_HOSTED) {
  process.env.SELF_HOSTED = 'true';
}
if (!process.env.PAPER_TRADING) {
  process.env.PAPER_TRADING = 'true';
}

import { createServiceClient } from '@/lib/supabase/service';
import { isPaperTradingDefault, isSelfHosted } from '@/lib/self-hosted';
import { getUsBrokerAdapter, type UsBrokerCredentials, type UsBrokerId } from '@/lib/execution/us-broker-adapter';
import { createStableOrderIntentId } from '@/lib/execution-idempotency';
import { fetchLiveOptionChain } from '@/lib/options/live-option-chain';
import { resolveIndiaBrokerSubmitterFromEnv } from '@/lib/options/multileg-router';
import {
  evaluateOpenOptionsTick,
  listOpenWorkerOptionsPositions,
  type WorkerOptionsPosition,
} from './options-state-machine';

const POLL_INTERVAL_MS = Math.max(15_000, Number(process.env.WORKER_POLL_INTERVAL_MS || 60_000));
const CONFIG_POLL_INTERVAL_MS = Math.max(30_000, Number(process.env.CONFIG_POLL_INTERVAL_MS || 60_000));
const DEFAULT_DRIFT_PCT = Math.max(0.5, Number(process.env.WORKER_DRIFT_THRESHOLD_PCT || 5));
let shuttingDown = false;
let lastConfigEtag: string | null = null;
let lastConfigFetchAt = 0;
let cachedHubPortfolios: any[] = [];
let cachedHubDeployments: any[] = [];
let hubBackoffUntil = 0;
let hubBackoffMs = 30_000;

function resolveLocalUsBroker(): { broker: UsBrokerId; credentials: UsBrokerCredentials } | null {
  const isPaper = isPaperTradingDefault();
  const alpacaKey = (process.env.ALPACA_API_KEY || '').trim();
  const alpacaSecret = (process.env.ALPACA_SECRET_KEY || process.env.ALPACA_API_SECRET || '').trim();
  if (alpacaKey && alpacaSecret) {
    return {
      broker: 'ALPACA',
      credentials: { apiKey: alpacaKey, apiSecret: alpacaSecret, isPaper },
    };
  }

  const tradierToken = (process.env.TRADIER_ACCESS_TOKEN || '').trim();
  if (tradierToken) {
    return {
      broker: 'TRADIER',
      credentials: {
        accessToken: tradierToken,
        accountHash: (process.env.TRADIER_ACCOUNT_ID || '').trim() || undefined,
        isPaper,
      },
    };
  }

  const publicSecret = (process.env.PUBLIC_API_SECRET || '').trim();
  if (publicSecret) {
    return {
      broker: 'PUBLIC',
      credentials: {
        apiSecret: publicSecret,
        accountHash: (process.env.PUBLIC_ACCOUNT_ID || '').trim() || undefined,
        isPaper,
      },
    };
  }

  const schwabToken = (process.env.SCHWAB_ACCESS_TOKEN || '').trim();
  const schwabAccountHash = (process.env.SCHWAB_ACCOUNT_HASH || '').trim();
  if (schwabToken && schwabAccountHash) {
    return {
      broker: 'SCHWAB',
      credentials: {
        accessToken: schwabToken,
        accountHash: schwabAccountHash,
        isPaper,
      },
    };
  }

  const ibkrToken = (process.env.IBKR_ACCESS_TOKEN || '').trim();
  const ibkrAccountId = (process.env.IBKR_ACCOUNT_ID || '').trim();
  if (ibkrToken && ibkrAccountId) {
    return {
      broker: 'IBKR',
      credentials: {
        accessToken: ibkrToken,
        accountHash: ibkrAccountId,
        isPaper,
      },
    };
  }

  return null;
}

async function fetchHubConfig(hubUrl: string, apiKey: string): Promise<{ portfolios: any[]; deployments: any[]; notModified: boolean }> {
  const now = Date.now();
  if (now < hubBackoffUntil || now - lastConfigFetchAt < CONFIG_POLL_INTERVAL_MS) {
    return { portfolios: cachedHubPortfolios, deployments: cachedHubDeployments, notModified: true };
  }

  const endpoint = `${hubUrl.replace(/\/+$/, '')}/api/worker/config`;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey.trim()}`,
    Accept: 'application/json',
  };
  if (lastConfigEtag) {
    headers['If-None-Match'] = lastConfigEtag;
  }

  const res = await fetch(endpoint, {
    method: 'GET',
    headers,
    signal: AbortSignal.timeout(15_000),
  });

  lastConfigFetchAt = Date.now();

  if (res.status === 429) {
    const retryAfterSec = Number(res.headers.get('retry-after') || 0);
    const delayMs = retryAfterSec > 0 ? retryAfterSec * 1000 : hubBackoffMs;
    hubBackoffUntil = Date.now() + delayMs;
    hubBackoffMs = Math.min(hubBackoffMs * 2, 10 * 60_000);
    throw new Error(`Hub rate-limited (429); backing off for ${Math.ceil(delayMs / 1000)}s`);
  }

  hubBackoffMs = 30_000;
  hubBackoffUntil = 0;

  if (res.status === 304) {
    const etag = res.headers.get('etag');
    if (etag) lastConfigEtag = etag;
    return { portfolios: cachedHubPortfolios, deployments: cachedHubDeployments, notModified: true };
  }

  if (!res.ok) {
    throw new Error(`Hub HTTP ${res.status}`);
  }

  const etag = res.headers.get('etag');
  if (etag) lastConfigEtag = etag;

  const data = await res.json();
  cachedHubPortfolios = Array.isArray(data?.portfolios) ? data.portfolios : [];
  cachedHubDeployments = Array.isArray(data?.deployments) ? data.deployments : [];
  return { portfolios: cachedHubPortfolios, deployments: cachedHubDeployments, notModified: false };
}

async function evaluatePortfolioDriftAndExecute(
  portfolio: any,
  brokerCtx: { broker: UsBrokerId; credentials: UsBrokerCredentials },
  modeLabel: string
) {
  const rawSlots = Array.isArray(portfolio?.slots)
    ? portfolio.slots
    : Array.isArray(portfolio?.allocations)
      ? portfolio.allocations
      : [];
  if (rawSlots.length === 0) return;

  const adapter = getUsBrokerAdapter(brokerCtx.broker);
  const [account, positions, openOrders] = await Promise.all([
    adapter.getAccountState(brokerCtx.credentials),
    adapter.getPositions(brokerCtx.credentials),
    adapter.getOpenOrders(brokerCtx.credentials),
  ]);

  const equity = Number(account?.equity || account?.cash || 0);
  if (!Number.isFinite(equity) || equity <= 0) return;

  const posMap = new Map<string, number>();
  for (const p of positions) {
    posMap.set(String(p.symbol).toUpperCase(), Number(p.quantity || 0));
  }
  const openSymbols = new Set(openOrders.map((o) => String(o.symbol).toUpperCase()));
  const driftThreshold = Number(portfolio?.drift_threshold_pct || DEFAULT_DRIFT_PCT);
  const autoExecute = process.env.WORKER_AUTO_EXECUTE === 'true';
  const dayKey = new Date().toISOString().slice(0, 10);

  for (const slot of rawSlots) {
    const symbol = String(slot?.symbol || slot?.ticker || '').trim().toUpperCase();
    const targetWeight = Number(slot?.weight ?? slot?.targetWeight ?? 0);
    if (!symbol || !Number.isFinite(targetWeight) || targetWeight <= 0) continue;

    const price = await adapter.getLatestQuote(brokerCtx.credentials, symbol).catch(() => 0);
    if (!Number.isFinite(price) || price <= 0) continue;

    const currentQty = posMap.get(symbol) || 0;
    const currentWeight = ((currentQty * price) / equity) * 100;
    const normalizedTarget = targetWeight <= 1 ? targetWeight * 100 : targetWeight;
    const driftPct = Math.abs(normalizedTarget - currentWeight);

    if (driftPct < driftThreshold) continue;

    const targetShares = Math.floor(((normalizedTarget / 100) * equity) / price);
    const deltaShares = targetShares - currentQty;
    if (deltaShares === 0) continue;

    const side = deltaShares > 0 ? 'BUY' : 'SELL';
    const qty = Math.abs(deltaShares);

    if (!autoExecute || openSymbols.has(symbol)) {
      console.log(
        `[crucible-worker] Drift detected | portfolio=${portfolio?.name || portfolio?.id} | ${symbol} drift=${driftPct.toFixed(2)}% | staged=${side} ${qty} @ ~$${price.toFixed(2)} (${modeLabel}, autoExecute=${autoExecute})`
      );
      continue;
    }

    const clientOrderId = createStableOrderIntentId(
      'worker',
      JSON.stringify({ portfolioId: portfolio?.id || 'default', dayKey, symbol, side, qty })
    );

    const existing = await adapter.getOrderByClientId(brokerCtx.credentials, clientOrderId).catch(() => null);
    if (existing) continue;

    const order = await adapter.submitOrder(brokerCtx.credentials, {
      symbol,
      side,
      type: 'MARKET',
      quantity: qty,
      timeInForce: 'DAY',
      clientOrderId,
    });
    console.log(
      `[crucible-worker] Executed ${modeLabel} order | ${side} ${qty} ${symbol} | broker=${brokerCtx.broker} | orderId=${order.id} | status=${order.normalizedStatus}`
    );
  }
}

async function runWorkerTick() {
  const startedAt = new Date().toISOString();
  const modeLabel = isPaperTradingDefault() ? 'PAPER' : 'LIVE';
  const hubUrl = process.env.CRUCIBLE_HUB_URL?.trim();
  const hubKey = process.env.CRUCIBLE_API_KEY?.trim();
  const brokerCtx = resolveLocalUsBroker();

  try {
    let portfolios: any[] = [];
    let activeDeployments = 0;

    if (hubUrl && hubKey) {
      const cfg = await fetchHubConfig(hubUrl, hubKey);
      portfolios = cfg.portfolios;
      activeDeployments = cfg.deployments.filter((d: any) => String(d?.status || '').toUpperCase() === 'ACTIVE').length;
    } else {
      const db = createServiceClient();
      const { data: pRows } = await db
        .from('portfolios')
        .select('*')
        .eq('is_active', true);
      const { data: dRows } = await db
        .from('deployments')
        .select('id, strategy_name, status, mode')
        .eq('status', 'ACTIVE');
      portfolios = Array.isArray(pRows) ? pRows : [];
      activeDeployments = Array.isArray(dRows) ? dRows.length : 0;
    }

    let openOptionsPositions: WorkerOptionsPosition[] = [];
    try {
      openOptionsPositions = listOpenWorkerOptionsPositions();
    } catch {
      openOptionsPositions = [];
    }

    const hasIndiaSubmitter = Boolean(resolveIndiaBrokerSubmitterFromEnv());
    const indiaBroker = !hasIndiaSubmitter
      ? 'NONE'
      : process.env.DHAN_ACCESS_TOKEN?.trim()
      ? 'DHAN'
      : process.env.UPSTOX_ACCESS_TOKEN?.trim()
      ? 'UPSTOX'
      : process.env.ZERODHA_ACCESS_TOKEN?.trim()
      ? 'ZERODHA'
      : 'CONFIGURED';
    console.log(
      `[crucible-worker] ${startedAt} | source=${hubUrl && hubKey ? 'hub' : 'local-db'} | mode=${modeLabel} | us_broker=${brokerCtx?.broker || 'NONE'} | india_options_broker=${indiaBroker} | portfolios=${portfolios.length} | active_deployments=${activeDeployments} | open_options_positions=${openOptionsPositions.length}`
    );

    if (brokerCtx && portfolios.length > 0) {
      for (const p of portfolios) {
        await evaluatePortfolioDriftAndExecute(p, brokerCtx, modeLabel).catch((err) => {
          console.warn(`[crucible-worker] Portfolio eval notice (${p?.id || 'unknown'}):`, err?.message || err);
        });
      }
    }

    // Evaluate open multi-leg options positions (expiry cutoff, combined SL/TP, delta roll)
    if (openOptionsPositions.length > 0) {
      for (const pos of openOptionsPositions) {
        if (pos.state === 'RECOVERY_NEEDED') {
          console.warn(
            `[crucible-worker] Options position ${pos.positionId} (${pos.symbol}) is in RECOVERY_NEEDED: ${pos.lastError || 'manual intervention required'}`
          );
          continue;
        }
        try {
          const chain = await fetchLiveOptionChain({
            symbol: pos.symbol,
            market: pos.market,
            expiry: pos.expiry,
            strikesCount: 24,
          });
          const liveQuotesByContract: Record<
            string,
            { bid: number; ask: number; ltp: number; delta: number; gamma: number; theta: number; vega: number }
          > = {};
          if (chain.ok && chain.strikes.length > 0) {
            for (const leg of pos.legs) {
              const row = chain.strikes.find((r) => r.strike === leg.strike);
              if (!row) continue;
              const isCall = leg.optionType === 'CE';
              liveQuotesByContract[leg.contractSymbol] = {
                bid: isCall ? row.ce_bid : row.pe_bid,
                ask: isCall ? row.ce_ask : row.pe_ask,
                ltp: isCall ? row.ce_ltp : row.pe_ltp,
                delta: isCall ? row.ce_delta : row.pe_delta,
                gamma: isCall ? row.ce_gamma : row.pe_gamma,
                theta: isCall ? row.ce_theta : row.pe_theta,
                vega: isCall ? row.ce_vega : row.pe_vega,
              };
            }
          }

          const tickRes = await evaluateOpenOptionsTick({
            position: pos,
            liveQuotesByContract,
            paperMode: pos.mode === 'PAPER',
          });
          if (tickRes.action !== 'HOLD') {
            console.log(
              `[crucible-worker] Options action=${tickRes.action} | pos=${pos.positionId} (${pos.symbol} ${pos.market}) | netDelta=${tickRes.netDelta.toFixed(2)} | mtm=${tickRes.mtmPnl.toFixed(2)} | ok=${tickRes.dispatchResult?.ok ?? true}${tickRes.dispatchResult?.error ? ` | err=${tickRes.dispatchResult.error}` : ''}`
            );
          }
        } catch (err: any) {
          console.warn(`[crucible-worker] Options eval notice (${pos.positionId}):`, err?.message || err);
        }
      }
    }
  } catch (err: any) {
    console.error(`[crucible-worker] ${startedAt} | tick error:`, err?.message || err);
  }
}

async function main() {
  const hubUrl = process.env.CRUCIBLE_HUB_URL?.trim();
  const hasHubKey = Boolean(process.env.CRUCIBLE_API_KEY?.trim());
  console.log(
    `[crucible-worker] Starting 24/7 headless worker (mode=${hubUrl && hasHubKey ? 'hub-connected' : 'local-db'}, poll=${POLL_INTERVAL_MS}ms, paper_default=${isPaperTradingDefault()}, self_hosted=${isSelfHosted()})`
  );

  await runWorkerTick();

  const timer = setInterval(() => {
    if (!shuttingDown) {
      void runWorkerTick();
    }
  }, POLL_INTERVAL_MS);

  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[crucible-worker] Received ${signal}, shutting down gracefully...`);
    clearInterval(timer);
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[crucible-worker] Fatal startup error:', err);
  process.exit(1);
});
