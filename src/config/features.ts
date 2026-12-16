/**
 * Crucible Technologies — Feature Flags & Regulatory Compliance Configuration
 * ===========================================================================
 * Controls feature-gating for legacy markets, experimental features, and regional compliance.
 *
 * Compliance Rules:
 * - ENABLE_LEGACY_MARKETS: Hides crypto exchanges (Binance, Delta Exchange, etc.) and MCX commodities
 *   from all public UI and client-facing routes unless explicitly enabled in the environment.
 *   Default: false (to comply with NVIDIA Inception, SEBI/RBI guidelines, and payment processor audits).
 */

export const ENABLE_LEGACY_MARKETS: boolean =
  process.env.NEXT_PUBLIC_ENABLE_LEGACY_MARKETS === 'true' ||
  process.env.ENABLE_LEGACY_MARKETS === 'true' ||
  false;

/**
 * Global Module Feature Flags
 * Controls visibility of unreleased or in-development modules in the live version.
 * Zero core infrastructure is modified; toggle flags to true when ready to publish live.
 */
export const FEATURES = {
  /**
   * Systematic Portfolio Rebalancer & Basket Builder Desk.
   * - Ungated for 1-account free live rebalancing (Starter) and multi-portfolio (Pro/Desk).
   * - Set NEXT_PUBLIC_ENABLE_PORTFOLIO_INVEST=false to disable if needed.
   */
  ENABLE_PORTFOLIO_INVEST:
    process.env.NEXT_PUBLIC_ENABLE_PORTFOLIO_INVEST !== 'false',

  /**
   * Unvalidated / experimental Quant Desk sub-modules (Allocator, Factors, Committee,
   * Marketplace, Team). Core Reality Check tools (/quant-desk/intel, /quant-desk/tca)
   * remain enabled; experimental desks default to false to keep the wedge focused.
   */
  ENABLE_QUANT_DESK_EXTRAS:
    process.env.NEXT_PUBLIC_ENABLE_QUANT_DESK_EXTRAS === 'true' ||
    false,
} as const;
