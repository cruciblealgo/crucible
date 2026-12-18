"""Offline conformance tests for legacy paper-worker IR migration."""

import ast
import builtins
import importlib.util
import json
import sys
from pathlib import Path

import pandas as pd
import pytest


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "quantpulse-agent-backend"))
_spec = importlib.util.spec_from_file_location("_legacy_credentials_test_support", ROOT / "tests" / "test_audit_legacy_credentials.py")
assert _spec is not None and _spec.loader is not None
_support = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_support)
_load_engine = _support._load_engine

from paper_ir_runtime import (
    IREvaluationError,
    IRMigrationRequired,
    latest_paper_decision,
    load_strategy_ir,
    resolve_paper_quantity,
)


IR = {
    "meta": {"name": "IR test", "version": "1.0.0", "archetype": "CUSTOM"},
    "market": {"exchange": "NSE", "asset_class": "EQUITY", "symbols": ["RELIANCE"]},
    "timeframe": {"candle_interval": "15m"},
    "entry_conditions": [{
        "logic": "AND",
        "conditions": [{"indicator": "PRICE", "params": {}, "operator": "GREATER_THAN", "compare_to": 0}],
    }],
    "execution_legs": [{"leg_id": "L1", "instrument_type": "EQUITY", "action": "BUY", "order_type": "MARKET"}],
    "risk_management": {
        "target_profit": {"mode": "PERCENTAGE", "value": 2},
        "stop_loss": {"mode": "PERCENTAGE", "value": 1},
        "position_sizing": "FIXED_QTY",
        "position_size_value": 2,
    },
}


def candles(late_breakout: bool = False):
    frame = pd.DataFrame(
        [{"Open": 100.0, "High": 100.5, "Low": 99.5, "Close": 100.0, "Volume": 1000} for _ in range(8)],
        index=pd.date_range("2026-01-05 09:15", periods=8, freq="15min"),
    )
    if late_breakout:
        # Signal only on the penultimate close; the final bar must not replay it.
        frame.loc[frame.index[-2], "Close"] = 110.0
        frame.loc[frame.index[-2], "High"] = 110.0
    return frame


def breakout_ir():
    value = json.loads(json.dumps(IR))
    value["entry_conditions"][0]["conditions"][0] = {
        "indicator": "PRICE", "params": {}, "operator": "GREATER_THAN", "compare_to": 105,
    }
    return value


def test_strategy_ir_legacy_never_reads_or_executes_python(tmp_path, monkeypatch):
    marker = tmp_path / "must_not_exist"
    payload = f"open({str(marker)!r}, 'w').write('owned')"
    # Load first-party modules before forbidding dynamic execution. Python's
    # import loader internally uses exec for trusted modules; no payload is loaded.
    import paper_ir_runtime
    paper_ir_runtime.validate_strategy_ir(IR)
    monkeypatch.setattr(builtins, "exec", lambda *_args, **_kwargs: pytest.fail("raw exec invoked"))
    monkeypatch.setattr(builtins, "eval", lambda *_args, **_kwargs: pytest.fail("raw eval invoked"))
    for bot in ({"python_code": payload}, {"runner_state": {"strategy_ir": payload}}):
        with pytest.raises(IRMigrationRequired) as caught:
            load_strategy_ir(bot)
        assert caught.value.code in {"IR_REQUIRED", "IR_MIGRATION_REQUIRED"}
    assert not marker.exists()


def test_strategy_ir_legacy_loads_runner_state_and_rejects_invalid_ir():
    assert load_strategy_ir({"runner_state": {"strategy_ir": IR}})["meta"]["name"] == "IR test"
    assert load_strategy_ir({"runner_state": {"strategy_spec": {"resolved_strategy": IR}}})["market"]["symbols"] == ["RELIANCE"]
    with pytest.raises(IRMigrationRequired):
        # Serialized strings, even JSON-looking ones, are never parsed as IR.
        load_strategy_ir({"runner_state": {"strategy_schema": json.dumps(IR)}})
    with pytest.raises(IRMigrationRequired):
        load_strategy_ir({"runner_state": {"strategy_ir": {"meta": IR["meta"]}}})


def test_strategy_ir_legacy_uses_existing_deterministic_engine_without_replaying_fill():
    first = latest_paper_decision({"runner_state": {"strategy_ir": IR}}, candles())
    second = latest_paper_decision({"runner_state": {"strategy_ir": IR}}, candles())
    assert first == second
    assert first["signal"] == "BUY"
    assert first["entry_signal"] is True
    assert first["entry_price"] == 100
    assert first["archetype"] == "CUSTOM"
    assert resolve_paper_quantity(first, 100000, 100, ir=IR) == 2


def test_strategy_ir_legacy_final_bar_state_determines_entry_and_exit():
    entry = latest_paper_decision({"runner_state": {"strategy_ir": breakout_ir()}}, candles(late_breakout=True))
    assert entry["signal"] == "HOLD"
    assert entry["entry_signal"] is False
    # Exit uses the shared runtime's explicit schema conditions, not backtest fills.
    exit_ir = json.loads(json.dumps(IR))
    exit_ir["exit_conditions"] = [{"logic": "AND", "conditions": [{"indicator": "PRICE", "params": {}, "operator": "GREATER_THAN", "compare_to": 0}]}]
    exited = latest_paper_decision({"runner_state": {"strategy_ir": exit_ir}}, candles(), open_positions=2, entry_price=101.02)
    assert exited["signal"] == "SELL"


def test_strategy_ir_legacy_risk_sizing_and_unsupported_paths_fail_honestly():
    risk_ir = json.loads(json.dumps(IR))
    risk_ir["risk_management"].update({"position_sizing": "RISK_PERCENTAGE", "position_size_value": 1})
    decision = latest_paper_decision({"runner_state": {"strategy_ir": risk_ir}}, candles())
    assert resolve_paper_quantity(decision, 100000, 100, ir=risk_ir) == 1000
    with pytest.raises(IREvaluationError, match="IR_POSITION_SIZING"):
        resolve_paper_quantity({"position_sizing": "KELLY_FRACTION", "position_size_value": 1}, 100000, 100)
    with pytest.raises(IREvaluationError, match="KELLY_FRACTION|IR_POSITION_SIZING"):
        kelly = json.loads(json.dumps(IR))
        kelly["risk_management"].update({"position_sizing": "KELLY_FRACTION", "position_size_value": 1.5})
        resolve_paper_quantity(decision, 100000, 100, ir=kelly)
    options = breakout_ir()
    options["market"]["asset_class"] = "INDEX_OPTIONS"
    with pytest.raises(IREvaluationError, match="Options IR"):
        latest_paper_decision({"runner_state": {"strategy_ir": options}}, candles(late_breakout=True))
    short = json.loads(json.dumps(IR))
    short["market"] = {"exchange": "NFO", "asset_class": "INDEX_FUTURES", "symbols": ["NIFTY"]}
    short["execution_legs"] = [{"leg_id": "L1", "instrument_type": "FUTURES", "action": "SELL", "margin_sequence_priority": 1}]
    with pytest.raises(IREvaluationError, match="Short derivative"):
        latest_paper_decision({"runner_state": {"strategy_ir": short}}, candles())


@pytest.mark.parametrize("relative", ["paper_engine.py", "quantpulse-agent-backend/paper_engine.py"])
def test_strategy_ir_legacy_production_workers_have_no_dynamic_execution(relative):
    tree = ast.parse((ROOT / relative).read_text(encoding="utf-8"))
    forbidden = {
        node.func.id for node in ast.walk(tree)
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in {"exec", "eval", "compile"}
    }
    assert forbidden == set()
    assert "latest_paper_decision(" in (ROOT / relative).read_text(encoding="utf-8")


@pytest.mark.parametrize("relative", ["paper_engine.py", "quantpulse-agent-backend/paper_engine.py"])
def test_strategy_ir_legacy_production_entrypoints_are_retired(relative, monkeypatch):
    """Duplicate production daemons must never read or mutate active ledgers."""
    engine = _load_engine(relative, monkeypatch, [])
    operations = []
    state = {"halted": False, "python_only": False}

    class Query:
        def __init__(self, table):
            self.table = table
            self.operation = None
            self.payload = None

        def select(self, _columns):
            self.operation = "select"
            return self

        def update(self, payload):
            self.operation = "update"
            self.payload = payload
            return self

        def insert(self, payload):
            self.operation = "insert"
            self.payload = payload
            return self

        def eq(self, *_args):
            return self

        def limit(self, *_args):
            return self

        def execute(self):
            if self.table == "active_bots":
                return type("Result", (), {"data": [{
                    "id": "ir-offline-bot", "user_id": "owner", "symbol": "RELIANCE",
                    "strategy_name": "IR", "mode": "PAPER", "broker": "SIMULATED",
                    "python_code": "raise RuntimeError('legacy code must never run')",
                    "runner_state": {} if state["python_only"] else {"strategy_ir": IR},
                }]})()
            if self.table == "user_risk_limits":
                return type("Result", (), {"data": [{"blocked_symbols": ["*ALL_TRADING_HALTED*"] if state["halted"] else []}]})()
            if self.table == "paper_ledgers" and self.operation == "select":
                return type("Result", (), {"data": [{"current_balance": 100000.0, "initial_balance": 100000.0, "open_positions": 0}]})()
            if self.operation in ("update", "insert"):
                operations.append((self.table, self.operation, self.payload))
                return type("Result", (), {"data": []})()
            raise AssertionError(f"Unexpected query {self.table}/{self.operation}")

    engine.supabase = type("DB", (), {"table": lambda *_args: pytest.fail("retired daemon queried Supabase")})()
    engine.broker_feed_service = type("Feed", (), {"get_live_quote": lambda *_args: pytest.fail("retired daemon requested quotes")})()
    monkeypatch.setattr(builtins, "exec", lambda *_args, **_kwargs: pytest.fail("legacy Python executed"))
    with pytest.raises(RuntimeError, match="LEGACY_PAPER_WORKER_RETIRED"):
        engine.run_paper_engine()
    assert operations == []
