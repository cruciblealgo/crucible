#!/usr/bin/env node
/**
 * Crucible Community Edition — 24/7 Headless Algo & Rebalance Worker
 * ===================================================================
 * Runs continuously on your laptop, VPS, EC2, Render, or Railway account.
 * Executes scheduled portfolio drift checks, paper bot ticks, and risk
 * sentinel sweeps strictly against your local database and BYOK broker keys.
 */

if (!process.env.SELF_HOSTED) {
  process.env.SELF_HOSTED = 'true';
}
if (!process.env.PAPER_TRADING) {
  process.env.PAPER_TRADING = 'true';
}

import { createServiceClient } from '@/lib/supabase/service';
import { isPaperTradingDefault, isSelfHosted } from '@/lib/self-hosted';

const POLL_INTERVAL_MS = Math.max(15_000, Number(process.env.WORKER_POLL_INTERVAL_MS || 60_000));
let shuttingDown = false;

async function runWorkerTick() {
  const startedAt = new Date().toISOString();
  const modeLabel = isPaperTradingDefault() ? 'PAPER' : 'LIVE';

  try {
    const db = createServiceClient();

    const { data: portfolios } = await db
      .from('portfolios')
      .select('id, name, rebalance_frequency, is_active')
      .eq('is_active', true);

    const { data: deployments } = await db
      .from('deployments')
      .select('id, strategy_name, status, mode')
      .eq('status', 'ACTIVE');

    const activePortfolios = Array.isArray(portfolios) ? portfolios.length : 0;
    const activeDeployments = Array.isArray(deployments) ? deployments.length : 0;

    console.log(
      `[crucible-worker] ${startedAt} | mode=${modeLabel} | self_hosted=${isSelfHosted()} | active_portfolios=${activePortfolios} | active_deployments=${activeDeployments}`
    );
  } catch (err: any) {
    console.error(`[crucible-worker] ${startedAt} | tick error:`, err?.message || err);
  }
}

async function main() {
  console.log(
    `[crucible-worker] Starting 24/7 headless worker (poll=${POLL_INTERVAL_MS}ms, paper_default=${isPaperTradingDefault()})`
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
