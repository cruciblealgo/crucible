/**
 * Synthesis Spec — Zod
 *
 * AI-generated intermediate strategy interpretation document.
 * Mirrors services/backtest-runner/schemas/synthesis_spec.py
 */

import { z } from "zod";
import { StrategyArchetypeEnum, StrategyMasterSchema } from "./masterSchema";

export const AmbiguityItemSchema = z.object({
  field: z.string().nullable().optional().transform(v => v || "parameters"),
  question: z.string().nullable().optional().transform(v => v || ""),
  suggestion: z.string().nullable().optional().transform(v => v || ""),
  default_value: z.any().nullable().default(null),
});

export const ParsedParametersSchema = z.object({
  assets: z.array(z.string()).default([]),
  timeframes: z.array(z.string()).default([]),
  entry_conditions_summary: z.string().default(""),
  exit_conditions_summary: z.string().default(""),
  leg_structure_summary: z.string().default(""),
  risk_rules_summary: z.string().default(""),
  square_off_rule: z.string().default(""),
});

const FieldSourceLogEntrySchema = z.object({
  source: z.enum(['user_typed', 'user_chip']),
  value: z.string().optional(),
  timestamp: z.string().optional(),
});

export const ComplianceMetadataSchema = z.object({
  all_fields_user_specified: z.boolean().default(false),
  field_source_log: z.record(z.string(), FieldSourceLogEntrySchema).default({}),
});

export const SynthesisSpecSchema = z.object({
  identified_archetype: StrategyArchetypeEnum,
  confidence_score: z.number().min(0).max(1),

  plain_english_summary: z.string().min(10),
  hindi_summary: z.string().nullable().default(null),

  parsed_parameters: ParsedParametersSchema,
  ambiguities_detected: z.array(AmbiguityItemSchema).default([]),
  assumptions_and_clarifications: z.array(AmbiguityItemSchema).optional(),

  unset_required_fields: z.array(z.string()).default([]),
  compliance: ComplianceMetadataSchema.default({ all_fields_user_specified: false, field_source_log: {} }),

  resolved_strategy: StrategyMasterSchema,
});


export type SynthesisSpec = z.infer<typeof SynthesisSpecSchema>;
export type AmbiguityItem = z.infer<typeof AmbiguityItemSchema>;
export type ParsedParameters = z.infer<typeof ParsedParametersSchema>;
export type ComplianceMetadata = z.infer<typeof ComplianceMetadataSchema>;
