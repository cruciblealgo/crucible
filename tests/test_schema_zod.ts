/**
 * Zod Schema Validation Test
 *
 * Loads all 4 reference example JSONs and validates them against
 * StrategyMasterSchema. Run with: npx tsx tests/test_schema_zod.ts
 */

import { readFileSync } from "fs";
import { join } from "path";
import { StrategyMasterSchema } from "../src/schemas/masterSchema";

const DOCS_DIR = join(__dirname, "..", "docs", "schemas");

const EXAMPLE_FILES = [
  "example_nifty_iron_condor.json",
  "example_banknifty_0920_straddle.json",
  "example_equity_orb_volume.json",
  "example_futures_oi_trend.json",
];

function testExample(filename: string): boolean {
  console.log(`\n${"=".repeat(60)}`);
  console.log(`  Validating: ${filename}`);
  console.log(`${"=".repeat(60)}`);

  try {
    const filepath = join(DOCS_DIR, filename);
    const raw = readFileSync(filepath, "utf-8");
    const data = JSON.parse(raw);

    const result = StrategyMasterSchema.parse(data);
    console.log(`  ✅ PASS — Parsed as: ${result.meta.archetype}`);
    console.log(`     Name: ${result.meta.name}`);
    console.log(`     Exchange: ${result.market.exchange}`);
    console.log(`     Symbols: ${JSON.stringify(result.market.symbols)}`);
    console.log(`     Legs: ${result.execution_legs.length}`);

    // Verify margin sequencing
    const buyP = result.execution_legs
      .filter((l) => l.action === "BUY")
      .map((l) => l.margin_sequence_priority);
    const sellP = result.execution_legs
      .filter((l) => l.action === "SELL")
      .map((l) => l.margin_sequence_priority);
    if (buyP.length > 0 && sellP.length > 0) {
      if (Math.max(...buyP) < Math.min(...sellP)) {
        console.log(`     Margin Seq: ✅ BUY(${buyP}) before SELL(${sellP})`);
      } else {
        console.log(`     Margin Seq: ⚠️  BUY(${buyP}) vs SELL(${sellP})`);
      }
    }

    // Log expiry preferences
    for (const leg of result.execution_legs) {
      if (leg.expiry_preference) {
        console.log(`     ${leg.leg_id} Expiry: ${leg.expiry_preference}`);
      }
    }

    return true;
  } catch (err: any) {
    console.log(`  ❌ FAIL — ${err.message || err}`);
    if (err.issues) {
      for (const issue of err.issues) {
        console.log(`     → [${issue.path?.join(".")}] ${issue.message}`);
      }
    }
    return false;
  }
}

// ─── Main ─────────────────────────────────────────────────────────────────────

console.log("\n" + "=".repeat(60));
console.log("  Crucible Zod Schema Validation Suite");
console.log("=".repeat(60));

const results: Record<string, boolean> = {};
for (const filename of EXAMPLE_FILES) {
  results[filename] = testExample(filename);
}

// Summary
console.log("\n" + "=".repeat(60));
console.log("  SUMMARY");
console.log("=".repeat(60));
const passed = Object.values(results).filter(Boolean).length;
const total = EXAMPLE_FILES.length;
for (const [name, ok] of Object.entries(results)) {
  console.log(`  ${ok ? "✅ PASS" : "❌ FAIL"}  ${name}`);
}
console.log(`\n  Result: ${passed}/${total} passed`);
console.log("=".repeat(60));

process.exit(passed === total ? 0 : 1);
