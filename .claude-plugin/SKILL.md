---
name: crucible-quant
description: Use Crucible's 27 local MCP tools (or Crucible Cloud Starter/Pro/Advisor) for quantitative backtesting, live US/India option chains & Greeks, US 30-day Wash-Sale & Tax-Loss Harvesting, portfolio drift rebalancing, and multi-broker BYOK execution.
---

# Crucible Quant & Execution Workflows

All Crucible local MCP tools execute **100% locally** against your own broker credentials (`PAPER_TRADING=true` by default). For 24/7 cloud-synced execution, connect your self-hosted worker (`CRUCIBLE_API_KEY`) to Crucible Cloud (**Starter Free**: 1 live algo; **Pro Trader**: up to 5 live algos + 10Y/options backtesting; **Advisor & Desk**: up to 25 client sleeves). Never execute live orders without an explicit dry-run preview and user confirmation.

## 1. Tax-Loss Harvesting & US 30-Day Wash-Sale Check
1. Call `get_portfolio_holdings` or `manage_brokers` (`action: "holdings"`) to inspect current positions and unrealized P&L.
2. Call `preview_tax_loss_harvest` to identify harvesting candidates while checking the 30-day IRS wash-sale window and suggesting correlated replacement ETFs/equities.
3. Present the exact tax savings, wash-sale flags, and replacement legs before staging any trades.

## 2. Drift Rebalancing (Dry-Run First)
1. Call `manage_portfolio` to review target weights vs. live holdings.
2. Always call `preview_rebalance` first (read-only staged delta orders, zero execution).
3. Only call `run_paper_order` (or live execution after `PAPER_TRADING=false` is explicitly verified) once the user approves the exact delta basket.

## 3. Strategy Synthesis, Backtesting & Overfit Audit
1. Use `synthesize_strategy` to compile plain-English rules into deterministic `StrategyMasterSchema` IR.
2. Run `run_backtest` for historical equity simulation with statutory fees and 1-bar execution lag.
3. Run `run_overfit_audit` (Deflated Sharpe Ratio / PBO) and `run_hrp_allocation` (Hierarchical Risk Parity) before deploying to `manage_deployments`.
