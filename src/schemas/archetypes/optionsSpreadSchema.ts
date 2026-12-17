/**
 * Options Spread Sub-Schema — Zod
 *
 * Covers: Iron Condor, Iron Fly, Bull Put, Bear Call, Bull Call, Bear Put,
 *         Jade Lizard, Ratio Spreads.
 */

import { z } from "zod";
import { ActionEnum, StrikeModeEnum } from "../masterSchema";

export const SpreadTypeEnum = z.enum([
  "IRON_CONDOR", "IRON_FLY", "BULL_PUT_SPREAD", "BEAR_CALL_SPREAD",
  "BULL_CALL_SPREAD", "BEAR_PUT_SPREAD", "JADE_LIZARD", "RATIO_SPREAD",
]);

export const SpreadLegDefinitionSchema = z.object({
  leg_id: z.string().regex(/^L\d+$/),
  option_type: z.enum(["CE", "PE"]),
  action: ActionEnum,
  strike_mode: StrikeModeEnum,
  delta_target: z.number().min(0).max(1).optional(),
  offset_points: z.number().optional(),
  description: z.string().default(""),
});

export const ReEntryRuleSchema = z.object({
  enabled: z.boolean().default(false),
  max_re_entries: z.number().int().min(0).max(5).default(1),
  re_entry_condition: z
    .enum(["IMMEDIATE", "WAIT_CANDLE_CLOSE", "PREMIUM_RECOVERY"])
    .default("WAIT_CANDLE_CLOSE"),
  cooldown_seconds: z.number().int().nonnegative().default(120),
});

export const SpreadStructureSchema = z
  .object({
    spread_type: SpreadTypeEnum,
    legs: z.array(SpreadLegDefinitionSchema).min(2).max(6),
    net_credit_target: z.number().nonnegative().optional(),
    max_width_points: z.number().positive().optional(),
  })
  .superRefine((data, ctx) => {
    const minLegs: Record<string, number> = {
      IRON_CONDOR: 4, IRON_FLY: 4, BULL_PUT_SPREAD: 2,
      BEAR_CALL_SPREAD: 2, BULL_CALL_SPREAD: 2, BEAR_PUT_SPREAD: 2,
      JADE_LIZARD: 3, RATIO_SPREAD: 2,
    };
    const required = minLegs[data.spread_type] ?? 2;
    if (data.legs.length < required) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${data.spread_type} requires at least ${required} legs, got ${data.legs.length}.`,
        path: ["legs"],
      });
    }
  });

export const SpreadLegExecutionPolicySchema = z.object({
  entry_order: z.literal("BUY_LEGS_FIRST").default("BUY_LEGS_FIRST"),
  exit_order: z.literal("CLOSE_SHORTS_FIRST").default("CLOSE_SHORTS_FIRST"),
});

export const OptionsSpreadConfigSchema = z.object({
  spread_structure: SpreadStructureSchema,
  wing_relief_sequencing: z.boolean().default(true),
  leg_execution_policy: SpreadLegExecutionPolicySchema.default({
    entry_order: "BUY_LEGS_FIRST",
    exit_order: "CLOSE_SHORTS_FIRST",
  }),
  re_entry_rules: ReEntryRuleSchema.default({
    enabled: false,
    max_re_entries: 1,
    re_entry_condition: "WAIT_CANDLE_CLOSE",
    cooldown_seconds: 120,
  }),
  strike_recenter_threshold_pct: z.number().nonnegative().default(1.5),
});

export type OptionsSpreadConfig = z.infer<typeof OptionsSpreadConfigSchema>;
export type SpreadStructure = z.infer<typeof SpreadStructureSchema>;
export type SpreadLegDefinition = z.infer<typeof SpreadLegDefinitionSchema>;
