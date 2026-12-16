"""Offline deployment-lifecycle tests; no network calls or environment files."""

from pathlib import Path
import sys
from types import ModuleType, SimpleNamespace

import pytest


ROOT = Path(__file__).resolve().parents[1]
RUNNER = ROOT / "services" / "backtest-runner"
if str(RUNNER) not in sys.path:
    sys.path.insert(0, str(RUNNER))


class _NoopRouter:
    def __init__(self):
        from fastapi import APIRouter
        self.router = APIRouter()


@pytest.fixture
def runner(monkeypatch):
    """Import the real routes with heavyweight runtime dependencies stubbed."""
    for name in (
        "broker_adapters", "live_executor", "quant_analytics", "engine",
        "storage", "tasks", "tca_router", "intel_router", "allocator_router",
        "factor_router", "team_router", "marketplace_router",
    ):
        if name in sys.modules:
            continue
        module = ModuleType(name)
        if name == "broker_adapters":
            module.get_broker_adapter = lambda *args, **kwargs: None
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
            module.router = _NoopRouter().router
        monkeypatch.setitem(sys.modules, name, module)

    monkeypatch.setenv("NODE_ENV", "production")
    monkeypatch.setenv("BACKTEST_RUNNER_SECRET", "audit-lifecycle-secret")
    for k in ("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SERVICE_KEY", "SUPABASE_KEY"):
        monkeypatch.delenv(k, raising=False)
    sys.modules.pop("main", None)
    import importlib.util
    spec = importlib.util.spec_from_file_location("audit_deployment_runner_main", RUNNER / "main.py")
    main = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(main)
    monkeypatch.setattr(main, "run_paper_trading_iteration", lambda deployment_id: None)
    main.ACTIVE_PAPER_DEPLOYMENTS.clear()
    main.ACTIVE_PAPER_DEPLOYMENTS["owned"] = {
        "id": "owned", "user_id": "verified-owner", "status": "ACTIVE",
        "mode": "PAPER", "python_code": "SECRET_STRATEGY_CODE",
        "live_pnl": 0.0, "open_positions": 0,
    }
    main.ACTIVE_PAPER_DEPLOYMENTS["other"] = {
        "id": "other", "user_id": "other-owner", "status": "ACTIVE",
        "mode": "PAPER", "python_code": "OTHER_SECRET_CODE",
    }
    yield main
    main.ACTIVE_PAPER_DEPLOYMENTS.clear()


def _call(runner, handler, *args, owner="verified-owner"):
    from fastapi import HTTPException
    try:
        runner._verify_internal_auth(None, "audit-lifecycle-secret")
    except HTTPException as exc:
        pytest.fail(f"test service authentication was rejected: {exc}")
    identity = runner._verified_owner(owner, "audit-lifecycle-secret", None, None)
    return handler(*args, identity)


def test_audit_deployment_lifecycle_http_auth_and_owner_enforcement(runner):
    from fastapi.testclient import TestClient
    client = TestClient(runner.app)
    for path, method in (("/deployments", "get"), ("/deploy/paper/owned", "get"), ("/deploy/stop/owned", "post")):
        response = getattr(client, method)(path)
        assert response.status_code in (401, 403)
        response = getattr(client, method)(path, headers={"X-Service-Auth": "audit-lifecycle-secret"})
        assert response.status_code == 401
        response = getattr(client, method)(path, headers={
            "X-Service-Auth": "audit-lifecycle-secret", "X-User-ID": "other-owner",
        })
        assert response.status_code == (200 if path == "/deployments" else 404)
        if path == "/deployments":
            visible = response.json()["deployments"]
            assert [dep["id"] for dep in visible] == ["other"]
            assert all(dep["user_id"] == "other-owner" for dep in visible)
            assert all("python_code" not in dep for dep in visible)
    assert runner.ACTIVE_PAPER_DEPLOYMENTS["owned"]["status"] == "ACTIVE"
    response = client.get("/deploy/paper/owned?user_id=other-owner", headers={
        "X-Service-Auth": "audit-lifecycle-secret", "X-User-ID": "verified-owner",
    })
    assert response.status_code == 200
    assert "python_code" not in response.json()["deployment"]
    response = client.post("/deploy/stop/owned", headers={
        "X-Service-Auth": "audit-lifecycle-secret", "X-User-ID": "verified-owner",
    })
    assert response.status_code == 200
    assert response.json()["status"] == "STOPPED"
    assert "python_code" not in str(response.json())


def test_audit_deployment_lifecycle_owner_auth_and_code_redaction(runner):
    listed = _call(runner, runner.list_deployments)
    assert [dep["id"] for dep in listed["deployments"]] == ["owned"]
    assert "SECRET_STRATEGY_CODE" not in str(listed)
    assert all("python_code" not in dep for dep in listed["deployments"])

    detail = _call(runner, runner.get_paper_deployment, "owned")
    assert detail["deployment"]["user_id"] == "verified-owner"
    assert "python_code" not in detail["deployment"]
    assert "SECRET_STRATEGY_CODE" not in str(detail)

    stopped = _call(runner, runner.stop_paper_deployment, "owned")
    assert stopped["success"] is True
    assert stopped["status"] == "STOPPED"
    assert stopped["deployment"]["status"] == "STOPPED"
    assert runner.ACTIVE_PAPER_DEPLOYMENTS["owned"]["status"] == "STOPPED"
    assert "python_code" not in stopped["deployment"]


def test_audit_deployment_lifecycle_cross_owner_and_missing_fail(runner):
    from fastapi import HTTPException
    runner.ACTIVE_PAPER_DEPLOYMENTS["owned"]["status"] = "ACTIVE"
    for handler in (runner.get_paper_deployment, runner.stop_paper_deployment):
        with pytest.raises(HTTPException) as denied:
            _call(runner, handler, "other")
        assert denied.value.status_code == 404
        with pytest.raises(HTTPException) as missing:
            _call(runner, handler, "missing")
        assert missing.value.status_code == 404
    assert runner.ACTIVE_PAPER_DEPLOYMENTS["owned"]["status"] == "ACTIVE"
    assert runner.ACTIVE_PAPER_DEPLOYMENTS["other"]["status"] == "ACTIVE"


def test_audit_deployment_lifecycle_requires_owner_identity(runner):
    from fastapi import HTTPException
    for owner in (None, "", "anonymous", "guest", "guest_browser"):
        with pytest.raises(HTTPException) as denied:
            runner._verified_owner(owner, "audit-lifecycle-secret", None, None)
        assert denied.value.status_code == 401
    assert runner._verified_owner("verified-owner", "audit-lifecycle-secret", None, None) == "verified-owner"


def test_audit_deployment_lifecycle_byob_failure_does_not_change_provider(runner, monkeypatch):
    from fastapi import HTTPException
    import pandas as pd

    monkeypatch.setattr(runner, "get_storage", lambda: SimpleNamespace(read_parquet_safe=lambda path: None))
    monkeypatch.setattr(runner, "INSTRUMENTS", {})
    monkeypatch.setattr(runner.Path, "exists", lambda path: False)
    monkeypatch.setattr(runner.requests, "get", lambda *args, **kwargs: pytest.fail("fell through to Upstox"))

    class _Feed:
        async def get_historical_candles(self, **kwargs):
            raise RuntimeError("requested broker unavailable")

    import backend.broker_feed_service
    monkeypatch.setattr(backend.broker_feed_service, "BrokerDataFeedService", _Feed)
    with pytest.raises(HTTPException) as failed:
        runner.fetch_upstox_data(
            asset="NIFTY50", period="3mo", timeframe="15m", user_id="verified-owner",
            broker_name="DHAN", broker_credentials={"token": "offline"},
        )
    assert failed.value.status_code == 502
    assert "requested broker unavailable" in failed.value.detail

    # No selected broker retains the existing explicit no-data ValueError.
    monkeypatch.setattr(runner.requests, "get", lambda *args, **kwargs: SimpleNamespace(status_code=503))
    with pytest.raises(ValueError):
        runner.fetch_upstox_data(asset="NIFTY50", period="3mo", timeframe="15m", user_id="anonymous")


def test_audit_deployment_lifecycle_browser_never_directly_calls_runner():
    source = (ROOT / "src" / "app" / "(dashboard)" / "deployments" / "page.tsx").read_text(encoding="utf-8")
    assert "NEXT_PUBLIC_GCP_BACKTEST_SERVICE_URL" not in source
    assert "/deploy/stop/${" not in source
    assert "from('deployments')" not in source
