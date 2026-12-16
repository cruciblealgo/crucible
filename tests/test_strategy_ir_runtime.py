"""Conformance tests for the deterministic IR-only paper runtime."""

from __future__ import annotations

import copy
import os
import sys

import pandas as pd
import pytest

sys.path.insert(
    0,
    os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "services", "backtest-runner")),
)

from engine import IndicatorFeatureMatrix, evaluate_condition_blocks
from paper_trading.executor import StrategyExecutionError, StrategyExecutor
from schemas.master_schema import StrategyMasterSchema
from strategy_ir_runtime import (
    SecurityViolationError,
    StrategyIRValidationError,
    compute_ir_quantity,
    evaluate_ir_decision,
    execute_ir_iteration,
    validate_strategy_ir,
)


def make_ir(**overrides):
    value = {
        "meta": {"name": "IR parity fixture", "version": "2.3.4"},
        "market": {"exchange": "NSE", "asset_class": "EQUITY", "symbols": ["TEST"]},
        "timeframe": {
            "candle_interval": "5m",
            "entry_window": {"start_time": "09:15", "end_time": "15:00"},
            "mandatory_square_off": "15:15",
        },
        "entry_conditions": [
            {
                "logic": "AND",
                "conditions": [
                    {
                        "indicator": "PRICE",
                        "params": {},
                        "operator": "GREATER_THAN",
                        "compare_to": 100,
                    }
                ],
            }
        ],
        "exit_conditions": [],
        "execution_legs": [{"leg_id": "L1", "instrument_type": "EQUITY", "action": "BUY", "order_type": "MARKET"}],
        "risk_management": {
            "target_profit": {"mode": "PERCENTAGE", "value": 2.0},
            "stop_loss": {"mode": "PERCENTAGE", "value": 1.0},
            "position_sizing": "FIXED_QTY",
            "position_size_value": 3,
        },
    }
    for key, override in overrides.items():
        if isinstance(override, dict) and isinstance(value.get(key), dict):
            value[key].update(override)
        else:
            value[key] = override
    return value


def make_frame(closes=(90, 95, 99, 101, 102), start="2026-01-05 09:15"):
    index = pd.date_range(start=start, periods=len(closes), freq="5min")
    return pd.DataFrame(
        {
            "Open": closes,
            "High": [value + 1 for value in closes],
            "Low": [value - 1 for value in closes],
            "Close": closes,
            "Volume": [1000] * len(closes),
        },
        index=index,
    )


@pytest.mark.parametrize(
    "payload",
    [
        "import os; os.system('echo pwned')",
        "__import__('subprocess').run(['whoami'])",
        "class CrucibleStrategy: pass",
        '{"meta": "serialized JSON is deliberately not source"}',
    ],
)
def test_python_and_strings_fail_closed_with_migration_code(payload):
    with pytest.raises(SecurityViolationError) as caught:
        validate_strategy_ir(payload)
    assert caught.value.code == "IR_REQUIRED"
    assert "StrategyMasterSchema" in str(caught.value)
    assert "execute_ir_iteration" in str(caught.value)


@pytest.mark.parametrize(
    "payload",
    [
        {"python_code": "open('secret').read()"},
        {"runner_state": {"strategy_ir": "eval('1 + 1')"}},
        {"strategy_spec": "import socket"},
    ],
)
def test_legacy_code_envelopes_are_security_violations(payload):
    with pytest.raises(SecurityViolationError, match="IR_REQUIRED"):
        validate_strategy_ir(payload)


def test_ir_validation_unwraps_supported_envelopes_and_returns_same_model():
    expected = StrategyMasterSchema.model_validate(make_ir())
    assert validate_strategy_ir(expected) is expected
    for wrapper in (
        {"resolved_strategy": make_ir()},
        {"strategy_spec": make_ir()},
        {"strategy_schema": make_ir()},
        {"schema_": make_ir()},
        {"runner_state": {"strategy_ir": make_ir()}},
    ):
        validated = validate_strategy_ir(copy.deepcopy(wrapper))
        assert isinstance(validated, StrategyMasterSchema)
        assert validated.model_dump() == expected.model_dump()


def test_agent_transport_envelope_preserves_ir_and_rejects_source():
    payload = {
        "strategyName": "Agent IR",
        "description": "Transport metadata only",
        "strategy_ir": make_ir(),
    }
    assert validate_strategy_ir(payload).meta.name == "IR parity fixture"
    payload["pythonCode"] = "raise RuntimeError('must not run')"
    with pytest.raises(SecurityViolationError, match="IR_REQUIRED"):
        validate_strategy_ir(payload)


def test_bad_ir_is_an_error_never_a_generated_or_fallback_strategy():
    with pytest.raises(StrategyIRValidationError, match="IR_INVALID"):
        validate_strategy_ir({"meta": {"name": "not a strategy"}})
    with pytest.raises(StrategyIRValidationError, match="IR_INVALID"):
        evaluate_ir_decision({"entry_conditions": []}, make_frame())
    with pytest.raises(StrategyIRValidationError, match="IR_INVALID"):
        execute_ir_iteration({}, make_frame(), None, 100_000, 0.01)


def test_entry_matches_engine_condition_blocks_exactly():
    ir = make_ir(
        entry_conditions=[
            {
                "logic": "OR",
                "conditions": [
                    {"indicator": "PRICE", "operator": "LESS_THAN", "compare_to": 0},
                    {"indicator": "EMA", "params": {"period": 2}, "operator": "GREATER_THAN", "compare_to": 95},
                ],
            },
            {
                "logic": "AND",
                "conditions": [
                    {
                        "indicator": "PRICE",
                        "operator": "GREATER_THAN",
                        "compare_to": {"indicator": "SMA", "params": {"period": 2}, "field": "value"},
                    }
                ],
            },
        ]
    )
    df = make_frame((100, 98, 99, 102, 104))
    schema = validate_strategy_ir(ir)
    matrix = IndicatorFeatureMatrix(df)
    idx = len(df) - 1
    expected = evaluate_condition_blocks(schema.entry_conditions, matrix, idx)
    assert expected is True
    assert evaluate_ir_decision(schema, df) == "BUY"
    previous_idx = len(df) - 2
    previous_expected = evaluate_condition_blocks(schema.entry_conditions, matrix, previous_idx)
    assert previous_expected is True
    assert evaluate_ir_decision(schema, df.iloc[:-1]) == "BUY"


def test_regime_filter_and_entry_conditions_have_engine_and_semantics():
    ir = make_ir(
        regime_filters=[{
            "logic": "AND",
            "conditions": [{"indicator": "PRICE", "operator": "GREATER_THAN", "compare_to": 200}],
        }]
    )
    df = make_frame()
    assert evaluate_ir_decision(ir, df) is None
    result = execute_ir_iteration(ir, df, None, 100_000, 0.01)
    assert result["diagnostics"]["regime_filters_passed"] is False
    assert result["decision"] is None
    assert result["quantity"] == 0


def test_cross_condition_uses_previous_closed_bar():
    ir = make_ir(
        entry_conditions=[{
            "logic": "AND",
            "conditions": [{"indicator": "PRICE", "operator": "CROSSES_ABOVE", "compare_to": 100}],
        }]
    )
    assert evaluate_ir_decision(ir, make_frame((99, 99, 100, 100, 101))) == "BUY"
    assert evaluate_ir_decision(ir, make_frame((101, 102, 103, 104, 105))) is None


def test_future_mutation_cannot_change_closed_bar_decision_or_quantity():
    df = make_frame((90, 95, 99, 101, 102))
    original = execute_ir_iteration(make_ir(), df.iloc[:4], None, 100_000, 0.01)
    extended = execute_ir_iteration(make_ir(), df, None, 100_000, 0.01)

    changed_future = df.copy()
    changed_future.iloc[-1, changed_future.columns.get_loc("Close")] = 1_000_000
    changed_future.iloc[-1, changed_future.columns.get_loc("High")] = 1_000_001
    changed_future.iloc[-1, changed_future.columns.get_loc("Volume")] = 999_999_999
    at_original_bar = execute_ir_iteration(
        make_ir(), changed_future.iloc[:4], None, 100_000, 0.01
    )
    assert at_original_bar == original
    assert extended["current_index"] == 4
    assert original["current_index"] == 3


def test_explicit_forming_bar_is_not_used_and_no_closed_bar_returns_no_trade():
    df = make_frame((90, 101, 999))
    df["is_closed"] = [True, True, False]
    result = execute_ir_iteration(make_ir(), df, None, 100_000, 0.01)
    assert result["current_index"] == 1
    assert result["price"] == 101
    assert result["decision"] == "BUY"

    forming = make_frame((999,))
    forming["closed"] = [False]
    no_bar = execute_ir_iteration(make_ir(), forming, None, 100_000, 0.01)
    assert no_bar["decision"] is None
    assert no_bar["quantity"] == 0
    assert no_bar["current_index"] == -1
    assert no_bar["diagnostics"]["reason"] == "NO_CLOSED_BARS"


def test_entry_window_and_mandatory_squareoff():
    df = make_frame((101, 101), start="2026-01-05 14:56")
    assert evaluate_ir_decision(make_ir(), df) is None

    after_squareoff = make_frame((101, 101), start="2026-01-05 15:15")
    result = execute_ir_iteration(make_ir(), after_squareoff, None, 100_000, 0.01)
    assert result["decision"] is None
    assert result["diagnostics"]["reason"] == "MANDATORY_SQUARE_OFF_NO_ENTRY"
    assert evaluate_ir_decision(make_ir(), after_squareoff, {"qty": 3}) == "CLOSE"


def test_open_position_only_closes_on_exit_or_squareoff():
    df = make_frame((100.1, 100.05, 100.0))
    df["High"] = df["Close"] + 0.05
    df["Low"] = df["Close"] - 0.05
    df.iloc[-1, df.columns.get_loc("Close")] = 99.99
    position = {"qty": 2, "order_type": "BUY", "entry_price": 100}
    assert evaluate_ir_decision(make_ir(), df, position) is None

    with_exit = make_ir(
        exit_conditions=[{
            "logic": "AND",
            "conditions": [{"indicator": "PRICE", "operator": "LESS_THAN", "compare_to": 100}],
        }]
    )
    result = execute_ir_iteration(with_exit, df, position, 100_000, 0.01)
    assert result["decision"] == "CLOSE"
    assert result["quantity"] == 0
    assert result["diagnostics"]["reason"] == "EXIT_CONDITIONS"
    assert position == {"qty": 2, "order_type": "BUY", "entry_price": 100}


def test_iteration_provenance_price_and_no_mutation():
    df = make_frame()
    snapshot = df.copy(deep=True)
    result = execute_ir_iteration(make_ir(), df, None, 100_000, 0.01)
    assert result["decision"] == "BUY"
    assert result["quantity"] == 3
    assert result["price"] == 102
    assert result["timestamp"] == df.index[-1]
    assert result["current_index"] == len(df) - 1
    assert result["provenance"]["strategy_version"] == "2.3.4"
    assert result["provenance"]["signal_bar_index"] == len(df) - 1
    assert result["provenance"]["condition_evaluator"] == "engine.evaluate_condition_blocks"
    pd.testing.assert_frame_equal(df, snapshot)


@pytest.mark.parametrize("mode", ["FIXED_QTY", "RISK_PERCENTAGE", "KELLY_FRACTION"])
def test_sizing_modes_never_exceed_capital_or_use_fixed_50(mode):
    value = 0.02 if mode == "RISK_PERCENTAGE" else (0.5 if mode == "KELLY_FRACTION" else 7)
    ir = make_ir(risk_management={
        "target_profit": {"mode": "PERCENTAGE", "value": 2},
        "stop_loss": {"mode": "PERCENTAGE", "value": 1},
        "position_sizing": mode,
        "position_size_value": value,
    })
    quantity = compute_ir_quantity(ir, price=100, capital=100_000, risk_pct=0.01)
    expected = {"FIXED_QTY": 7, "RISK_PERCENTAGE": 20, "KELLY_FRACTION": 10}[mode]
    assert quantity == expected
    assert quantity != 50
    assert quantity * 100 <= 100_000


def test_risk_sizing_uses_stop_distance_and_deployment_cap():
    ir = make_ir(risk_management={
        "target_profit": {"mode": "PERCENTAGE", "value": 2},
        "stop_loss": {"mode": "PERCENTAGE", "value": 2},
        "position_sizing": "RISK_PERCENTAGE",
        "position_size_value": 5,
    })
    # Schema asks for 5% risk but deployment risk_pct caps it to 1%: 1,000 / 2 = 500.
    assert compute_ir_quantity(ir, 100, 100_000, 0.01) == 500


def test_fixed_quantity_floors_fraction_and_returns_zero_if_unaffordable():
    ir = make_ir()
    ir["risk_management"]["position_size_value"] = 3.9
    assert compute_ir_quantity(ir, 100, 1_000, 0.01) == 3
    assert compute_ir_quantity(ir, 100, 299, 0.01) == 2
    assert compute_ir_quantity(ir, 100, 99, 0.01) == 0


def test_derivative_lot_sizes_and_overrides_are_honoured_and_capped():
    ir = make_ir(
        market={"exchange": "NFO", "asset_class": "INDEX_OPTIONS", "symbols": ["NIFTY"]},
        execution_legs=[{
            "leg_id": "L1",
            "instrument_type": "CE",
            "action": "BUY",
            "margin_sequence_priority": 1,
            "lot_multiplier": 2,
        }],
    )
    ir["risk_management"]["position_size_value"] = 2
    # Two increments of two current 65-unit NIFTY lots = 260 units.
    assert compute_ir_quantity(ir, 10, 100_000, 0.01) == 260
    # 130 units cost 1,300 and are unaffordable; never force one lot.
    assert compute_ir_quantity(ir, 10, 1_299, 0.01) == 0

    ir["execution_legs"][0]["lot_size_override"] = 25
    assert compute_ir_quantity(ir, 10, 100_000, 0.01) == 100


def test_kelly_requires_a_fraction_not_fabricated_statistics():
    ir = make_ir(risk_management={
        "target_profit": {"mode": "PERCENTAGE", "value": 2},
        "stop_loss": {"mode": "PERCENTAGE", "value": 1},
        "position_sizing": "KELLY_FRACTION",
        "position_size_value": 1.5,
    })
    with pytest.raises(StrategyIRValidationError, match="KELLY_FRACTION"):
        compute_ir_quantity(ir, 100, 100_000, 0.01)


@pytest.mark.parametrize(
    ("price", "capital", "risk_pct"),
    [(0, 1000, 0.01), (-1, 1000, 0.01), (float("nan"), 1000, 0.01),
     (100, 0, 0.01), (100, float("inf"), 0.01), (100, 1000, 0),
     (100, 1000, -0.01), (100, 1000, 1.01), (True, 1000, 0.01)],
)
def test_invalid_sizing_inputs_fail_closed(price, capital, risk_pct):
    with pytest.raises(StrategyIRValidationError, match="IR_SIZING_INVALID"):
        compute_ir_quantity(make_ir(), price, capital, risk_pct)


def test_paper_rejects_derivative_entry_instead_of_treating_it_as_certified():
    ir = make_ir(
        market={"exchange": "NFO", "asset_class": "INDEX_FUTURES", "symbols": ["NIFTY"]},
        execution_legs=[{
            "leg_id": "L1", "instrument_type": "FUTURES", "action": "SELL",
            "margin_sequence_priority": 1,
        }],
    )
    with pytest.raises(StrategyIRValidationError, match="SEMANTICS_UNSUPPORTED"):
        execute_ir_iteration(ir, make_frame(), None, 100_000, 0.01)


def test_short_futures_entry_uses_first_leg_action():
    ir = make_ir(
        market={"exchange": "NFO", "asset_class": "INDEX_FUTURES", "symbols": ["NIFTY"]},
        execution_legs=[{
            "leg_id": "L1", "instrument_type": "FUTURES", "action": "SELL",
            "margin_sequence_priority": 1,
        }],
    )
    from strategy_ir_runtime import _evaluate_with_diagnostics, _compute_sizing
    schema = validate_strategy_ir(ir)
    decision, diagnostics, features = _evaluate_with_diagnostics(schema, make_frame(), None)
    quantity, _ = _compute_sizing(schema, diagnostics["price"] if "price" in diagnostics else 102, 100_000, 0.01)
    assert decision == "SELL"
    assert quantity == 65 * 3  # FIXED_QTY=3; one NIFTY lot is 65 units.


def test_options_paper_execution_is_rejected_not_reduced_to_spot():
    ir = make_ir(
        market={"exchange": "NFO", "asset_class": "INDEX_OPTIONS", "symbols": ["NIFTY"]},
        execution_legs=[{"leg_id": "L1", "instrument_type": "CE", "action": "BUY", "margin_sequence_priority": 1}],
    )
    with pytest.raises(StrategyIRValidationError, match="IR_EVALUATION_UNSUPPORTED"):
        execute_ir_iteration(ir, make_frame(), None, 100_000, 0.01)


def test_stop_and_target_are_enforced_for_open_positions():
    position = {"qty": 2, "order_type": "BUY", "entry_price": 100}
    stopped = execute_ir_iteration(make_ir(), make_frame((100.5, 99.5, 98.5)), position, 100_000, 0.01)
    assert stopped["decision"] == "CLOSE"
    assert stopped["diagnostics"]["reason"] == "STOP_LOSS"
    targeted = execute_ir_iteration(make_ir(), make_frame((100.5, 101.5, 102.5)), position, 100_000, 0.01)
    assert targeted["decision"] == "CLOSE"
    assert targeted["diagnostics"]["reason"] == "TARGET_PROFIT"


def test_executor_accepts_ir_but_never_extracts_or_executes_python():
    executor = StrategyExecutor(make_ir())
    assert executor.user_code is None
    assert executor.evaluate(make_frame()) == "BUY"
    with pytest.raises(StrategyExecutionError, match="PYTHON_EXECUTION_REMOVED"):
        executor.extract_strategy_class()
    with pytest.raises(SecurityViolationError, match="IR_REQUIRED"):
        StrategyExecutor("class CrucibleStrategy: pass")
