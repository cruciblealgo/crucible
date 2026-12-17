"""Offline regressions for IR-only agent generation and deterministic execution."""
import ast
import builtins
import importlib.util
import json
import sys
import types
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
RUNNER_DIR = ROOT / "services" / "backtest-runner"
AGENT_PATH = RUNNER_DIR / "agent.py"
if str(RUNNER_DIR) not in sys.path:
    sys.path.insert(0, str(RUNNER_DIR))

from strategy_ir_runtime import validate_strategy_ir


def load_agent(monkeypatch):
    spec = importlib.util.spec_from_file_location(f"agent_ir_test_{id(monkeypatch)}", AGENT_PATH)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader
    spec.loader.exec_module(module)
    runtime = types.ModuleType("strategy_ir_runtime")
    runtime.validate_strategy_ir = validate_strategy_ir
    monkeypatch.setitem(sys.modules, "strategy_ir_runtime", runtime)
    module.PROMPT_AGENT_CACHE.clear()
    for key in ("AZURE_OPENAI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY"):
        monkeypatch.delenv(key, raising=False)
    return module


def valid_ir():
    return {
        "meta": {"name": "IR Momentum", "version": "1.0.0", "description": "Schema-driven momentum.", "archetype": "EQUITY_INTRADAY_EMA_CROSSOVER"},
        "market": {"exchange": "NSE", "asset_class": "EQUITY", "symbols": ["NIFTY50"]},
        "timeframe": {"candle_interval": "15m", "mandatory_square_off": "15:15"},
        "entry_conditions": [{
            "logic": "AND",
            "conditions": [{
                "indicator": "EMA",
                "params": {"period": 20},
                "field": "value",
                "operator": "CROSSES_ABOVE",
                "compare_to": {"indicator": "EMA", "params": {"period": 50}, "field": "value"},
            }],
        }],
        "execution_legs": [{"leg_id": "L1", "instrument_type": "EQUITY", "action": "BUY", "margin_sequence_priority": 1}],
        "risk_management": {
            "target_profit": {"mode": "PERCENTAGE", "value": 2.0},
            "stop_loss": {"mode": "PERCENTAGE", "value": 1.0},
            "position_sizing": "RISK_PERCENTAGE",
            "position_size_value": 1.0,
        },
    }


def source_keys(value):
    if isinstance(value, dict):
        for key, nested in value.items():
            yield key
            yield from source_keys(nested)
    elif isinstance(value, list):
        for nested in value:
            yield from source_keys(nested)


def assert_no_source_payload(value):
    forbidden = {"pythonCode", "python_code", "signalCode", "wrapper_python_code", "pinescriptCode"}
    assert forbidden.isdisjoint(set(source_keys(value)))


def test_production_agent_has_no_dynamic_execution():
    tree = ast.parse(AGENT_PATH.read_text(encoding="utf-8"))
    dynamic_calls = [
        node for node in ast.walk(tree)
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in {"exec", "eval", "compile"}
    ]
    assert not dynamic_calls


def test_provider_failure_never_returns_a_fallback_strategy(monkeypatch):
    agent = load_agent(monkeypatch)
    result = agent.LangGraphStrategyAgent(data_fetcher_fn=lambda **_: pytest.fail("candles must not be fetched without IR")).run(
        prompt="A strategy that no provider can compile", api_key=""
    )

    assert result["success"] is False
    assert result["strategy_ir"] is None
    assert result["strategyName"] == ""
    assert result["errors"]
    assert any("No valid strategy IR was produced" in error for error in result["errors"])
    assert_no_source_payload(result)
    assert agent.PROMPT_AGENT_CACHE == {}


def test_invalid_and_source_model_responses_are_rejected(monkeypatch):
    agent = load_agent(monkeypatch)
    monkeypatch.setenv("AZURE_OPENAI_API_KEY", "offline-test-key")
    responses = iter([
        {"strategy_ir": {"meta": {"name": "Incomplete"}}},
        {"strategy_ir": valid_ir(), "pythonCode": "raise RuntimeError('never execute')"},
        {"strategyName": "Substitute", "pythonCode": "print('not IR')"},
    ])

    class Response:
        status_code = 200

        def json(self):
            payload = next(responses, {"pythonCode": "invalid source response"})
            return {"choices": [{"message": {"content": json.dumps(payload)}}]}

    monkeypatch.setattr(agent.requests, "post", lambda *args, **kwargs: Response())
    result = agent.LangGraphStrategyAgent(data_fetcher_fn=lambda **_: pytest.fail("invalid IR must not run")).run(
        prompt="Reject invalid model output", api_key=""
    )

    assert result["success"] is False
    assert result["strategy_ir"] is None
    assert any("forbidden generated source payload" in error for error in result["errors"])
    assert agent.PROMPT_AGENT_CACHE == {}
    assert_no_source_payload(result)


def test_valid_ir_uses_deterministic_backtest_and_returns_no_source(monkeypatch):
    agent = load_agent(monkeypatch)
    monkeypatch.setenv("AZURE_OPENAI_API_KEY", "offline-test-key")
    candles = types.SimpleNamespace(empty=False)
    calls = []

    engine = types.ModuleType("engine")

    def run_strategy_backtest(strategy_ir, fetched_candles, initial_capital, risk_pct):
        calls.append((strategy_ir, fetched_candles, initial_capital, risk_pct))
        return {
            "metrics": {"totalTrades": 1, "winRate": 50.0, "maxDrawdown": -1.0},
            "equityCurve": [{"date": "2026-01-01", "equity": initial_capital}],
            "drawdownCurve": [],
            "monteCarlo": {},
            "regimes": [],
            "trades": [{"id": "TRD-1"}],
        }

    engine.run_strategy_backtest = run_strategy_backtest
    monkeypatch.setitem(sys.modules, "engine", engine)
    generated = valid_ir()
    response_payload = {"strategyName": "Named IR", "description": "Model rationale.", "strategy_ir": generated}

    class Response:
        status_code = 200

        def json(self):
            return {"choices": [{"message": {"content": json.dumps(response_payload)}}]}

    monkeypatch.setattr(agent.requests, "post", lambda *args, **kwargs: Response())
    result = agent.LangGraphStrategyAgent(data_fetcher_fn=lambda **_: candles).run(
        prompt="Use the supplied schema", asset="NIFTY50", timeframe="15m", capital=125000.0, risk_pct=0.02, api_key=""
    )

    assert result["success"] is True
    assert result["strategy_ir"]["meta"]["name"] == generated["meta"]["name"]
    def strip_default_nulls(value):
        if isinstance(value, dict):
            return {key: strip_default_nulls(child) for key, child in value.items() if child is not None}
        if isinstance(value, list):
            return [strip_default_nulls(child) for child in value]
        return value

    # Optional schema defaults (for example direction=None) may be explicit in
    # validated JSON without changing the submitted IR semantics.
    assert strip_default_nulls(result["strategy_ir"]["entry_conditions"]) == strip_default_nulls(generated["entry_conditions"])
    assert result["strategy_ir"]["regime_filters"] == []
    assert result["strategyName"] == "Named IR"
    assert result["description"] == "Model rationale."
    assert result["metrics"]["totalTrades"] == 1
    assert len(calls) == 1
    assert calls[0][0] == result["strategy_ir"]
    assert calls[0][1:] == (candles, 125000.0, 0.02)
    assert agent.PROMPT_AGENT_CACHE
    cached = next(iter(agent.PROMPT_AGENT_CACHE.values()))
    assert cached["strategy_ir"] == result["strategy_ir"]
    assert_no_source_payload(cached)
    assert_no_source_payload(result)


def test_missing_runtime_dependency_is_reported_without_success(monkeypatch):
    agent = load_agent(monkeypatch)
    real_import = builtins.__import__

    def missing_runtime(name, *args, **kwargs):
        if name == "strategy_ir_runtime":
            raise ModuleNotFoundError("offline missing runtime")
        return real_import(name, *args, **kwargs)

    monkeypatch.delitem(sys.modules, "strategy_ir_runtime")
    monkeypatch.setattr(builtins, "__import__", missing_runtime)
    state = {"strategy_ir": valid_ir(), "error_log": [], "execution_output": None}
    result = agent.executor_node(state, lambda **_: pytest.fail("missing runtime must stop before candle fetch"))
    assert result["execution_output"] is None
    assert "strategy_ir_runtime.validate_strategy_ir" in result["error_log"][-1]
