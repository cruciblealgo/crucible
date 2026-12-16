"""Offline execution-ownership, durable-halt, and runner reconciliation tests."""

import asyncio
from copy import deepcopy
import importlib.util
from pathlib import Path
import sys
from types import ModuleType, SimpleNamespace

import pytest
from fastapi import APIRouter, HTTPException
from fastapi.testclient import TestClient
from tests.strategy_ir_fixture import make_ir


ROOT = Path(__file__).resolve().parents[1]
RUNNER = ROOT / "services" / "backtest-runner"
SECRET = "execution-security-offline-secret"
OWNER = "verified-owner"
OTHER = "other-owner"


def _headers(owner=OWNER):
    return {"X-Service-Auth": SECRET, "X-User-ID": owner}


def _deployment(deployment_id, owner, **overrides):
    value = {
        "id": "00000000-0000-0000-0000-000000000001",
        "deployment_id": deployment_id,
        "user_id": owner,
        "strategy_name": "Offline strategy",
        "asset": "NIFTY50",
        "timeframe": "15m",
        "capital": 100000,
        "risk_pct": 0.01,
        "status": "ACTIVE",
        "mode": "PAPER",
        "python_code": f"PRIVATE_CODE_{deployment_id}",
        "activated_at": "2026-01-01T00:00:00+00:00",
        "live_pnl": 0,
        "realized_pnl": 5,
        "unrealized_pnl": 0,
        "open_positions": 0,
        "current_position": None,
        "trades": [],
        "created_at": "2026-01-01T00:00:00",
        "updated_at": "2026-01-01T00:00:00",
        "allocated_capital": 100000,
        "benchmark": {},
        "market_status": "CLOSED",
    }
    value.update(overrides)
    return value


@pytest.fixture
def runner(monkeypatch):
    monkeypatch.syspath_prepend(str(RUNNER))
    names = (
        "broker_adapters", "live_executor", "quant_analytics", "engine", "storage",
        "tasks", "tca_router", "intel_router", "allocator_router", "factor_router",
        "team_router", "marketplace_router",
    )
    calls = []
    for name in names:
        module = ModuleType(name)
        if name == "broker_adapters":
            module.get_broker_adapter = lambda *args, **kwargs: pytest.fail("unexpected live broker call")
        elif name == "live_executor":
            module.live_engine = SimpleNamespace(
                execute_live_order=lambda **kwargs: calls.append(("order", kwargs)) or {"success": True},
                trigger_emergency_kill_switch=lambda **kwargs: calls.append(("kill", kwargs)) or {"success": True},
            )
        elif name == "quant_analytics":
            module.run_monte_carlo = lambda *args, **kwargs: {}
            module.analyze_market_regimes = lambda *args, **kwargs: {}
        elif name == "engine":
            import engine as real_engine
            module.run_strategy_backtest = lambda *args, **kwargs: {}
            module.IndicatorFeatureMatrix = real_engine.IndicatorFeatureMatrix
            module.evaluate_condition_blocks = real_engine.evaluate_condition_blocks
        elif name == "storage":
            module.get_storage = lambda: SimpleNamespace(read_parquet_safe=lambda path: None)
        elif name == "tasks":
            module.dispatch_backtest = lambda **kwargs: {}
            module.get_task_status = lambda task_id: {}
            module.revoke_task = lambda task_id: True
            module._CELERY_AVAILABLE = False
        else:
            module.router = APIRouter()
        monkeypatch.setitem(sys.modules, name, module)

    monkeypatch.setenv("NODE_ENV", "production")
    monkeypatch.setenv("BACKTEST_RUNNER_SECRET", SECRET)
    for k in ("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SERVICE_KEY", "SUPABASE_KEY"):
        monkeypatch.delenv(k, raising=False)
    # Force every unstubbed halt lookup to fail rather than touch a real service.
    monkeypatch.setattr(__import__("requests"), "get", lambda *args, **kwargs: pytest.fail("unexpected live halt lookup"))
    spec = importlib.util.spec_from_file_location("audit_execution_security_main", RUNNER / "main.py")
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    module.ACTIVE_PAPER_DEPLOYMENTS.clear()
    for store in (module.BROKER_ACCOUNTS, module.RISK_LIMITS, module.USER_SETTINGS, module.STRATEGY_LIBRARY, module.TRADE_LOGS):
        store.clear()
    module._execution_security_test_calls = calls
    yield module
    module.ACTIVE_PAPER_DEPLOYMENTS.clear()


def test_audit_execution_security_deploy_uses_header_rejects_modes_and_redacts(runner, monkeypatch):
    monkeypatch.setattr(runner, "_trading_halt_is_active", lambda owner: False)
    client = TestClient(runner.app, raise_server_exceptions=True)
    strategy_ir = make_ir()
    from execution_contract import build_execution_manifest
    payload = {
        "deployment_id": "DEP-SPOOF",
        "user_id": OTHER,
        "strategy_name": "Owner binding",
        "asset": "TEST",
        "capital": 100000,
        "mode": "PAPER",
        "strategy_ir": strategy_ir,
        "execution_manifest": build_execution_manifest(strategy_ir),
    }
    response = client.post("/deploy/paper", headers=_headers(), json=payload)
    assert response.status_code == 200, response.text
    assert response.json()["mode"] == "PAPER"
    assert response.json()["deployment"]["mode"] == "PAPER"
    assert response.json()["deployment"]["user_id"] == OWNER
    assert "python_code" not in response.json()["deployment"]
    assert "pythonCode" not in response.text
    legacy = client.post("/deploy/paper", headers=_headers(), json={**payload, "python_code": "TOP_SECRET_RUNNER_CODE"})
    assert legacy.status_code == 422
    assert "IR_MIGRATION_REQUIRED" in legacy.text
    assert runner.ACTIVE_PAPER_DEPLOYMENTS["DEP-SPOOF"]["user_id"] == OWNER

    rejected = client.post("/deploy/paper", headers=_headers(), json={**payload, "mode": "LIVE"})
    assert rejected.status_code == 400
    unauthenticated = client.post("/deploy/paper", json=payload)
    assert unauthenticated.status_code in (401, 403)
    no_identity = client.post("/deploy/paper", headers={"X-Service-Auth": SECRET}, json=payload)
    assert no_identity.status_code == 401


def test_audit_execution_security_halt_lookup_uses_service_key_and_fails_closed(runner, monkeypatch):
    monkeypatch.delenv("NEXT_PUBLIC_SUPABASE_ANON_KEY", raising=False)
    monkeypatch.setenv("SUPABASE_URL", "https://offline.invalid")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "offline-service-key")
    seen = {}

    def halted_response(*args, **kwargs):
        seen.update(kwargs)
        return SimpleNamespace(status_code=200, json=lambda: [{"blocked_symbols": ["NIFTY", "*ALL_TRADING_HALTED*"]}])

    monkeypatch.setattr(runner.requests, "get", halted_response)
    assert runner._trading_halt_is_active(OWNER) is True
    assert seen["headers"]["apikey"] == "offline-service-key"
    assert seen["headers"]["Authorization"] == "Bearer offline-service-key"
    assert seen["params"]["user_id"] == f"eq.{OWNER}"
    assert seen["timeout"] == 5
    with pytest.raises(HTTPException) as denied:
        runner._assert_trading_allowed(OWNER)
    assert denied.value.status_code == 423

    monkeypatch.setattr(runner.requests, "get", lambda *args, **kwargs: SimpleNamespace(status_code=500, json=lambda: {}))
    with pytest.raises(HTTPException) as unavailable:
        runner._trading_halt_is_active(OWNER)
    assert unavailable.value.status_code == 503
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY")
    monkeypatch.delenv("SUPABASE_SERVICE_KEY", raising=False)
    monkeypatch.delenv("SUPABASE_KEY", raising=False)
    with pytest.raises(HTTPException) as missing:
        runner._trading_halt_is_active(OWNER)
    assert missing.value.status_code == 503


def test_audit_execution_security_live_order_binds_owner_and_halt_but_killswitch_remains_usable(runner, monkeypatch):
    halted = {"value": True}
    monkeypatch.setattr(runner, "_trading_halt_is_active", lambda owner: halted["value"] and owner == OWNER)
    client = TestClient(runner.app, raise_server_exceptions=True)
    order = {
        "deployment_id": "MANUAL", "user_id": OTHER, "broker_name": "DHAN",
        "credentials": {"offline": True}, "symbol": "NIFTY", "transaction_type": "BUY",
        "qty": 1, "order_type": "MARKET",
    }
    blocked = client.post("/live/order", headers=_headers(), json=order)
    assert blocked.status_code == 423
    assert runner._execution_security_test_calls == []

    # Emergency broker liquidation is not gated by the pre-trade halt.
    stopped = client.post("/live/killswitch", headers=_headers(), json={
        "user_id": OTHER, "broker_name": "DHAN", "credentials": {"offline": True},
    })
    assert stopped.status_code == 200, stopped.text
    assert runner._execution_security_test_calls[-1][0] == "kill"
    assert runner._execution_security_test_calls[-1][1]["user_id"] == OWNER

    halted["value"] = False
    accepted = client.post("/live/order", headers=_headers(), json=order)
    assert accepted.status_code == 200
    assert runner._execution_security_test_calls[-1] == (
        "order", {
            "deployment_id": "MANUAL", "user_id": OWNER, "broker_name": "DHAN",
            "credentials": {"offline": True}, "symbol": "NIFTY", "transaction_type": "BUY",
            "qty": 1, "order_type": "MARKET", "price": 0.0, "compliance_tag": None,
        }
    )

    monkeypatch.setattr(runner, "_trading_halt_is_active", lambda owner: (_ for _ in ()).throw(HTTPException(503, "offline lookup failed")))
    assert client.post("/live/order", headers=_headers(), json=order).status_code == 503
    assert client.post("/live/killswitch", headers=_headers(), json={
        "broker_name": "DHAN", "credentials": {"offline": True},
    }).status_code == 200


def test_audit_execution_security_paper_iteration_and_deploy_enforce_halt(runner, monkeypatch):
    halted = {"value": True}
    monkeypatch.setattr(runner, "_trading_halt_is_active", lambda owner: halted["value"])
    monkeypatch.setattr(runner, "fetch_upstox_data", lambda *args, **kwargs: pytest.fail("halted strategy fetched data"))
    runner.ACTIVE_PAPER_DEPLOYMENTS["OWNED"] = _deployment("OWNED", OWNER)
    runner.run_paper_trading_iteration("OWNED")

    client = TestClient(runner.app, raise_server_exceptions=True)
    response = client.post("/deploy/paper", headers=_headers(), json={
        "user_id": OTHER, "strategy_name": "Blocked", "mode": "PAPER",
    })
    assert response.status_code == 423
    assert len(runner.ACTIVE_PAPER_DEPLOYMENTS) == 1

    monkeypatch.setattr(runner, "_trading_halt_is_active", lambda owner: (_ for _ in ()).throw(HTTPException(503, "offline failure")))
    failed = client.post("/deploy/paper", headers=_headers(), json={"strategy_name": "Blocked", "mode": "PAPER"})
    assert failed.status_code == 503


def test_audit_execution_security_internal_halt_owner_close_and_reconcile(runner):
    client = TestClient(runner.app, raise_server_exceptions=True)
    runner.ACTIVE_PAPER_DEPLOYMENTS.update({
        "LONG": _deployment("LONG", OWNER, current_price=110, open_positions=2, current_position={
            "entry_price": 100, "qty": 2, "order_type": "BUY",
        }),
        "SHORT": _deployment("SHORT", OWNER, current_price=90, open_positions=3, current_position={
            "entry_price": 100, "qty": 3, "order_type": "SELL",
        }),
        "NO_PRICE": _deployment("NO_PRICE", OWNER, current_price=None, open_positions=1, current_position={
            "entry_price": 100, "qty": 1, "order_type": "BUY",
        }),
        "OTHER": _deployment("OTHER", OTHER, current_price=200, open_positions=7, current_position={
            "entry_price": 150, "qty": 7, "order_type": "BUY",
        }),
    })
    other_before = deepcopy(runner.ACTIVE_PAPER_DEPLOYMENTS["OTHER"])
    response = client.post("/internal/kill-switch", headers=_headers(), json={"user_id": OTHER, "broker_name": "PAPER"})
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["success"] is True
    assert body["simulation_only"] is True
    assert body["broker_liquidation_attempted"] is False
    assert set(body["stopped_deployments"]) == {"LONG", "SHORT", "NO_PRICE"}
    assert body["counts"] == {
        "deployments_stopped": 3, "positions_closed": 3, "positions_closed_without_price": 1,
        "remaining_active_deployments": 0, "remaining_open_positions": 0,
    }
    assert body["remaining_active_deployments"] == 0
    assert body["remaining_open_positions"] == 0
    assert body["remaining_workers"] == 0
    assert runner.ACTIVE_PAPER_DEPLOYMENTS["LONG"]["realized_pnl"] == 25
    assert runner.ACTIVE_PAPER_DEPLOYMENTS["SHORT"]["realized_pnl"] == 35
    assert runner.ACTIVE_PAPER_DEPLOYMENTS["NO_PRICE"]["realized_pnl"] == 5
    for deployment_id in ("LONG", "SHORT", "NO_PRICE"):
        deployment = runner.ACTIVE_PAPER_DEPLOYMENTS[deployment_id]
        assert deployment["status"] == "STOPPED"
        assert deployment["open_positions"] == 0
        assert deployment["current_position"] is None
        assert deployment["unrealized_pnl"] == 0
    assert runner.ACTIVE_PAPER_DEPLOYMENTS["OTHER"] == other_before
    # Reconcile responses must remain readable through the pre-existing CRUD schema.
    serialized = client.get("/api/deployments/LONG", headers=_headers())
    assert serialized.status_code == 200, serialized.text
    assert serialized.json()["deployment"]["status"] == "STOPPED"

    # No broker is accepted by default; unsupported integrations are never simulated.
    assert client.post("/internal/kill-switch", headers=_headers(), json={}).status_code == 200
    unsupported = client.post("/internal/kill-switch", headers=_headers(), json={"broker_name": "DHAN"})
    assert unsupported.status_code == 501
    assert client.post("/internal/kill-switch", json={"broker_name": "PAPER"}).status_code in (401, 403)
    assert client.post("/internal/kill-switch", headers={"X-Service-Auth": SECRET}, json={}).status_code == 401


def test_audit_execution_security_crud_spoofed_ids_and_sensitive_redaction(runner):
    client = TestClient(runner.app, raise_server_exceptions=True)
    broker = {
        "user_id": OTHER, "broker_name": "DHAN", "account_id": "OFFLINE-ACCOUNT",
        "api_key": "SECRET_API_KEY", "api_secret": "SECRET_API_SECRET", "access_token": "SECRET_TOKEN",
    }
    response = client.post("/api/broker/accounts", headers=_headers(), json=broker)
    assert response.status_code == 200, response.text
    assert response.json()["user_id"] == OWNER
    assert "SECRET_" not in response.text
    assert client.get("/api/broker/accounts?user_id=other-owner", headers=_headers()).json()["brokers"][0]["user_id"] == OWNER
    assert client.get("/api/broker/accounts/DHAN?user_id=verified-owner", headers=_headers(OTHER)).status_code == 404
    assert client.patch("/api/broker/accounts/DHAN", headers=_headers(OTHER), json={"is_active": False}).status_code == 404
    assert client.delete("/api/broker/accounts/DHAN", headers=_headers(OTHER)).status_code == 404

    limits = client.post("/api/user/risk-limits?user_id=other-owner", headers=_headers(), json={"user_id": OTHER, "blocked_symbols": ["NIFTY"]})
    assert limits.status_code == 200
    assert limits.json()["user_id"] == OWNER
    assert runner.RISK_LIMITS[OWNER]["blocked_symbols"] == ["NIFTY"]
    assert OTHER not in runner.RISK_LIMITS
    settings = client.post("/api/user/settings", headers=_headers(), json={"user_id": OTHER, "theme": "light"})
    assert settings.status_code == 200
    assert settings.json()["user_id"] == OWNER
    assert OTHER not in runner.USER_SETTINGS

    strategy = client.post("/api/strategies", headers=_headers(), json={
        "user_id": OTHER, "name": "Private strategy", "strategy_schema": {"offline": True},
        "python_code": "SECRET_LIBRARY_CODE", "is_public": False,
    })
    assert strategy.status_code == 200, strategy.text
    strategy_id = strategy.json()["id"]
    assert strategy.json()["user_id"] == OWNER
    assert "python_code" not in strategy.json()
    assert "SECRET_LIBRARY_CODE" not in strategy.text
    assert client.get(f"/api/strategies/{strategy_id}", headers=_headers(OTHER)).status_code == 404
    assert client.patch(f"/api/strategies/{strategy_id}", headers=_headers(OTHER), json={"name": "stolen"}).status_code == 404
    assert client.delete(f"/api/strategies/{strategy_id}", headers=_headers(OTHER)).status_code == 404
    assert client.get("/api/strategies?user_id=other-owner", headers=_headers(OTHER)).json()["strategies"] == []

    trade = client.post("/api/trades", headers=_headers(), json={
        "user_id": OTHER, "strategy_id": "S1", "strategy_name": "Offline", "symbol": "NIFTY",
        "action": "BUY", "quantity": 1, "status": "PAPER_RECORDED", "execution_type": "PAPER",
    })
    assert trade.status_code == 200, trade.text
    assert trade.json()["user_id"] == OWNER
    assert client.get("/api/trades?user_id=verified-owner", headers=_headers(OTHER)).json()["trades"] == []
    assert client.get("/api/trades?user_id=other-owner", headers=_headers()).json()["trades"][0]["user_id"] == OWNER


def test_audit_execution_security_broker_test_needs_binding_and_uses_only_request_credentials(runner, monkeypatch):
    captured = {}

    class Adapter:
        def authenticate(self):
            return True

    def adapter(name, credentials):
        captured.update({"name": name, "credentials": credentials})
        return Adapter()

    monkeypatch.setattr(runner, "get_broker_adapter", adapter)
    runner.BROKER_ACCOUNTS[f"{OWNER}:DHAN"] = {"user_id": OWNER, "access_token": "STORED_MUST_NOT_BE_USED"}
    client = TestClient(runner.app, raise_server_exceptions=True)
    payload = {"user_id": OTHER, "broker_name": "DHAN", "account_id": "request-account", "access_token": "request-token"}
    assert client.post("/broker/test", json=payload).status_code in (401, 403)
    response = client.post("/broker/test", headers=_headers(), json=payload)
    assert response.status_code == 200
    assert captured["credentials"]["account_id"] == "request-account"
    assert captured["credentials"]["access_token"] == "request-token"
    assert "STORED_MUST_NOT_BE_USED" not in str(captured)
    response = client.post("/api/broker/test", headers=_headers(), json={**payload, "api_secret": "request-secret"})
    assert response.status_code == 200
    assert captured["credentials"]["api_secret"] == "request-secret"
    assert "STORED_MUST_NOT_BE_USED" not in str(captured)
