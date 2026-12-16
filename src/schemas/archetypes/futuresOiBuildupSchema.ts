/**
 * Futures OI Buildup Sub-Schema — Zod
 *
 * Covers: Long Buildup, Short Covering, Short Buildup, Long Unwinding.
 */

import { z } from "zod";

export const FuturesOiBuildupConfigSchema = z.object({
  buildup_type: z.enum([
    "LONG_BUILDUP", "SHORT_COVERING", "SHORT_BUILDUP", "LONG_UNWINDING",
  ]),
  oi_change_threshold_pct: z.number().positive().default(5.0),
  price_oi_correlation: z.enum(["POSITIVE", "NEGATIVE"]),
  vwap_confirmation_required: z.boolean().default(true),
  cvd_confirmation_required: z.boolean().default(false),
  min_delivery_pct: z.number().min(0).max(100).optional(),
  rollover_cost_threshold: z.number().optional(),
  futures_premium_discount_filter: z
    .enum(["PREMIUM_ONLY", "DISCOUNT_ONLY", "ANY"])
    .default("ANY"),
});

export type FuturesOiBuildupConfig = z.infer<typeof FuturesOiBuildupConfigSchema>;
