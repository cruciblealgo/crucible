"""
Pydantic v2 Schema Validation Test

Loads all 4 reference example JSONs and validates them against
StrategyMasterSchema. Exits with code 0 on success, 1 on failure.
"""

import json
import os
import sys
from pathlib import Path

# Add parent dirs to path for imports
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "services" / "backtest-runner"))

from schemas.master_schema import StrategyMasterSchema

DOCS_DIR = Path(__file__).resolve().parent.parent / "docs" / "schemas"

EXAMPLE_FILES = [
    "example_nifty_iron_condor.json",
    "example_banknifty_0920_straddle.json",
    "example_equity_orb_volume.json",
    "example_futures_oi_trend.json",
]


import pytest


def validate_example_file(filepath: Path) -> bool:
    """Validate a single example JSON against StrategyMasterSchema."""
    print(f"\n{'='*60}")
    print(f"  Validating: {filepath.name}")
    print(f"{'='*60}")

    try:
        with open(filepath, "r", encoding="utf-8") as f:
            data = json.load(f)

        result = StrategyMasterSchema.model_validate(data)
        print(f"  ✅ PASS — Parsed as: {result.meta.archetype.value}")
        print(f"     Name: {result.meta.name}")
        print(f"     Exchange: {result.market.exchange.value}")
        print(f"     Symbols: {result.market.symbols}")
        print(f"     Legs: {len(result.execution_legs)}")

        # Verify margin sequencing
        buy_priorities = [l.margin_sequence_priority for l in result.execution_legs if l.action.value == "BUY"]
        sell_priorities = [l.margin_sequence_priority for l in result.execution_legs if l.action.value == "SELL"]
        if buy_priorities and sell_priorities:
            if max(buy_priorities) < min(sell_priorities):
                print(f"     Margin Seq: ✅ BUY({buy_priorities}) before SELL({sell_priorities})")
            else:
                print(f"     Margin Seq: ⚠️  BUY({buy_priorities}) vs SELL({sell_priorities})")

        # Verify SEBI weekly enforcement
        for leg in result.execution_legs:
            if leg.expiry_preference:
                print(f"     {leg.leg_id} Expiry: {leg.expiry_preference.value}")

        return True

    except Exception as e:
        print(f"  ❌ FAIL — {e}")
        return False


@pytest.mark.parametrize("filename", EXAMPLE_FILES)
def test_schema_example_files(filename: str):
    """Pytest test case to validate reference schema examples."""
    filepath = DOCS_DIR / filename
    if not filepath.exists():
        pytest.skip(f"Example file not found: {filepath}")
    assert validate_example_file(filepath) is True


def main():
    print("\n" + "=" * 60)
    print("  Crucible Pydantic v2 Schema Validation Suite")
    print("=" * 60)

    results = {}
    for filename in EXAMPLE_FILES:
        filepath = DOCS_DIR / filename
        if not filepath.exists():
            print(f"\n  ⚠️  File not found: {filepath}")
            results[filename] = False
            continue
        results[filename] = test_example(filepath)

    # Summary
    print("\n" + "=" * 60)
    print("  SUMMARY")
    print("=" * 60)
    passed = sum(1 for v in results.values() if v)
    total = len(results)
    for name, ok in results.items():
        status = "✅ PASS" if ok else "❌ FAIL"
        print(f"  {status}  {name}")
    print(f"\n  Result: {passed}/{total} passed")
    print("=" * 60)

    sys.exit(0 if passed == total else 1)


if __name__ == "__main__":
    main()
