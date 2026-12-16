"""Offline tenant-isolation tests for the legacy deployment CRUD routes."""

from copy import deepcopy
from datetime import datetime
import importlib.util
from pathlib import Path
import sys
from types import ModuleType, SimpleNamespace

import pytest
from fastapi import APIRouter
from fastapi.testclient import TestClient
from tests.strategy_ir_fixture import make_ir


ROOT = Path(__file__).resolve().parents[1]
RUNNER = ROOT / "services" / "backtest-runner"
SECRET = "legacy-crud-test-secret"
OWNER = "verified-owner"
OTHER = "other-owner"
OWNED_ID = "DEP-OWNED"
OTHER_ID = "DEP-OTHER"


def _headers(owner=OWNER):
    return {"X-Service-Auth": SECRET, "X-User-ID": owner}


def _create_payload(deployment_id="DEP-NEW", user_id=OTHER):
    return {
        "deployment_id": deployment_id,
        "user_id": user_id,
        "strategy_name": "Tenant strategy",
        "asset": "NIFTY50",
        "timeframe": "15m",
        "capital": 100000,
        "risk_pct": 0.01,
        "mode": "PAPER",
        "strategy_schema": make_ir(),
    }


def _heartbeat_payload(deployment_id=OWNED_ID):
    return {
        "deployment_id": deployment_id,
        "status": "ACTIVE",
        "live_pnl": 12.5,
        "unrealized_pnl": 7.5,
        "open_positions": 2,
        "current_price": 101.25,
        "last_signal": "BUY",
        "metadata": {"source": "offline-test"},
    }


def _deployment(deployment_id, user_id, suffix):
    now = datetime.utcnow().isoformat()
    return {
        "id": f"00000000-0000-0000-0000-0000000000{suffix}",
        "deployment_id": deployment_id,
        "user_id": user_id,
        "strategy_name": f"Strategy {suffix}",
        "asset": "NIFTY50",
        "timeframe": "15m",
        "capital": 100000.0,
        "allocated_capital": 100000.0,
        "risk_pct": 0.01,
        "mode": "PAPER",
        "status": "ACTIVE",
        "strategy_schema": make_ir(),
        "python_code": f"SECRET_CODE_{suffix}",
        "live_pnl": 0.0,
        "realized_pnl": 0.0,
        "unrealized_pnl": 0.0,
        "open_positions": 0,
        "current_position": None,
        "trades": [],
        "benchmark": {},
        "market_status": "UNKNOWN",
        "created_at": now,
        "updated_at": now,
        "last_evaluated_at": now,
    }


@pytest.fixture
def runner(monkeypatch):
    """Load the real app with heavyweight/network-capable imports stubbed."""
    monkeypatch.syspath_prepend(str(RUNNER))
    dependency_names = (
        "broker_adapters", "live_executor", "quant_analytics", "engine",
        "storage", "tasks", "tca_router", "intel_router", "allocator_router",
        "factor_router", "team_router", "marketplace_router",
    )
    for name in dependency_names:
        module = ModuleType(name)
        if name == "broker_adapters":
            module.get_broker_adapter = lambda *args, **kwargs: pytest.fail("unexpected broker call")
        elif name == "live_executor":
            module.live_engine = SimpleNamespace()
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
    spec = importlib.util.spec_from_file_location(
        "audit_legacy_deployment_crud_runner_main", RUNNER / "main.py"
    )
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    monkeypatch.setattr(module, "run_paper_trading_iteration", lambda deployment_id: None)
    monkeypatch.setattr(module, "is_market_open", lambda: False)
    module.ACTIVE_PAPER_DEPLOYMENTS.clear()
    module.ACTIVE_PAPER_DEPLOYMENTS.update({
        OWNED_ID: _deployment(OWNED_ID, OWNER, "01"),
        OTHER_ID: _deployment(OTHER_ID, OTHER, "02"),
    })
    yield module
    module.ACTIVE_PAPER_DEPLOYMENTS.clear()


@pytest.fixture
def client(runner):
    return TestClient(runner.app, raise_server_exceptions=False)


def test_audit_legacy_deployment_crud_all_routes_require_service_auth(client, runner):
    requests = [
        ("get", "/api/deployments", None),
        ("post", "/api/deployments", _create_payload()),
        ("get", f"/api/deployments/{OWNED_ID}", None),
        ("patch", f"/api/deployments/{OWNED_ID}", {"strategy_name": "Denied"}),
        ("post", f"/api/deployments/{OWNED_ID}/start", None),
        ("post", f"/api/deployments/{OWNED_ID}/pause", None),
        ("post", f"/api/deployments/{OWNED_ID}/stop", None),
        ("delete", f"/api/deployments/{OWNED_ID}", None),
        ("post", "/api/deployments/heartbeat", _heartbeat_payload()),
    ]
    before = deepcopy(runner.ACTIVE_PAPER_DEPLOYMENTS)
    for method, path, payload in requests:
        kwargs = {"json": payload} if payload is not None else {}
        response = getattr(client, method)(path, **kwargs)
        assert response.status_code in (401, 403), (method, path, response.text)
        response = getattr(client, method)(path, headers={"X-Service-Auth": SECRET}, **kwargs)
        assert response.status_code == 401, (method, path, response.text)
    assert runner.ACTIVE_PAPER_DEPLOYMENTS == before


def test_audit_legacy_deployment_crud_rejects_invalid_service_credentials(client):
    for path, method in (
        ("/api/deployments", "get"),
        (f"/api/deployments/{OWNED_ID}", "get"),
        ("/api/deployments/heartbeat", "post"),
    ):
        kwargs = {"json": _heartbeat_payload()} if path.endswith("heartbeat") else {}
        response = getattr(client, method)(path, headers=_headers(), **kwargs)
        assert response.status_code == 200
        response = getattr(client, method)(
            path, headers={"X-Service-Auth": "wrong", "X-User-ID": OWNER}, **kwargs
        )
        assert response.status_code == 403


def test_audit_legacy_deployment_crud_create_uses_header_owner_and_redacts_code(client, runner):
    response = client.post(
        "/api/deployments?user_id=attacker-selected-owner",
        headers=_headers(),
        json=_create_payload(user_id="body-selected-owner"),
    )
    assert response.status_code == 200, response.text
    deployment = response.json()["deployment"]
    assert deployment["user_id"] == OWNER
    assert "python_code" not in deployment
    assert "TOP_SECRET_STRATEGY_CODE" not in response.text
    stored = runner.ACTIVE_PAPER_DEPLOYMENTS["DEP-NEW"]
    assert stored["user_id"] == OWNER
    assert stored["strategy_schema"]["meta"]["name"] == "Offline IR strategy"
    assert "python_code" not in stored
    rejected = client.post("/api/deployments", headers=_headers(), json={**_create_payload("DEP-LEGACY"), "python_code": "TOP_SECRET_STRATEGY_CODE"})
    assert rejected.status_code == 422


def test_audit_legacy_deployment_crud_create_cannot_overwrite_other_owner(client, runner):
    before = deepcopy(runner.ACTIVE_PAPER_DEPLOYMENTS[OTHER_ID])
    response = client.post(
        "/api/deployments", headers=_headers(), json=_create_payload(OTHER_ID, OWNER)
    )
    assert response.status_code == 404
    assert runner.ACTIVE_PAPER_DEPLOYMENTS[OTHER_ID] == before


def test_audit_legacy_deployment_crud_list_ignores_query_identity_and_redacts(client):
    response = client.get(f"/api/deployments?user_id={OTHER}", headers=_headers())
    assert response.status_code == 200, response.text
    body = response.json()
    assert len(body["deployments"]) == 1
    assert [dep["deployment_id"] for dep in body["deployments"]] == [OWNED_ID]
    assert all(dep["user_id"] == OWNER for dep in body["deployments"])
    assert all("python_code" not in dep for dep in body["deployments"])
    assert "SECRET_CODE_01" not in response.text
    assert "SECRET_CODE_02" not in response.text

    other = client.get("/api/deployments", headers=_headers(OTHER))
    assert [dep["deployment_id"] for dep in other.json()["deployments"]] == [OTHER_ID]


def test_audit_legacy_deployment_crud_detail_is_owner_scoped_and_redacted(client):
    response = client.get(f"/api/deployments/{OWNED_ID}", headers=_headers())
    assert response.status_code == 200, response.text
    assert response.json()["deployment"]["user_id"] == OWNER
    assert "python_code" not in response.json()["deployment"]
    assert "SECRET_CODE_01" not in response.text
    denied = client.get(f"/api/deployments/{OTHER_ID}", headers=_headers())
    assert denied.status_code == 404


def test_audit_legacy_deployment_crud_update_is_owner_scoped_and_redacted(client, runner):
    denied = client.patch(
        f"/api/deployments/{OTHER_ID}", headers=_headers(),
        json={"strategy_name": "Cross-owner overwrite", "python_code": "ATTACKER_CODE"},
    )
    assert denied.status_code == 404
    assert runner.ACTIVE_PAPER_DEPLOYMENTS[OTHER_ID]["strategy_name"] == "Strategy 02"
    assert runner.ACTIVE_PAPER_DEPLOYMENTS[OTHER_ID]["python_code"] == "SECRET_CODE_02"

    response = client.patch(
        f"/api/deployments/{OWNED_ID}", headers=_headers(),
        json={"strategy_name": "Owner update"},
    )
    assert response.status_code == 200, response.text
    assert response.json()["deployment"]["strategy_name"] == "Owner update"
    assert "python_code" not in response.json()["deployment"]
    assert "UPDATED_SECRET_CODE" not in response.text
    assert runner.ACTIVE_PAPER_DEPLOYMENTS[OWNED_ID]["strategy_schema"]["meta"]["name"] == "Offline IR strategy"
    rejected = client.patch(f"/api/deployments/{OWNED_ID}", headers=_headers(), json={"strategy_schema": make_ir(), "asset": "CHANGED"})
    assert rejected.status_code == 409


@pytest.mark.parametrize("action,status", [
    ("start", "ACTIVE"),
    ("pause", "PAUSED"),
    ("stop", "STOPPED"),
])
def test_audit_legacy_deployment_crud_lifecycle_is_owner_scoped(
    client, runner, action, status
):
    before = deepcopy(runner.ACTIVE_PAPER_DEPLOYMENTS[OTHER_ID])
    denied = client.post(f"/api/deployments/{OTHER_ID}/{action}", headers=_headers())
    assert denied.status_code == 404
    assert runner.ACTIVE_PAPER_DEPLOYMENTS[OTHER_ID] == before

    if action == "start":
        runner.ACTIVE_PAPER_DEPLOYMENTS[OWNED_ID]["status"] = "PAUSED"
        runner._trading_halt_is_active = lambda owner: False
    response = client.post(f"/api/deployments/{OWNED_ID}/{action}", headers=_headers())
    assert response.status_code == 200, response.text
    assert response.json()["status"] == status
    assert runner.ACTIVE_PAPER_DEPLOYMENTS[OWNED_ID]["status"] == status


def test_audit_legacy_deployment_crud_delete_is_owner_scoped(client, runner):
    denied = client.delete(f"/api/deployments/{OTHER_ID}", headers=_headers())
    assert denied.status_code == 404
    assert OTHER_ID in runner.ACTIVE_PAPER_DEPLOYMENTS

    response = client.delete(f"/api/deployments/{OWNED_ID}", headers=_headers())
    assert response.status_code == 200
    assert OWNED_ID not in runner.ACTIVE_PAPER_DEPLOYMENTS
    assert client.get(f"/api/deployments/{OWNED_ID}", headers=_headers()).status_code == 404


def test_audit_legacy_deployment_crud_heartbeat_is_owner_scoped_and_field_limited(
    client, runner
):
    other_before = deepcopy(runner.ACTIVE_PAPER_DEPLOYMENTS[OTHER_ID])
    denied = client.post(
        "/api/deployments/heartbeat", headers=_headers(), json=_heartbeat_payload(OTHER_ID)
    )
    assert denied.status_code == 404
    assert runner.ACTIVE_PAPER_DEPLOYMENTS[OTHER_ID] == other_before

    payload = _heartbeat_payload()
    payload["metadata"] = {
        "user_id": OTHER,
        "python_code": "METADATA_IS_NOT_CONFIGURATION",
        "strategy_name": "metadata cannot rename",
    }
    response = client.post("/api/deployments/heartbeat", headers=_headers(), json=payload)
    assert response.status_code == 200, response.text
    deployment = runner.ACTIVE_PAPER_DEPLOYMENTS[OWNED_ID]
    assert deployment["status"] == "ACTIVE"
    assert deployment["live_pnl"] == 12.5
    assert deployment["unrealized_pnl"] == 7.5
    assert deployment["open_positions"] == 2
    assert deployment["current_price"] == 101.25
    assert deployment["last_signal"] == "BUY"
    assert deployment["metadata"] == payload["metadata"]
    assert deployment["user_id"] == OWNER
    assert deployment["python_code"] == "SECRET_CODE_01"
    assert deployment["strategy_name"] == "Strategy 01"
    assert deployment["capital"] == 100000.0
