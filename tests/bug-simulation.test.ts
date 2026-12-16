// Test file to simulate and verify bugs in strategy symbol mapping and weight validation.

// --- Symbol Mapping Bug ---
const strategiesWithBug = [
  { strategy_id: "strat-001", strategy_name: "NIFTY Momentum Alpha" },
  { strategy_id: "strat-002", strategy_name: "Bank Nifty High Frequency" },
  { strategy_id: "strat-003", strategy_name: "Crude Oil Mean Reversion" },
];

// ❌ Buggy symbol generation (current behavior)
export const generateSymbolBuggy = (strategyName: string) => {
  return strategyName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 15) || 'NIFTYBEES';
};

// ✅ Fixed symbol generation (proposed behavior)
export const generateSymbolFixed = (strategyName: string, tradingSymbol?: string) => {
  return tradingSymbol || strategyName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 15) || 'NIFTYBEES';
};

// --- Weight Validation Bug ---
// ❌ Buggy validation (no check for min/max strategy weight feasibility)
export const validateWeightsBuggy = (minPct: number, maxPct: number, nStrategies: number) => {
  return {
    isValid: true,  // ❌ Always returns true
    error: undefined,
  };
};

// ✅ Fixed validation
export const validateWeightsFixed = (minPct: number, maxPct: number, nStrategies: number) => {
  if (minPct * nStrategies > 100) {
    return {
      isValid: false,
      error: `min_strategy_pct (${minPct}%) too high for ${nStrategies} strategies. Maximum feasible: ${100 / nStrategies}%`,
    };
  }
  if (maxPct * nStrategies < 100) {
    return {
      isValid: false,
      error: `max_strategy_pct (${maxPct}%) too low for ${nStrategies} strategies. Minimum feasible: ${100 / nStrategies}%`,
    };
  }
  return { isValid: true, error: undefined };
};