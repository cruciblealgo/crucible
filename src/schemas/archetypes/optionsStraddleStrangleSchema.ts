/**
 * Options Straddle / Strangle Sub-Schema — Zod
 *
 * Covers: 09:20 Straddles, Strangles, 0-DTE time-decay plays.
 */

import { z } from "zod";

export const AdjustmentRuleSchema = z.object({
  trigger_move_pct: z.number().positive().default(30.0),
  strategy: z
    .enum(["ROLL_UNTESTED_SIDE", "ADD_HEDGE", "DO_NOTHING"])
    .default("ROLL_UNTESTED_SIDE"),
  max_adjustments: z.number().int().min(0).max(5).default(2),
  roll_to: z
    .enum(["NEXT_STRIKE", "SPOT_ATM", "DELTA_NEUTRAL"])
    .default("SPOT_ATM"),
});

export const LegExecutionPolicySchema = z.object({
  entry_order: z.literal("BUY_LEGS_FIRST").default("BUY_LEGS_FIRST"),
  exit_order: z.literal("CLOSE_SHORTS_FIRST").default("CLOSE_SHORTS_FIRST"),
});

export const StraddleStrangleConfigSchema = z.object({
  straddle_width_pct: z.number().nonnegative().default(0.0),
  initial_adjustment_trigger: z.number().positive().default(30.0),
  adjustment_strategy: z
    .enum(["ROLL_UNTESTED_SIDE", "ADD_HEDGE", "DO_NOTHING"])
    .default("ROLL_UNTESTED_SIDE"),
  adjustment_rules: AdjustmentRuleSchema.optional(),
  dte_mode: z.enum(["0DTE", "1DTE", "WEEKLY", "MONTHLY"]).default("0DTE"),
  premium_target_decay_pct: z.number().positive().max(100).default(65.0),
  entry_time_ist: z.string().regex(/^\d{2}:\d{2}$/).default("09:20"),
  combined_premium_sl_multiplier: z.number().gt(1.0).default(1.5),
  leg_execution_policy: LegExecutionPolicySchema.default({
    entry_order: "BUY_LEGS_FIRST",
    exit_order: "CLOSE_SHORTS_FIRST",
  }),
});

export type StraddleStrangleConfig = z.infer<typeof StraddleStrangleConfigSchema>;
export type AdjustmentRule = z.infer<typeof AdjustmentRuleSchema>;
