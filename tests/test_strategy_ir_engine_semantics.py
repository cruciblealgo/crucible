"""Offline regression tests for canonical IR backtest execution semantics."""

from __future__ import annotations

import copy
import os
import sys

import numpy as np
import pandas as pd
import pytest

sys.path.insert(
    0,
    os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "services", "backtest-runner")),
)

from engine import run_strategy_backtest
from quant_analytics import run_monte_carlo
from schemas.master_schema import StrategyMasterSchema
from strategy_ir_runtime import compute_ir_quantity


_original_run_strategy_backtest = run_strategy_backtest


def run_strategy_backtest(*args, **kwargs):
    """Exercise lower-level engine semantics without certifying API support."""
    kwargs["_engine_conformance"] = True
    return _original_run_strategy_backtest(*args, **kwargs)


def make_ir(**risk_overrides):
    """Five-bar equity fixture with a signal at bar 1 and exit at bar 2."""
    return {
        "meta": {
            "name": "Canonical execution fixture",
            "version": "1.0.0",
            "archetype": "EQUITY_INTRADAY_EMA_CROSSOVER",
        },
        "market": {"exchange": "NSE", "asset_class": "EQUITY", "symbols": ["TEST"]},
        "timeframe": {
            "candle_interval": "5m",
            "entry_window": {"start_time": "09:15", "end_time": "15:00"},
            "mandatory_square_off": "15:15",
        },
        "entry_conditions": [{
            "logic": "AND",
            "conditions": [{
                "indicator": "PRICE", "operator": "GREATER_THAN", "compare_to": 100,
            }],
        }],
        "execution_legs": [{"leg_id": "L1", "instrument_type": "EQUITY", "action": "BUY", "order_type": "MARKET"}],
        "exit_conditions": [{
            "logic": "AND",
            "conditions": [{
                "indicator": "PRICE", "operator": "GREATER_THAN", "compare_to": 105,
            }],
        }],
        "risk_management": {
            "target_profit": {"mode": "PERCENTAGE", "value": 50.0},
            "stop_loss": {"mode": "PERCENTAGE", "value": 50.0},
            "position_sizing": "FIXED_QTY",
            "position_size_value": 3.0,
            "breakeven_lock_threshold_pct": 0,
            "max_trades_per_day": 1,
            **risk_overrides,
        },
    }


def make_frame(bars, start="2026-01-05 09:15"):
    """bars contains (Open, High, Low, Close) tuples for completed bars."""
    return pd.DataFrame(
        {
            "Open": [bar[0] for bar in bars],
            "High": [bar[1] for bar in bars],
            "Low": [bar[2] for bar in bars],
            "Close": [bar[3] for bar in bars],
            "Volume": [1000] * len(bars),
        },
        index=pd.date_range(start=start, periods=len(bars), freq="5min"),
    )


def signal_exit_frame():
    return make_frame([
        (99, 100, 98, 99),
        (101, 102, 100, 102),  # signal Close=102
        (108, 109, 107, 108),  # entry Open=108; completed Close=108
        (109, 110, 108, 109),  # future Open must not supply an earlier fill
        (110, 111, 109, 110),
    ])


def test_indicator_reference_entry_is_not_misclassified_as_scheduled():
    ir = make_ir(
        entry_conditions=[{
            "logic": "AND",
            "conditions": [{
                "indicator": "PRICE",
                "operator": "GREATER_THAN",
                "compare_to": {"indicator": "VWAP", "params": {}, "field": "value"},
            }],
        }],
        stop_loss={"mode": "POINTS", "value": 1},
        position_size_value=2,
        exit_conditions=[],
    )
    frame = make_frame([
        (99, 100, 98, 99),
        (101, 102, 100, 102),
        (100, 101, 98, 99),
        (120, 121, 119, 120),
        (121, 122, 120, 121),
    ])
    result = run_strategy_backtest(ir, frame, initial_capital=100_000)
    assert len(result["trades"]) == 1
    trade = result["trades"][0]
    assert trade["entryDate"] == "2026-01-05 09:25"
    assert trade["exit_reason"] == "STOP_LOSS"
    assert trade["exitPrice"] == pytest.approx(99 * 0.9997, abs=0.005)
    assert trade["pnl"] != 0
    assert trade["returnPct"] != 0
    assert trade["pnl"] == pytest.approx(
        ((99 * 0.9997) - (100 * 1.0003)) * 2, abs=0.011
    )


def test_mandatory_square_off_preserves_scalar_pnl():
    ir = make_ir(entry_conditions=[{
        "logic": "AND",
        "conditions": [{"indicator": "PRICE", "operator": "GREATER_THAN", "compare_to": 0}],
    }])
    ir["exit_conditions"] = []
    ir["risk_management"]["target_profit"]["value"] = 500
    ir["risk_management"]["stop_loss"]["value"] = 500
    ir["risk_management"]["position_sizing"] = "FIXED_QTY"
    ir["risk_management"]["position_size_value"] = 3
    ir["timeframe"]["entry_window"] = {"start_time": "09:15", "end_time": "15:15"}
    frame = make_frame([
        (101, 102, 100, 102),
        (108, 109, 107, 108),
        (100, 100, 98, 99),
        (99, 99, 98, 99),
        (99, 99, 98, 99),
    ], start="2026-01-05 15:10")
    trades = run_strategy_backtest(ir, frame, initial_capital=100_000)["trades"]
    trade = next(trade for trade in trades if trade["exit_reason"] == "EOD_SQUAREOFF")
    assert trade["exitPrice"] == pytest.approx(99 * 0.9997, abs=0.005)
    assert trade["pnl"] != 0
    assert trade["returnPct"] != 0


def test_inspection_only_blueprint_fails_before_execution():
    ir = make_ir()
    ir["semantic_status"] = "SEMANTICS_UNSUPPORTED"
    with pytest.raises(ValueError, match="SEMANTICS_UNSUPPORTED"):
        run_strategy_backtest(ir, signal_exit_frame(), initial_capital=100_000)
    validated = StrategyMasterSchema.model_validate(ir)
    with pytest.raises(ValueError, match="SEMANTICS_UNSUPPORTED"):
        run_strategy_backtest(validated, signal_exit_frame(), initial_capital=100_000)


def test_equity_entry_is_next_open_and_signal_exit_is_completed_current_close():
    result = run_strategy_backtest(make_ir(), signal_exit_frame(), initial_capital=100_000)
    assert len(result["trades"]) == 1
    trade = result["trades"][0]

    assert trade["entryDate"] == "2026-01-05 09:25"
    assert trade["entryPrice"] == pytest.approx(108 * 1.0003, abs=0.005)
    assert trade["entryPrice"] != pytest.approx(102)  # never signal-close entry
    assert trade["exitDate"] == trade["entryDate"]
    assert trade["exitPrice"] == pytest.approx(108 * 0.9997, abs=0.005)
    assert trade["exitPrice"] != pytest.approx(109 * 0.9997)
    assert trade["exit_reason"] == "SIGNAL_EXIT"
    assert trade["holding_bars"] == 0
    assert trade["qty"] == 3
    assert trade["pnl"] == pytest.approx(
        ((108 * 0.9997) - (108 * 1.0003)) * 3, abs=0.011
    )


def test_future_bar_mutation_cannot_change_completed_signal_or_fills():
    original = signal_exit_frame()
    first = run_strategy_backtest(make_ir(), original, initial_capital=100_000)
    changed = original.copy()
    changed.iloc[3:, changed.columns.get_loc("Open")] = 50_000
    changed.iloc[3:, changed.columns.get_loc("High")] = 50_100
    changed.iloc[3:, changed.columns.get_loc("Low")] = 49_900
    changed.iloc[3:, changed.columns.get_loc("Close")] = 50_000
    second = run_strategy_backtest(make_ir(), changed, initial_capital=100_000)
    assert second["trades"] == first["trades"]
    assert second["monteCarlo"] == first["monteCarlo"]


def test_stop_uses_closed_range_but_fills_current_close_not_stop_threshold():
    ir = make_ir(
        exit_conditions=[],
        target_profit={"mode": "PERCENTAGE", "value": 50},
        stop_loss={"mode": "POINTS", "value": 1},
        position_sizing="FIXED_QTY",
        position_size_value=2,
    )
    frame = make_frame([
        (99, 100, 98, 99),
        (101, 102, 100, 102),
        (100, 101, 98, 99),  # Low hits 99.03 stop; Close=99 is the fill basis
        (120, 121, 119, 120),
        (121, 122, 120, 121),
    ])
    trade = run_strategy_backtest(ir, frame, initial_capital=100_000)["trades"][0]
    assert trade["exit_reason"] == "STOP_LOSS"
    assert trade["exitPrice"] == pytest.approx(99 * 0.9997, abs=0.005)
    assert trade["exitPrice"] < trade["spot_entry"] - 1
    assert trade["exitDate"] == "2026-01-05 09:25"


def test_target_uses_closed_range_but_fills_current_close_not_target_or_next_open():
    ir = make_ir(
        exit_conditions=[],
        target_profit={"mode": "POINTS", "value": 1},
        stop_loss={"mode": "PERCENTAGE", "value": 50},
        position_size_value=2,
    )
    frame = make_frame([
        (99, 100, 98, 99),
        (101, 102, 100, 102),
        (100, 105, 100, 104),
        (80, 81, 79, 80),
        (81, 82, 80, 81),
    ])
    trade = run_strategy_backtest(ir, frame, initial_capital=100_000)["trades"][0]
    assert trade["exit_reason"] == "TARGET_PROFIT"
    assert trade["exitPrice"] == pytest.approx(104 * 0.9997, abs=0.005)
    assert trade["exitPrice"] > trade["spot_entry"] + 1


@pytest.mark.parametrize("side", ["LONG", "SHORT"])
def test_same_bar_stop_target_tie_is_stop_first_and_close_filled(side):
    is_short = side == "SHORT"
    ir = make_ir(
        exit_conditions=[],
        target_profit={"mode": "POINTS", "value": 1},
        stop_loss={"mode": "POINTS", "value": 1},
        position_size_value=1,
    )
    if is_short:
        ir["market"] = {"exchange": "NFO", "asset_class": "INDEX_FUTURES", "symbols": ["NIFTY"]}
        ir["execution_legs"] = [{
            "leg_id": "L1", "instrument_type": "FUTURES", "action": "SELL",
            "margin_sequence_priority": 2, "lot_size_override": 5,
        }]
        risk_bar = (100, 105, 95, 103)
    else:
        risk_bar = (100, 105, 95, 97)
    frame = make_frame([
        (99, 100, 98, 99), (101, 102, 100, 102), risk_bar,
        (120, 121, 119, 120), (121, 122, 120, 121),
    ])
    trades = run_strategy_backtest(ir, frame, initial_capital=100_000)["trades"]
    assert len(trades) == 1
    trade = trades[0]
    assert trade["type"] == side
    assert trade["exit_reason"] == "STOP_LOSS"
    expected_close = risk_bar[3] * (1.0003 if is_short else 0.9997)
    assert trade["exitPrice"] == pytest.approx(expected_close, abs=0.005)


@pytest.mark.parametrize(
    ("mode", "size_value", "stop_loss", "risk_cap", "expected_quantity"),
    [
        ("FIXED_QTY", 7, {"mode": "PERCENTAGE", "value": 1}, 0.01, 7),
        ("RISK_PERCENTAGE", 1, {"mode": "PERCENTAGE", "value": 2}, 0.01, 46),
        ("KELLY_FRACTION", 0.1, {"mode": "PERCENTAGE", "value": 1}, 0.1, 9),
    ],
)
def test_equity_uses_canonical_sizing_at_actual_fill(mode, size_value, stop_loss, risk_cap, expected_quantity):
    ir = make_ir(
        position_sizing=mode,
        position_size_value=size_value,
        stop_loss=stop_loss,
    )
    trade = run_strategy_backtest(ir, signal_exit_frame(), initial_capital=10_000, risk_pct=risk_cap)["trades"][0]
    fill = 108 * 1.0003
    assert trade["qty"] == compute_ir_quantity(ir, fill, 10_000, risk_cap)
    assert trade["qty"] == expected_quantity
    assert trade["qty"] * fill <= 10_000


def test_kelly_zero_quantity_is_skipped_without_forcing_one_unit():
    ir = make_ir(position_sizing="KELLY_FRACTION", position_size_value=0.01)
    assert compute_ir_quantity(ir, 108 * 1.0003, 10_000, 0.01) == 0
    assert run_strategy_backtest(ir, signal_exit_frame(), initial_capital=10_000)["trades"] == []


def test_futures_lot_multiplier_and_override_flow_through_canonical_sizer():
    ir = make_ir(position_sizing="FIXED_QTY", position_size_value=2)
    ir["market"] = {"exchange": "NFO", "asset_class": "INDEX_FUTURES", "symbols": ["TEST"]}
    ir["execution_legs"] = [{
        "leg_id": "L1", "instrument_type": "FUTURES", "action": "BUY",
        "margin_sequence_priority": 1, "lot_multiplier": 2, "lot_size_override": 5,
    }]
    trade = run_strategy_backtest(ir, signal_exit_frame(), initial_capital=100_000)["trades"][0]
    assert trade["qty"] == 20
    assert trade["qty"] == compute_ir_quantity(ir, 108 * 1.0003, 100_000, 0.01)


def test_atr_risk_sizing_uses_closed_signal_atr_and_actual_fill():
    ir = make_ir(
        position_sizing="RISK_PERCENTAGE",
        position_size_value=1,
        stop_loss={"mode": "ATR_MULTIPLE", "value": 1},
    )
    frame = signal_exit_frame()
    trade = run_strategy_backtest(ir, frame, initial_capital=10_000, risk_pct=0.01)["trades"][0]
    # Signal-bar TR=max(2, 3, 1)=3; earlier bar TR=2, so rolling ATR(14)=2.5.
    expected = int(np.floor((10_000 * 0.01) / 2.5))
    assert trade["qty"] == expected == 40
    assert trade["qty"] == compute_ir_quantity(ir, 108 * 1.0003, 10_000, 0.01, atr=2.5)


def test_unaffordable_equity_is_skipped_without_forced_minimum():
    trades = run_strategy_backtest(make_ir(), signal_exit_frame(), initial_capital=100)["trades"]
    assert trades == []


def test_atr_trailing_exit_uses_range_then_current_close():
    ir = make_ir(
        exit_conditions=[],
        target_profit={"mode": "PERCENTAGE", "value": 50},
        stop_loss={"mode": "PERCENTAGE", "value": 50},
        trailing_sl={"mode": "ATR_MULTIPLE", "value": 0.1},
        position_size_value=1,
    )
    frame = make_frame([
        (99, 100, 98, 99),
        (101, 102, 100, 102),
        (100, 120, 99, 110),
        (105, 106, 100, 101),
        (102, 103, 100, 102),
    ])
    trade = run_strategy_backtest(ir, frame, initial_capital=100_000)["trades"][0]
    assert trade["exit_reason"] == "TRAILING_SL"
    assert trade["exitDate"] == "2026-01-05 09:25"
    assert trade["exitPrice"] == pytest.approx(110 * 0.9997, abs=0.005)


def test_premium_multiplier_on_scalar_ledger_fails_honestly():
    ir = make_ir(stop_loss={"mode": "SL_MULTIPLIER", "value": 1.5})
    with pytest.raises(ValueError, match="BACKTEST_RISK_UNSUPPORTED.*premium/margin"):
        run_strategy_backtest(ir, signal_exit_frame(), initial_capital=100_000)


def monte_carlo_trades():
    return [
        {"id": f"T-{index}", "pnl": pnl, "entryDate": f"2026-01-{index + 1:02d}"}
        for index, pnl in enumerate([100.0, -50.0, 75.0, -25.0, 125.0, 50.0])
    ]


def test_python_monte_carlo_is_reproducible_canonical_and_does_not_touch_global_rng():
    trades = monte_carlo_trades()
    np.random.seed(8675309)
    expected_global = np.random.rand()
    np.random.seed(8675309)

    first = run_monte_carlo(trades, initial_capital=100_000, num_sims=200)
    actual_global = np.random.rand()
    reordered_keys = [{key: value for key, value in reversed(list(trade.items()))} for trade in trades]
    second = run_monte_carlo(reordered_keys, initial_capital=100_000, num_sims=200)

    assert first == second
    assert actual_global == expected_global
    changed = copy.deepcopy(trades)
    changed[-1]["pnl"] += 0.01
    assert run_monte_carlo(changed, initial_capital=100_000, num_sims=200) != first
    assert run_monte_carlo(trades, initial_capital=100_000, num_sims=201) != first


def test_python_monte_carlo_rejects_non_finite_inputs_instead_of_unstable_seeding():
    with pytest.raises(ValueError, match="positive and finite"):
        run_monte_carlo(monte_carlo_trades(), initial_capital=float("nan"))
    with pytest.raises(ValueError, match="positive integer"):
        run_monte_carlo(monte_carlo_trades(), num_sims=0)
    with pytest.raises(ValueError, match="finite"):
        run_monte_carlo([{"pnl": float("nan")}] * 5)
