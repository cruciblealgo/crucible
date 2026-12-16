"""Offline multi-worker runner state and kill-switch contract coverage."""

from copy import deepcopy
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
from types import ModuleType, SimpleNamespace
import uuid

import pytest
from fastapi import APIRouter, HTTPException
from fastapi.testclient import TestClient
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "services" / "backtest-runner"))
from execution_contract import build_execution_manifest
from tests.strategy_ir_fixture import make_ir


ROOT = Path(__file__).resolve().parents[1]
RUNNER = ROOT / "services" / "backtest-runner"
SECRET = "distributed-offline-secret"
OWNER = "11111111-1111-4111-8111-111111111111"
OTHER = "22222222-2222-4222-8222-222222222222"
BOT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"


def _load_runner(monkeypatch, *, evaluate=True, store=None):
    monkeypatch.syspath_prepend(str(RUNNER))
    for name in (
        "broker_adapters", "live_executor", "quant_analytics", "engine", "storage",
        "tasks", "tca_router", "intel_router", "allocator_router", "factor_router",
        "team_router", "marketplace_router",
    ):
        module = ModuleType(name)
        if name == "broker_adapters":
            module.get_broker_adapter = lambda *args, **kwargs: pytest.fail("unexpected broker request")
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
    monkeypatch.setenv("SUPABASE_URL", "https://shared-store.offline.invalid")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "offline-service-role")
    spec = importlib.util.spec_from_file_location(f"audit_runner_{uuid.uuid4().hex}", RUNNER / "main.py")
    runner = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(runner)
    runner.ACTIVE_PAPER_DEPLOYMENTS.clear()
    if store is not None:
        # A fresh worker must not inherit another worker's requests module stub.
        runner.requests = SimpleNamespace(
            request=store.request,
            get=lambda *args, **kwargs: pytest.fail("unexpected unmocked GET"),
        )
    monkeypatch.setattr(runner, "_trading_halt_is_active", lambda owner: False)
    monkeypatch.setattr(runner, "run_dynamic_sandbox", lambda req: {"metrics": {}})
    if not evaluate:
        monkeypatch.setattr(runner, "run_paper_trading_iteration", lambda *args: None)
    return runner


class SharedRest:
    """Small PostgREST model; refuses any unscoped mutation or real transport."""

    def __init__(self):
        self.rows = {}
        self.calls = []
        self.fail_method = None
        self.fail_reads = 0

    @staticmethod
    def _eq(params, key):
        value = params.get(key, "")
        return str(value)[3:] if str(value).startswith("eq.") else None

    def request(self, method, url, *, params=None, json=None, headers=None, timeout=None):
        params = deepcopy(params or {})
        self.calls.append({"method": method, "params": params, "payload": deepcopy(json), "headers": headers})
        assert url == "https://shared-store.offline.invalid/rest/v1/active_bots"
        assert headers["apikey"] == "offline-service-role"
        assert headers["Authorization"] == "Bearer offline-service-role"
        assert timeout == 8
        if method == self.fail_method:
            return SimpleNamespace(status_code=500, content=b"offline error", json=lambda: {})
        if method != "GET":
            assert self._eq(params, "user_id") is not None or method == "POST"
        if method == "GET":
            owner = self._eq(params, "user_id")
            assert owner is not None
            rows = [deepcopy(row) for row in self.rows.values() if row["user_id"] == owner]
            deployment_id = self._eq(params, "runner_state->>deployment_id")
            if deployment_id is not None:
                rows = [row for row in rows if row.get("runner_state", {}).get("deployment_id") == deployment_id]
            if "or" in params:
                assert params["or"] == f"(id.eq.{BOT_ID},runner_state->>deployment_id.eq.{BOT_ID})"
                rows = [row for row in rows if row["id"] == BOT_ID or row.get("runner_state", {}).get("deployment_id") == BOT_ID]
            if self.fail_reads and rows and all(row.get("status") != "ACTIVE" for row in rows):
                self.fail_reads -= 1
                rows = [{
                    "id": BOT_ID, "user_id": OWNER, "status": "ACTIVE", "mode": "PAPER",
                    "runner_backed": True, "open_positions": 1,
                    "runner_state": {
                        "deployment_id": BOT_ID, "status": "ACTIVE", "open_positions": 1,
                        "current_position": {"qty": 1, "entry_price": 100},
                    },
                }]
            return self._response(rows)
        if method == "POST":
            assert json["id"] not in self.rows, "insert must not overwrite another owner's ID collision"
            row = deepcopy(json)
            self.rows[row["id"]] = row
            return self._response([deepcopy(row)])
        if method == "PATCH":
            matches = [
                row for row in self.rows.values()
                if row["id"] == self._eq(params, "id") and row["user_id"] == self._eq(params, "user_id")
                and (self._eq(params, "status") is None or row["status"] == self._eq(params, "status"))
                and (self._eq(params, "state_revision") is None or int(row.get("state_revision", 0)) == int(self._eq(params, "state_revision")))
                and (self._eq(params, "lease_token") is None or row.get("lease_token") == self._eq(params, "lease_token"))
            ]
            for row in matches:
                row.update(deepcopy(json))
            return self._response(deepcopy(matches))
        if method == "DELETE":
            deleted = [
                row_id for row_id, row in self.rows.items()
                if row_id == self._eq(params, "id") and row["user_id"] == self._eq(params, "user_id")
            ]
            for row_id in deleted:
                del self.rows[row_id]
            return self._response([{"id": row_id} for row_id in deleted])
        raise AssertionError(method)

    @staticmethod
    def _response(rows):
        content = json.dumps(rows).encode()
        return SimpleNamespace(status_code=200, content=content, json=lambda: deepcopy(rows))


@pytest.fixture
def shared(monkeypatch):
    store = SharedRest()
    monkeypatch.setattr(__import__("requests"), "request", store.request)
    monkeypatch.setattr(__import__("requests"), "get", lambda *args, **kwargs: pytest.fail("unexpected unmocked GET"))
    return store


def _headers(owner=OWNER):
    return {"X-Service-Auth": SECRET, "X-User-ID": owner}


def test_audit_runner_distributed_deploy_list_detail_and_kill_use_shared_state(monkeypatch, shared):
    worker_a = _load_runner(monkeypatch, store=shared)
    worker_b = _load_runner(monkeypatch, store=shared)
    worker_c = _load_runner(monkeypatch, store=shared)
    shared.rows[BOT_ID] = {
        "id": BOT_ID, "user_id": OWNER, "strategy_name": "Next-created", "symbol": "NIFTY50",
        "mode": "PAPER", "python_code": "offline", "status": "QUEUED", "live_pnl": 0,
        "realized_pnl": 0, "unrealized_pnl": 0, "open_positions": 0, "current_price": None,
        "entry_price": None, "broker": "PAPER", "timeframe": "15m", "capital": 100000,
        "allocated_capital": 100000, "runner_state": {}, "gcp_dispatched": False, "runner_backed": False,
        "created_at": "2026-01-01T00:00:00+00:00", "updated_at": "2026-01-01T00:00:00+00:00",
    }
    response = TestClient(worker_a.app).post("/deploy/paper", headers=_headers(), json={
        "deployment_id": BOT_ID, "strategy_name": "Shared state", "asset": "NIFTY50",
        "capital": 100000, "mode": "PAPER", "strategy_ir": make_ir(), "asset": "TEST", "timeframe": "15m", "timeframe": "15m",
        "execution_manifest": build_execution_manifest(make_ir()),
    })
    assert response.status_code == 200, response.text
    assert shared.rows[BOT_ID]["id"] == BOT_ID
    assert shared.rows[BOT_ID]["runner_state"]["deployment_id"] == BOT_ID
    assert shared.rows[BOT_ID]["runner_state"]["trades"] == []
    assert worker_a.ACTIVE_PAPER_DEPLOYMENTS == worker_b.ACTIVE_PAPER_DEPLOYMENTS == worker_c.ACTIVE_PAPER_DEPLOYMENTS == {}

    # The deployed worker's memory is empty and never involved in these reads.
    listed = TestClient(worker_b.app).get("/deployments", headers=_headers())
    assert listed.status_code == 200, listed.text
    assert [row["deployment_id"] for row in listed.json()["deployments"]] == [BOT_ID]
    detail = TestClient(worker_b.app).get(f"/deploy/paper/{BOT_ID}", headers=_headers())
    assert detail.status_code == 200, detail.text
    assert detail.json()["deployment"]["strategy_name"] == "Shared state"
    assert "python_code" not in detail.json()["deployment"]

    shared.rows[BOT_ID].update({"current_price": 110, "open_positions": 2, "realized_pnl": 5})
    shared.rows[BOT_ID]["runner_state"].update({
        "current_position": {"entry_price": 100, "qty": 2, "order_type": "BUY"},
        "current_price": 110, "open_positions": 2, "realized_pnl": 5,
    })
    killed = TestClient(worker_c.app).post("/internal/kill-switch", headers=_headers(), json={})
    assert killed.status_code == 200, killed.text
    body = killed.json()
    assert body["success"] is True
    assert body["remaining_open_positions"] == body["remaining_active_deployments"] == body["remaining_workers"] == 0
    assert all(isinstance(body[key], int) for key in ("remaining_open_positions", "remaining_active_deployments", "remaining_workers"))
    assert body["distributed_verification"] is True
    assert body["active_deployments_remaining"] == body["open_positions_remaining"] == []
    assert shared.rows[BOT_ID]["status"] == "STOPPED"
    assert shared.rows[BOT_ID]["open_positions"] == 0
    assert shared.rows[BOT_ID]["runner_state"]["current_position"] is None
    assert shared.rows[BOT_ID]["runner_state"]["realized_pnl"] == 25
    assert all(call["method"] != "POST" for call in shared.calls), "Next-created row must be merged, not reinserted"
    assert all("deployments" not in call["params"] for call in shared.calls)
    detail_after_kill = TestClient(worker_b.app).get(f"/deploy/paper/{BOT_ID}", headers=_headers())
    assert detail_after_kill.status_code == 200, detail_after_kill.text
    assert detail_after_kill.json()["deployment"]["status"] == "STOPPED"
    assert detail_after_kill.json()["deployment"]["realized_pnl"] == 25
    status = TestClient(worker_b.app).post(f"/deploy/status/{BOT_ID}", headers=_headers(), json={"status": "PAUSED"})
    assert status.status_code == 200, status.text
    assert shared.rows[BOT_ID]["status"] == "PAUSED"
    stopped = TestClient(worker_b.app).post(f"/deploy/stop/{BOT_ID}", headers=_headers())
    assert stopped.status_code == 200, stopped.text
    assert shared.rows[BOT_ID]["status"] == "STOPPED"
    assert TestClient(worker_b.app).get(f"/deploy/paper/{BOT_ID}", headers=_headers(OTHER)).status_code == 404


def test_audit_runner_distributed_database_errors_fail_closed(monkeypatch, shared):
    runner = _load_runner(monkeypatch, evaluate=False, store=shared)
    client = TestClient(runner.app, raise_server_exceptions=False)
    shared.fail_method = "GET"
    assert client.get("/deployments", headers=_headers()).status_code == 503
    assert client.get(f"/deploy/paper/{BOT_ID}", headers=_headers()).status_code == 503
    shared.fail_method = None
    shared.rows[BOT_ID] = {
        "id": BOT_ID, "user_id": OWNER, "status": "ACTIVE", "mode": "PAPER", "runner_backed": True,
        "runner_state": {"deployment_id": BOT_ID, "current_position": {"qty": 1, "entry_price": 100}, "open_positions": 1},
        "open_positions": 1, "current_price": 110, "realized_pnl": 0,
    }
    for method in ("GET", "PATCH"):
        shared.fail_method = method
        response = client.post("/internal/kill-switch", headers=_headers(), json={})
        assert response.status_code == 503
        assert response.json().get("success") is not True
    shared.fail_method = None
    shared.fail_reads = 1
    response = client.post("/internal/kill-switch", headers=_headers(), json={})
    assert response.status_code == 200
    assert response.json()["success"] is False
    assert response.json()["remaining_active_deployments"] == 1
    assert response.json()["remaining_open_positions"] == 1


def test_audit_runner_distributed_paused_runner_position_is_closed(monkeypatch, shared):
    runner = _load_runner(monkeypatch, store=shared)
    shared.rows[BOT_ID] = {
        "id": BOT_ID, "user_id": OWNER, "status": "PAUSED", "mode": "PAPER", "runner_backed": True,
        "open_positions": 1, "current_price": 101, "realized_pnl": 0,
        "runner_state": {
            "deployment_id": BOT_ID, "open_positions": 1,
            "current_position": {"qty": 1, "entry_price": 100, "order_type": "BUY"},
        },
    }
    response = TestClient(runner.app).post("/internal/kill-switch", headers=_headers(), json={})
    assert response.status_code == 200, response.text
    assert response.json()["success"] is True
    assert response.json()["positions_closed_count"] == 1
    assert response.json()["deployments_stopped_count"] == 0
    assert shared.rows[BOT_ID]["open_positions"] == 0
    assert shared.rows[BOT_ID]["runner_state"]["current_position"] is None


def test_audit_runner_distributed_concurrent_stop_wins_iteration_write(monkeypatch, shared):
    runner = _load_runner(monkeypatch, evaluate=False, store=shared)
    shared.rows[BOT_ID] = {
        "id": BOT_ID, "user_id": OWNER, "status": "STOPPED", "mode": "PAPER", "runner_backed": True,
        "runner_state": {"deployment_id": BOT_ID, "status": "STOPPED"},
        "open_positions": 0,
    }
    stale = {
        "id": BOT_ID, "deployment_id": BOT_ID, "user_id": OWNER, "status": "ACTIVE",
        "mode": "PAPER", "open_positions": 50, "current_position": {"qty": 50, "entry_price": 100},
    }
    result = runner._save_paper_deployment(stale, OWNER, expected_status="ACTIVE")
    assert result["status"] == "STOPPED"
    assert shared.rows[BOT_ID]["status"] == "STOPPED"
    assert shared.rows[BOT_ID]["open_positions"] == 0
    assert all(call["method"] != "PATCH" for call in shared.calls), "a stopped row must not be reactivated by a stale iteration"


def test_audit_runner_distributed_missing_production_config_cannot_use_memory(monkeypatch, shared):
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("NEXT_PUBLIC_SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_KEY", raising=False)
    monkeypatch.delenv("SUPABASE_KEY", raising=False)
    runner = _load_runner(monkeypatch, evaluate=False, store=shared)
    runner._PAPER_MEMORY_TEST_FIXTURE = False
    runner._REQUIRE_AUTH = True
    for key in (
        "SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY",
        "SUPABASE_SERVICE_KEY", "SUPABASE_KEY",
    ):
        monkeypatch.delenv(key, raising=False)
    with pytest.raises(HTTPException) as denied:
        runner._list_paper_deployments(OWNER)
    assert denied.value.status_code == 503
    assert runner.ACTIVE_PAPER_DEPLOYMENTS == {}


def test_audit_runner_distributed_pytest_cannot_enable_memory_in_normal_python():
    code = (
        "import os,sys; "
        f"sys.path.insert(0,{str(RUNNER)!r}); "
        "os.environ['NODE_ENV']='production'; os.environ['BACKTEST_RUNNER_SECRET']='offline'; "
        "[os.environ.pop(k,None) for k in ('SUPABASE_URL','NEXT_PUBLIC_SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','SUPABASE_SERVICE_KEY','SUPABASE_KEY')]; "
        "import main; assert main._PAPER_MEMORY_TEST_FIXTURE is False"
    )
    environment = dict(os.environ)
    environment["NODE_ENV"] = "production"
    environment["BACKTEST_RUNNER_SECRET"] = "offline"
    for key in ("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SERVICE_KEY", "SUPABASE_KEY"):
        environment.pop(key, None)
    result = subprocess.run([sys.executable, "-c", code], env=environment, capture_output=True, text=True, timeout=30)
    assert result.returncode == 0, result.stderr
