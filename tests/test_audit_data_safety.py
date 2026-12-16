"""Focused regression tests for liquidation and market-data audit remediation."""

from __future__ import annotations

import importlib.util
from pathlib import Path
import sys

import pytest

from backend.broker_feed_service import BrokerDataFeedService, BrokerFeedError


ROOT = Path(__file__).resolve().parents[1]
RUNNER = ROOT / "services" / "backtest-runner"


if str(RUNNER) not in sys.path:
    sys.path.insert(0, str(RUNNER))


def _load_runner_module(name: str):
    spec = importlib.util.spec_from_file_location(name, RUNNER / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return module


adapters = _load_runner_module("broker_adapters")
live_executor = _load_runner_module("live_executor")
intel_router = _load_runner_module("intel_router")


class _BaseAdapter(adapters.BaseBrokerAdapter):
    def authenticate(self) -> bool:
        return True

    def place_order(self, symbol: str, transaction_type: str, qty: int, **kwargs) -> dict:
        return {"success": False, "status": "REJECTED", "error": "mock rejection"}

    def get_positions(self) -> list:
        return []

    def square_off_all(self) -> dict:
        return {"success": False, "status": "FAILED", "error": "broker liquidation rejected"}


class _FailedLiquidationAdapter(_BaseAdapter):
    def cancel_open_orders(self) -> dict:
        return {"supported": True, "success": True, "verified": True, "status": "COMPLETED"}


class _VerifiedAdapter(_BaseAdapter):
    def square_off_all(self) -> dict:
        return {"success": True, "status": "COMPLETED", "reconciliation": {"verified_flat": True}}


class _UnverifiedLiquidationAdapter(_FailedLiquidationAdapter):
    def square_off_all(self) -> dict:
        return {"success": True, "status": "COMPLETED"}


class _PositionFetchFailureAdapter(_BaseAdapter):
    def get_positions(self) -> list:
        self._last_positions_error = "position endpoint unavailable"
        return []


def test_broker_failure_cannot_yield_successful_liquidation(monkeypatch):
    audits = []
    monkeypatch.setattr(live_executor, "record_live_trade", audits.append)
    engine = live_executor.LiveExecutionEngine()
    engine.get_or_create_adapter = lambda *args: _FailedLiquidationAdapter()

    result = engine.trigger_emergency_kill_switch("user", "DHAN", {})

    assert result["success"] is False
    assert result["liquidation_verified"] is False
    assert result["status"] == "FAILED"
    assert "broker liquidation rejected" in result["error"]
    assert audits[-1]["status"] == "FAILED"
    assert audits[-1]["error_message"] == result["error"]


def test_unsupported_cancellation_prevents_kill_switch_success(monkeypatch):
    monkeypatch.setattr(live_executor, "record_live_trade", lambda record: None)
    engine = live_executor.LiveExecutionEngine()
    engine.get_or_create_adapter = lambda *args: _VerifiedAdapter()

    result = engine.trigger_emergency_kill_switch("user", "DHAN", {})

    assert result["liquidation_verified"] is True
    assert result["cancellation_verified"] is False
    assert result["success"] is False
    assert result["error"]


def test_liquidation_acknowledgement_without_reconciliation_is_unverified(monkeypatch):
    monkeypatch.setattr(live_executor, "record_live_trade", lambda record: None)
    engine = live_executor.LiveExecutionEngine()
    engine.get_or_create_adapter = lambda *args: _UnverifiedLiquidationAdapter()

    result = engine.trigger_emergency_kill_switch("user", "DHAN", {})

    assert result["success"] is False
    assert result["liquidation_verified"] is False
    assert result["error"]


def test_position_fetch_failure_is_not_an_empty_verified_account():
    adapter = _PositionFetchFailureAdapter()

    result = adapter._square_off_positions("netQty", "securityId")

    assert result["success"] is False
    assert result["status"] == "UNVERIFIED"
    assert result["squared_off_count"] == 0
    assert result["reconciliation"]["positions"] is None
    assert "position endpoint unavailable" in result["error"]


def test_kill_switch_success_requires_both_verifications(monkeypatch):
    audits = []
    monkeypatch.setattr(live_executor, "record_live_trade", audits.append)
    engine = live_executor.LiveExecutionEngine()
    adapter = _VerifiedAdapter()
    adapter.cancel_open_orders = lambda: {"supported": True, "success": True, "verified": True, "status": "COMPLETED"}
    engine.get_or_create_adapter = lambda *args: adapter

    result = engine.trigger_emergency_kill_switch("user", "DHAN", {})

    assert result["success"] is True
    assert result["status"] == "COMPLETED"
    assert result["error"] is None
    assert audits[-1]["status"] == "COMPLETED"


@pytest.mark.asyncio
async def test_simulation_candles_cannot_enter_authentic_cache(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    service = BrokerDataFeedService()

    simulated = await service.get_historical_candles(
        broker_name="SIMULATED",
        credentials={},
        symbol="NIFTY50",
        user_id="audit-user",
        lookback_days=1,
    )

    assert simulated.attrs["is_simulated"] is True
    assert simulated.attrs["source"] == "SYNTHETIC_SIMULATION"
    legacy_cache = tmp_path / "data/users/audit-user/cache/NIFTY50_15m_1d.parquet"
    assert legacy_cache.exists()
    assert not (tmp_path / "data/users/audit-user/cache/authentic").exists()

    # A real broker request must neither read the simulation nor create another
    # synthetic frame when the broker returns no authentic candles.
    with pytest.raises(BrokerFeedError) as exc_info:
        await service.get_historical_candles(
            broker_name="DHAN",
            credentials={},
            symbol="NIFTY50",
            user_id="audit-user",
            lookback_days=1,
        )
    assert exc_info.value.code == "BROKER_FEED_ERROR"
    assert not (tmp_path / "data/users/audit-user/cache/authentic/DHAN/NIFTY50_15m_1d.parquet").exists()


@pytest.mark.asyncio
async def test_broker_quote_failure_is_not_synthetic_or_yahoo_success():
    service = BrokerDataFeedService()

    tick = await service.get_live_quote("DHAN", {}, "NIFTY50")

    assert tick.status == "BROKER_FEED_ERROR"
    assert tick.ltp == 0.0
    assert tick.is_simulated is False
    assert tick.source == "DHAN"
    assert tick.feed_source != "LIVE_EXCHANGE_FEED"


@pytest.mark.asyncio
async def test_explicit_simulation_quote_is_labeled():
    service = BrokerDataFeedService()

    tick = await service.get_live_quote("SIMULATED", {}, "NIFTY50")

    assert tick.status == "SUCCESS"
    assert tick.is_simulated is True
    assert tick.source == "SYNTHETIC_SIMULATION"
    assert tick.feed_source == "SYNTHETIC_SIMULATION"


@pytest.mark.asyncio
async def test_option_chain_is_explicitly_modeled_and_atm_is_not_max_pain(monkeypatch):
    def quote(ticker):
        return {"price": 15.0 if ticker == "^INDIAVIX" else 23450.0, "change_pct": 0.2, "volume": 100, "source": "YAHOO_FINANCE"}

    monkeypatch.setattr(intel_router, "_fetch_live_ticker_info", quote)

    result = await intel_router.get_option_chain(symbol="NIFTY", strikes_count=5)

    assert result["spot_price"] == 23450.0
    assert result["max_pain"] is None
    assert result["provenance"]["spot"] == {"source": "YAHOO_FINANCE", "kind": "MEASURED", "is_simulated": False}
    assert result["provenance"]["open_interest_volume_pcr"]["is_simulated"] is True
    assert all(row["ce_provenance"]["is_simulated"] for row in result["strikes"])


@pytest.mark.asyncio
async def test_vix_futures_are_unavailable_not_fabricated(monkeypatch):
    monkeypatch.setattr(intel_router, "_fetch_live_ticker_info", lambda ticker: {"price": 15.0})

    result = await intel_router.get_vix_term_structure()

    assert result["spot"] == 15.0
    assert result["futures_1w"] is None
    assert result["futures_1m"] is None
    assert result["structure"] is None
    assert result["provenance"]["spot"]["source"] == "YAHOO_FINANCE"
    assert result["provenance"]["futures"]["source"] == "UNAVAILABLE"


@pytest.mark.asyncio
async def test_snapshot_does_not_invent_pcr_or_institutional_metrics(monkeypatch):
    monkeypatch.setattr(intel_router, "SUPABASE_URL", "")
    monkeypatch.setattr(
        intel_router,
        "_fetch_live_ticker_info",
        lambda ticker: {"price": 15.0 if ticker == "^INDIAVIX" else 23450.0},
    )

    result = await intel_router.get_latest_snapshot(symbol="NIFTY")

    assert result["snapshot"]["nifty_pcr"] is None
    assert result["snapshot"]["advance_decline_ratio"] is None
    assert result["snapshot"]["nifty_max_pain_strike"] is None
    assert result["snapshot"]["banknifty_max_pain_strike"] is None
    assert result["provenance"]["spot"]["source"] == "YAHOO_FINANCE"
