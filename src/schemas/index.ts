/**
 * Crucible Strategy Schema — Barrel Export
 *
 * Single import point for all schema types and validators.
 */

// Master schema
export {
  // Schemas
  StrategyMasterSchema,
  StrategyMetaSchema,
  MarketConfigSchema,
  TimeframeConfigSchema,
  ConditionBlockSchema,
  ConditionSchema,
  ExecutionLegSchema,
  ExitRuleSchema,
  ExitRuleTypeEnum,
  RiskManagementSchema,
  SupervisorLimitsSchema,
  UniverseFilterSchema,
  // Enums
  ExchangeEnum,
  AssetClassEnum,
  CandleIntervalEnum,
  IndicatorEnum,
  OperatorEnum,
  InstrumentTypeEnum,
  ActionEnum,
  StrikeModeEnum,
  ExpiryPreferenceEnum,
  OrderTypeEnum,
  ValueModeEnum,
  PositionSizingEnum,
  UniverseSourceEnum,
  StrategyArchetypeEnum,
  // Constants
  DEFAULT_LOT_SIZES,
  HISTORICAL_INDEX_LOT_SCHEDULE,
  getHistoricalLotSize,
  WEEKLY_EXPIRY_SYMBOLS,
  MONTHLY_ONLY_SYMBOLS,
  // Types
  type StrategyMeta,
  type MarketConfig,
  type TimeframeConfig,
  type ConditionBlock,
  type Condition,
  type ExecutionLeg,
  type ExitRule,
  type ExitRuleType,
  type RiskManagement,
  type SupervisorLimits,
  type StrategyMaster,
} from "./masterSchema";

// Archetype sub-schemas
export {
  OptionsSpreadConfigSchema,
  SpreadStructureSchema,
  SpreadLegDefinitionSchema,
  ReEntryRuleSchema,
  SpreadTypeEnum,
  type OptionsSpreadConfig,
  type SpreadStructure,
  type SpreadLegDefinition,
} from "./archetypes/optionsSpreadSchema";

export {
  StraddleStrangleConfigSchema,
  AdjustmentRuleSchema,
  type StraddleStrangleConfig,
  type AdjustmentRule,
} from "./archetypes/optionsStraddleStrangleSchema";

export {
  EquityIntradayScannerConfigSchema,
  type EquityIntradayScannerConfig,
} from "./archetypes/equityIntradayScannerSchema";

export {
  FuturesOiBuildupConfigSchema,
  type FuturesOiBuildupConfig,
} from "./archetypes/futuresOiBuildupSchema";

export {
  EquitySwingMtfConfigSchema,
  type EquitySwingMtfConfig,
} from "./archetypes/equitySwingMtfSchema";

// Synthesis spec
export {
  SynthesisSpecSchema,
  AmbiguityItemSchema,
  ParsedParametersSchema,
  type SynthesisSpec,
  type AmbiguityItem,
  type ParsedParameters,
} from "./synthesisSpec";
