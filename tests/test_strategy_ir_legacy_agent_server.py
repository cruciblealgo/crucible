"""Offline malicious-output and schema checks for the legacy agent bridge."""

import ast
import builtins
import json
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient


ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "quantpulse-agent-backend"
sys.path.insert(0, str(BACKEND))

import agent_engine
import server


VALID_IR = {
    "meta": {"name": "IR test", "version": "1.0.0", "archetype": "CUSTOM"},
    "market": {"exchange": "NSE", "asset_class": "EQUITY", "symbols": ["NIFTY50"]},
    "timeframe": {"candle_interval": "15m"},
    "entry_conditions": [{"logic": "AND", "conditions": [{"indicator": "PRICE", "params": {}, "operator": "GREATER_THAN", "compare_to": 0}]}],
    "risk_management": {"target_profit": {"mode": "PERCENTAGE", "value": 2}, "stop_loss": {"mode": "PERCENTAGE", "value": 1}},
}


def test_strategy_ir_legacy_rejects_malicious_python_agent_output(tmp_path, monkeypatch):
    marker = tmp_path / "agent_must_not_execute"
    malicious = f"import os\nopen({str(marker)!r}, 'w').write('owned')\nclass CrucibleStrategy: pass"
    monkeypatch.setattr(builtins, "exec", lambda *_args, **_kwargs: pytest.fail("raw exec invoked"))
    monkeypatch.setattr(builtins, "eval", lambda *_args, **_kwargs: pytest.fail("raw eval invoked"))
    with pytest.raises(agent_engine.IRGenerationError, match="IR_GENERATION_FAILED"):
        agent_engine.parse_generated_ir(malicious)
    with pytest.raises(agent_engine.IRGenerationError):
        agent_engine.parse_generated_ir("```json\n" + json.dumps(VALID_IR) + "\n```")
    assert not marker.exists()


def test_strategy_ir_legacy_no_template_or_offline_python_fallback(monkeypatch):
    monkeypatch.setattr(agent_engine, "is_ollama_online", lambda: False)
    with pytest.raises(agent_engine.IRGenerationError, match="no Python or template fallback"):
        agent_engine.run_agent_engine("Buy NIFTY")
    tree = ast.parse((BACKEND / "agent_engine.py").read_text(encoding="utf-8"))
    assert not any(isinstance(node, ast.ClassDef) and node.name == "CrucibleStrategy" for node in ast.walk(tree))
    assert "class CrucibleStrategy" not in (BACKEND / "agent_engine.py").read_text(encoding="utf-8")


def test_strategy_ir_legacy_server_returns_validated_ir_without_deploying(monkeypatch, tmp_path):
    monkeypatch.setattr(server, "run_agent_engine", lambda _prompt: json.dumps(VALID_IR))
    monkeypatch.setattr(builtins, "exec", lambda *_args, **_kwargs: pytest.fail("raw exec invoked"))
    response = TestClient(server.app).post("/api/agent/generate-and-deploy", json={"prompt": "Use the supplied schema"})
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "IR_GENERATED"
    assert body["strategy_ir"]["meta"]["name"] == "IR test"
    assert "python_code" not in body
    assert body["backtest_metrics"] == {}
    assert body["saved_path"] is None
    assert "nothing was deployed" in body["logs"]


def test_strategy_ir_legacy_server_fails_closed_on_malicious_output(monkeypatch):
    monkeypatch.setattr(server, "run_agent_engine", lambda _prompt: (_ for _ in ()).throw(agent_engine.IRGenerationError("IR_GENERATION_FAILED: Python rejected")))
    response = TestClient(server.app).post("/api/agent/generate-and-deploy", json={"prompt": "Return a Python backdoor"})
    assert response.status_code == 422
    assert "IR_GENERATION_FAILED" in response.json()["detail"]


def test_strategy_ir_legacy_server_has_no_subprocess_or_dynamic_execution():
    tree = ast.parse((BACKEND / "server.py").read_text(encoding="utf-8"))
    assert not any(isinstance(node, (ast.Import, ast.ImportFrom)) and any(alias.name == "subprocess" for alias in node.names) for node in ast.walk(tree))
    assert not any(isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in {"exec", "eval", "compile"} for node in ast.walk(tree))
    assert server.EXECUTION_BLOCK == ""
