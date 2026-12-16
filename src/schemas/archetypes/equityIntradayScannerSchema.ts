/**
 * Equity Intraday Scanner Sub-Schema — Zod
 *
 * Covers: ORB, Supertrend, VWAP Pullback, Multi-EMA Crossover, RSI Surge, MACD.
 */

import { z } from "zod";
import { UniverseFilterSchema } from "../masterSchema";

export const EquityIntradayScannerConfigSchema = z.object({
  scanner_universe: UniverseFilterSchema.default({ source: "NIFTY_200" }),
  orb_period_minutes: z.number().int().min(1).max(60).default(15),
  breakout_confirmation: z
    .enum(["CLOSE_ABOVE", "HIGH_ABOVE"])
    .default("CLOSE_ABOVE"),
  volume_multiplier_threshold: z.number().positive().default(2.0),
  pre_market_gap_filter_pct: z.number().nonnegative().optional(),
  atr_filter_min: z.number().positive().optional(),
  max_spread_pct: z.number().nonnegative().default(0.1),
  mandatory_square_off_time: z.string().regex(/^\d{2}:\d{2}$/).default("15:15"),
});

export type EquityIntradayScannerConfig = z.infer<typeof EquityIntradayScannerConfigSchema>;
