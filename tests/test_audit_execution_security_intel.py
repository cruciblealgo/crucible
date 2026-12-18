"""Offline Intel alert service-auth, owner scope, and failure tests."""

import asyncio
import importlib.util
from pathlib import Path
import sys

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient


ROOT = Path(__file__).resolve().parents[1]
RUNNER = ROOT / "services" / "backtest-runner"
SECRET = "intel-offline-secret"
OWNER = "intel-owner"
OTHER = "intel-other"


@pytest.fixture
def intel(monkeypatch):
    monkeypatch.syspath_prepend(str(RUNNER))
    monkeypatch.setenv("BACKTEST_RUNNER_SECRET", SECRET)
    monkeypatch.setenv("SUPABASE_URL", "https://offline.invalid")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "offline-service-key")
    spec = importlib.util.spec_from_file_location("audit_execution_security_intel_router", RUNNER / "intel_router.py")
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    from fastapi import FastAPI
    module.app = FastAPI()
    module.app.include_router(module.router)
    return module


def _headers(owner=OWNER):
    return {"X-Service-Auth": SECRET, "X-User-ID": owner}


def test_audit_execution_security_intel_auth_missing_db_and_query_scope(intel):
    client = TestClient(intel.app, raise_server_exceptions=False)
    for method, path in (("get", "/api/v1/intel/alerts"), ("patch", "/api/v1/intel/alerts/alert-1/read")):
        response = getattr(client, method)(path)
        assert response.status_code == 401
        response = getattr(client, method)(path, headers={"X-User-ID": OWNER})
        assert response.status_code == 401
        response = getattr(client, method)(path, headers={"X-Service-Auth": SECRET})
        assert response.status_code == 401

    intel.SUPABASE_URL = ""
    assert client.get("/api/v1/intel/alerts", headers=_headers()).status_code == 503
    assert client.patch("/api/v1/intel/alerts/alert-1/read", headers=_headers()).status_code == 503

    # Public market routes are not coupled to private alert authentication.
    intel._fetch_live_ticker_info = lambda symbol: {"price": 100, "change_pct": 0, "volume": 0, "history": None}
    assert client.get("/api/v1/intel/vix-term-structure").status_code == 200
    intel.SUPABASE_URL = "https://offline.invalid"

    class FakeResponse:
        status_code = 200

        def __init__(self, rows):
            self.rows = rows

        def json(self):
            return self.rows

    seen = {}

    class FakeClient:
        def __init__(self, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return None

        async def get(self, url, **kwargs):
            seen.update(kwargs)
            return FakeResponse([{"id": "alert-1", "user_id": OWNER, "is_read": False}])

    import httpx
    original = httpx.AsyncClient
    httpx.AsyncClient = FakeClient
    try:
        response = client.get("/api/v1/intel/alerts?user_id=intel-other&unread_only=true&limit=10", headers=_headers())
        assert response.status_code == 200, response.text
        assert response.json()["success"] is True
        assert seen["params"]["user_id"] == f"eq.{OWNER}"
        assert seen["params"]["is_read"] == "eq.false"
        assert seen["params"]["limit"] == "10"
    finally:
        httpx.AsyncClient = original


def test_audit_execution_security_intel_read_patch_is_owner_scoped_and_confirmed(intel):
    import httpx
    requests = []

    class FakeResponse:
        def __init__(self, rows, status_code=200):
            self.rows = rows
            self.status_code = status_code

        def json(self):
            return self.rows

    class FakeClient:
        fail_patch = False
        rows = [{"id": "alert-1", "user_id": OWNER, "is_read": False}]

        def __init__(self, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return None

        async def get(self, url, **kwargs):
            requests.append(("GET", url, kwargs))
            owner = kwargs["params"].get("user_id", "").removeprefix("eq.")
            return FakeResponse([row for row in self.rows if row["user_id"] == owner])

        async def patch(self, url, **kwargs):
            requests.append(("PATCH", url, kwargs))
            if self.fail_patch:
                return FakeResponse({"error": "offline rejection"}, 500)
            assert kwargs["json"] == {"is_read": True}
            return FakeResponse([], 204)

    original = httpx.AsyncClient
    httpx.AsyncClient = FakeClient
    try:
        client = TestClient(intel.app, raise_server_exceptions=False)
        denied = client.patch("/api/v1/intel/alerts/alert-1/read?user_id=intel-owner", headers=_headers(OTHER))
        assert denied.status_code == 404
        assert not any(request[0] == "PATCH" for request in requests)

        accepted = client.patch("/api/v1/intel/alerts/alert-1/read", headers=_headers())
        assert accepted.status_code == 200, accepted.text
        assert accepted.json()["success"] is True
        assert accepted.json()["alert_id"] == "alert-1"
        assert accepted.json()["is_read"] is True
        patch = next(request for request in requests if request[0] == "PATCH")
        assert patch[2]["params"] == {"id": "eq.alert-1", "user_id": f"eq.{OWNER}"}

        requests.clear()
        FakeClient.fail_patch = True
        failed = client.patch("/api/v1/intel/alerts/alert-1/read", headers=_headers())
        assert failed.status_code == 503
        assert failed.json().get("success") is not True
    finally:
        httpx.AsyncClient = original


def test_audit_execution_security_intel_db_failure_never_returns_success(intel, monkeypatch):
    import httpx

    class FakeClient:
        def __init__(self, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return None

        async def get(self, *args, **kwargs):
            return type("Response", (), {"status_code": 500})()

    monkeypatch.setattr(httpx, "AsyncClient", FakeClient)
    with pytest.raises(HTTPException) as failed:
        asyncio.run(intel.get_alerts(False, 20, OWNER))
    assert failed.value.status_code == 503
