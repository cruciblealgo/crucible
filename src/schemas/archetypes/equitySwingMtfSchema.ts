/**
 * Equity Swing / Multi-Timeframe Sub-Schema — Zod
 *
 * Covers: Multi-Timeframe confirmation, VCP, ATR trailing.
 */

import { z } from "zod";
import { CandleIntervalEnum } from "../masterSchema";

const TF_ORDER = ["1m", "3m", "5m", "15m", "30m", "1h", "1d", "1w"] as const;

export const EquitySwingMtfConfigSchema = z
  .object({
    confirmation_timeframe: CandleIntervalEnum.default("1d"),
    entry_timeframe: CandleIntervalEnum.default("1h"),
    vcp_contraction_count: z.number().int().min(1).max(10).optional(),
    vcp_volume_dry_up_pct: z.number().min(0).max(100).optional(),
    atr_trailing_multiplier: z.number().positive().max(10).optional(),
    min_consolidation_days: z.number().int().min(1).optional(),
    breakout_volume_surge: z.number().gt(1.0).optional(),
    relative_strength_filter: z
      .enum(["ABOVE_NIFTY", "TOP_20_PCT", "TOP_10_PCT", "NONE"])
      .default("NONE"),
    max_holding_days: z.number().int().min(1).optional(),
  })
  .superRefine((data, ctx) => {
    const confirmIdx = TF_ORDER.indexOf(data.confirmation_timeframe as typeof TF_ORDER[number]);
    const entryIdx = TF_ORDER.indexOf(data.entry_timeframe as typeof TF_ORDER[number]);
    if (confirmIdx >= 0 && entryIdx >= 0 && confirmIdx < entryIdx) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Confirmation timeframe (${data.confirmation_timeframe}) must be >= entry timeframe (${data.entry_timeframe}).`,
        path: ["confirmation_timeframe"],
      });
    }
  });

export type EquitySwingMtfConfig = z.infer<typeof EquitySwingMtfConfigSchema>;
