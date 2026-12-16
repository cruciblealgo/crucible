"""Focused tenant isolation tests; no external calls or environment files."""

import asyncio
import importlib.util
import os
from pathlib import Path
import sys
import types

import pytest

ROOT = Path(__file__).resolve().parents[1]
RUNNER = ROOT / "services" / "backtest-runner"
sys.path.insert(0, str(RUNNER))

import allocator_router


def test_allocator_rejects_spoofed_or_unauthenticated_identity():
    with pytest.raises(Exception) as exc_info:
        allocator_router._identity("victim-uuid", None)
    assert getattr(exc_info.value, "status_code", None) == 401

    original = allocator_router.SERVICE_SECRET
    try:
        allocator_router.SERVICE_SECRET = "test-only-secret"
        with pytest.raises(Exception) as exc_info:
            allocator_router._identity("attacker-uuid", "wrong-secret")
        assert getattr(exc_info.value, "status_code", None) == 401
        assert allocator_router._identity("verified-uuid", "test-only-secret") == "verified-uuid"
    finally:
        allocator_router.SERVICE_SECRET = original


def test_allocator_portfolio_and_slot_queries_are_owner_scoped(monkeypatch):
    calls = []

    async def request(method, table, **kwargs):
        calls.append((method, table, kwargs))
        return [{"id": "owned-portfolio", "user_id": "owner"}]

    monkeypatch.setattr(allocator_router, "_request", request)
    portfolio = asyncio.run(allocator_router._portfolio("portfolio-1", "owner"))
    assert portfolio["user_id"] == "owner"
    assert calls[0][2]["params"]["user_id"] == "eq.owner"
    asyncio.run(allocator_router._slots("portfolio-1", "owner"))
    assert calls[1][2]["params"]["user_id"] == "eq.owner"


def load_tca():
    module_path = ROOT / "backend" / "routers" / "tca.py"
    spec = importlib.util.spec_from_file_location("tenant_tca_test_module", module_path)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader
    spec.loader.exec_module(module)
    return module


def test_tca_filters_unowned_legacy_fills_and_never_seeds(monkeypatch, tmp_path):
    tca = load_tca()
    monkeypatch.setattr(tca, "TCA_FILE", str(tmp_path / "fills.json"))
    tca.save_fills([
        {"id": "mine", "user_id": "owner"},
        {"id": "other", "user_id": "other-user"},
        {"id": "legacy", "strategy_id": "unknown"},
    ])
    assert [fill["id"] for fill in tca._owned_fills("owner")] == ["mine"]

    monkeypatch.setattr(tca, "TCA_FILE", str(tmp_path / "missing.json"))
    assert tca.load_fills() == []
    assert not (tmp_path / "missing.json").exists()
    with pytest.raises(Exception) as exc_info:
        asyncio.run(tca.seed_tca_data())
    assert getattr(exc_info.value, "status_code", None) == 403


def test_tca_ingest_overrides_caller_owner(monkeypatch, tmp_path):
    tca = load_tca()
    monkeypatch.setattr(tca, "TCA_FILE", str(tmp_path / "fills.json"))
    monkeypatch.setenv("BACKTEST_RUNNER_SECRET", "test-only-secret")
    result = asyncio.run(tca.ingest_fills({
        "id": "real-fill",
        "user_id": "attacker-selected-owner",
        "strategy_id": "strategy",
        "symbol": "NIFTY",
        "transaction_type": "BUY",
        "quantity": 1,
        "arrival_price": 100,
        "fill_price": 100,
    }, x_user_id="verified-owner", x_service_auth="test-only-secret"))
    assert result["count"] == 1
    stored = tca.load_fills()
    assert stored[0]["user_id"] == "verified-owner"


