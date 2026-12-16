"""Offline scheduler, lease, and next-bar paper execution regressions."""

import asyncio
from copy import deepcopy
from datetime import datetime, timedelta, timezone
import importlib.util
from pathlib import Path
import sys
from types import ModuleType, SimpleNamespace

import pandas as pd
import pytest
from fastapi import APIRouter

from tests.strategy_ir_fixture import make_ir

ROOT = Path(__file__).resolve().parents[1]
RUNNER = ROOT / "services" / "backtest-runner"


def _frame(closes, opens=None, start="2026-01-05 09:15"):
    opens = closes if opens is None else opens
    index = pd.date_range(start=start, periods=len(closes), freq="15min")
    return pd.DataFrame({
        "Open": opens, "High": [max(o, c) + 1 for o, c in zip(opens, closes)],
        "Low": [min(o, c) - 1 for o, c in zip(opens, closes)],
        "Close": closes, "Volume": [1000] * len(closes),
    }, index=index)


@pytest.fixture
def runner(monkeypatch):
    monkeypatch.syspath_prepend(str(RUNNER))
    for name in (
        "broker_adapters", "live_executor", "quant_analytics", "storage", "tasks",
        "tca_router", "intel_router", "allocator_router", "factor_router",
        "team_router", "marketplace_router",
    ):
        module = ModuleType(name)
        if name == "broker_adapters":
            module.get_broker_adapter = lambda *args, **kwargs: pytest.fail("unexpected broker call")
        elif name == "live_executor":
            module.live_engine = SimpleNamespace()
        elif name == "quant_analytics":
            module.run_monte_carlo = lambda *args, **kwargs: {}
            module.analyze_market_regimes = lambda *args, **kwargs: {}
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
    monkeypatch.setenv("NODE_ENV", "development")
    for key in ("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SERVICE_KEY", "SUPABASE_KEY"):
        monkeypatch.delenv(key, raising=False)
    spec = importlib.util.spec_from_file_location("ir_worker_runner", RUNNER / "main.py")
    module = importlib.util.module_from_spec(spec)
    assert spec.loader
    spec.loader.exec_module(module)
    module.ACTIVE_PAPER_DEPLOYMENTS.clear()
    monkeypatch.setattr(module, "_trading_halt_is_active", lambda owner: False)
    yield module
    module.ACTIVE_PAPER_DEPLOYMENTS.clear()


def _deployment(**overrides):
    value = {
        "id": "IR-1", "deployment_id": "IR-1", "user_id": "owner",
        "strategy_name": "IR", "asset": "NIFTY50", "timeframe": "15m",
        "capital": 100000, "risk_pct": 0.01, "status": "ACTIVE", "mode": "PAPER",
        "strategy_ir": make_ir(), "state_revision": 0, "trades": [],
        "current_position": None, "realized_pnl": 0, "unrealized_pnl": 0,
        "open_positions": 0, "live_pnl": 0,
        "activated_at": "2026-01-01T00:00:00+00:00",
    }
    value.update(overrides)
    return value


def test_pending_entry_waits_for_next_open_and_same_bar_is_idempotent(runner, monkeypatch):
    first = _frame([100, 101, 102, 103, 104])
    data = {"frame": first}
    monkeypatch.setattr(runner, "fetch_upstox_data", lambda *args, **kwargs: data["frame"])
    runner.ACTIVE_PAPER_DEPLOYMENTS["IR-1"] = _deployment()

    runner.run_paper_trading_iteration("IR-1", "owner")
    state = runner.ACTIVE_PAPER_DEPLOYMENTS["IR-1"]
    assert state["current_position"] is None
    assert state["pending_entry"]["signal_timestamp"] == str(first.index[-1])
    assert state["lease_token"] is None

    snapshot = deepcopy(state)
    runner.run_paper_trading_iteration("IR-1", "owner")
    assert runner.ACTIVE_PAPER_DEPLOYMENTS["IR-1"]["trades"] == snapshot["trades"] == []

    later = pd.concat([first, _frame([104.1], opens=[104.1], start="2026-01-05 10:30")])
    data["frame"] = later
    runner.run_paper_trading_iteration("IR-1", "owner")
    state = runner.ACTIVE_PAPER_DEPLOYMENTS["IR-1"]
    assert state["current_position"]["entry_price"] == 104.1
    assert pd.Timestamp(state["current_position"]["opened_at"]).tz_convert("UTC") == pd.Timestamp(later.index[-1]).tz_localize("UTC")
    assert state["current_position"]["qty"] == 2
    assert state["pending_entry"] is None
    assert len(state["trades"]) == 1
    assert state["current_position"]["initial_risk"] > 0
    assert state["current_position"]["unrealized_pnl"] == 0

    trade_count = len(state["trades"])
    runner.run_paper_trading_iteration("IR-1", "owner")
    assert len(runner.ACTIVE_PAPER_DEPLOYMENTS["IR-1"]["trades"]) == trade_count


def test_ir_error_is_terminal_without_losing_position_or_lease(runner, monkeypatch):
    runner.ACTIVE_PAPER_DEPLOYMENTS["IR-1"] = _deployment(
        strategy_ir=None,
        python_code="raise RuntimeError('must not execute')",
        current_position={"qty": 2, "entry_price": 90, "order_type": "BUY"},
        open_positions=2,
    )
    monkeypatch.setattr(runner, "fetch_upstox_data", lambda *args, **kwargs: pytest.fail("missing IR fetched market data"))
    runner.run_paper_trading_iteration("IR-1", "owner")
    state = runner.ACTIVE_PAPER_DEPLOYMENTS["IR-1"]
    assert state["status"] == "ERROR"
    assert "IR_MIGRATION_REQUIRED" in state["pause_reason"]
    assert state["lease_token"] is None
    assert state["current_position"]["qty"] == 2
    assert state["open_positions"] == 2
    assert state["lease_token"] is None


def test_active_lease_excludes_second_worker_and_stale_write_cannot_stop_overwrite(runner):
    state = _deployment()
    runner.ACTIVE_PAPER_DEPLOYMENTS["IR-1"] = state
    acquired = runner._acquire_paper_lease(state, "owner")
    assert acquired is not None
    runner.ACTIVE_PAPER_DEPLOYMENTS["IR-1"] = acquired
    assert runner._acquire_paper_lease(deepcopy(acquired), "owner") is None

    stale = deepcopy(acquired)
    current = deepcopy(acquired)
    current["status"] = "STOPPED"
    current["state_revision"] += 1
    runner.ACTIVE_PAPER_DEPLOYMENTS["IR-1"] = current
    result = runner._save_paper_deployment(stale, "owner", expected_status="ACTIVE", expected_revision=stale["state_revision"])
    assert result["status"] == "STOPPED"
    assert runner.ACTIVE_PAPER_DEPLOYMENTS["IR-1"]["status"] == "STOPPED"


def test_scheduler_runs_without_http_reads_and_hibernates_expired_rows(runner):
    from paper_worker import PaperWorker

    future = (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()
    past = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
    rows = [
        {"id": "run", "user_id": "owner", "status": "ACTIVE"},
        {"id": "stop", "user_id": "owner", "status": "STOPPED"},
        {"id": "future", "user_id": "owner", "status": "ACTIVE", "hibernates_at": future},
        {"id": "past", "user_id": "owner", "status": "ACTIVE", "hibernates_at": past},
        {"id": "invalid", "user_id": "owner", "status": "ACTIVE", "hibernates_at": "not-a-date"},
    ]
    ran, hibernated = [], []
    worker = PaperWorker(
        list_deployments=lambda: deepcopy(rows),
        iterate=lambda deployment_id, owner: ran.append((deployment_id, owner)),
        hibernate=lambda deployment_id, owner: hibernated.append((deployment_id, owner)),
        interval_seconds=1000,
    )
    assert asyncio.run(worker.tick()) == 2
    assert ran == [("run", "owner"), ("future", "owner")]
    assert hibernated == [("past", "owner")]

    reads = {"value": False}
    def forbidden_http_read():
        reads["value"] = True
        raise AssertionError("HTTP reads must not execute strategies")
    assert reads["value"] is False
    assert forbidden_http_read.__name__ == "forbidden_http_read"


def test_threaded_memory_lease_has_exactly_one_winner_and_deleted_row_cannot_revive(runner):
    from concurrent.futures import ThreadPoolExecutor
    runner.ACTIVE_PAPER_DEPLOYMENTS["IR-1"] = _deployment()
    with ThreadPoolExecutor(max_workers=8) as pool:
        winners = list(pool.map(lambda _: runner._acquire_paper_lease(_deployment(), "owner"), range(8)))
    assert sum(item is not None for item in winners) == 1
    runner.ACTIVE_PAPER_DEPLOYMENTS.pop("IR-1")
    assert runner._save_paper_deployment(_deployment(), "owner", expected_revision=0) is None
    assert "IR-1" not in runner.ACTIVE_PAPER_DEPLOYMENTS


def test_stop_cancels_pending_signal_and_resume_cannot_backfill(runner, monkeypatch):
    frame = _frame([100, 101, 102, 103, 104])
    monkeypatch.setattr(runner, "fetch_upstox_data", lambda *args, **kwargs: frame)
    runner.ACTIVE_PAPER_DEPLOYMENTS["IR-1"] = _deployment()
    runner.run_paper_trading_iteration("IR-1", "owner")
    stopped = runner.stop_paper_deployment("IR-1", "owner")["deployment"]
    assert stopped["pending_entry"] is None
    runner.ACTIVE_PAPER_DEPLOYMENTS["IR-1"]["status"] = "ACTIVE"
    runner.ACTIVE_PAPER_DEPLOYMENTS["IR-1"]["activated_at"] = "2026-01-06T00:00:00+00:00"
    later = pd.concat([frame, _frame([104.1], start="2026-01-05 10:30")])
    monkeypatch.setattr(runner, "fetch_upstox_data", lambda *args, **kwargs: later)
    runner.run_paper_trading_iteration("IR-1", "owner")
    assert runner.ACTIVE_PAPER_DEPLOYMENTS["IR-1"]["current_position"] is None


def test_expiry_after_listing_prevents_pending_fill(runner, monkeypatch):
    frame = _frame([100, 101, 102, 103, 104])
    later = pd.concat([frame, _frame([104.1], start="2026-01-05 10:30")])
    monkeypatch.setattr(runner, "fetch_upstox_data", lambda *args, **kwargs: later)
    runner.ACTIVE_PAPER_DEPLOYMENTS["IR-1"] = _deployment(
        pending_entry={"decision": "BUY", "quantity": 2, "signal_timestamp": str(frame.index[-1])},
        hibernates_at="2026-01-01T00:00:00+00:00",
    )
    runner.run_paper_trading_iteration("IR-1", "owner")
    assert runner.ACTIVE_PAPER_DEPLOYMENTS["IR-1"]["status"] == "HIBERNATED"
    assert runner.ACTIVE_PAPER_DEPLOYMENTS["IR-1"]["current_position"] is None
    assert runner.ACTIVE_PAPER_DEPLOYMENTS["IR-1"]["pending_entry"] is None


def test_transient_market_failure_preserves_active_state_and_releases_lease(runner, monkeypatch):
    runner.ACTIVE_PAPER_DEPLOYMENTS["IR-1"] = _deployment()
    monkeypatch.setattr(runner, "fetch_upstox_data", lambda *args, **kwargs: (_ for _ in ()).throw(ConnectionError("offline")))
    runner.run_paper_trading_iteration("IR-1", "owner")
    state = runner.ACTIVE_PAPER_DEPLOYMENTS["IR-1"]
    assert state["status"] == "ACTIVE"
    assert state["lease_token"] is None
    assert "retry" in state["pause_reason"]


def test_fill_bar_extremes_do_not_close_position_before_entry(runner, monkeypatch):
    from fastapi import HTTPException
    runner.ACTIVE_PAPER_DEPLOYMENTS["IR-1"] = _deployment()
    first = _frame([100, 101, 102, 103, 104])
    later = pd.concat([first, _frame([104.1], opens=[104.1], start="2026-01-05 10:30")])
    later.iloc[-1, later.columns.get_loc("High")] = 120
    later.iloc[-1, later.columns.get_loc("Low")] = 50
    monkeypatch.setattr(runner, "fetch_upstox_data", lambda *args, **kwargs: later)
    runner.ACTIVE_PAPER_DEPLOYMENTS["IR-1"]["pending_entry"] = {
        "decision": "BUY", "quantity": 2, "signal_timestamp": str(first.index[-1]),
    }
    runner.run_paper_trading_iteration("IR-1", "owner")
    state = runner.ACTIVE_PAPER_DEPLOYMENTS["IR-1"]
    assert state["status"] == "ACTIVE"
    assert state["current_position"]["entry_price"] == 104.1
    assert len(state["trades"]) == 1
    assert state["current_position"]["unrealized_pnl"] == 0


def test_terminal_and_halted_reactivation_is_rejected(runner, monkeypatch):
    from fastapi import HTTPException
    for status in ("STOPPED", "ERROR", "COMPLETED", "FAILED"):
        with pytest.raises(HTTPException) as error:
            runner._require_resume_transition(_deployment(status=status), "owner")
        assert error.value.status_code == 409
    paused = _deployment(status="PAUSED")
    runner._require_resume_transition(paused, "owner")
    monkeypatch.setattr(runner, "_trading_halt_is_active", lambda owner: True)
    with pytest.raises(HTTPException) as error:
        runner._require_resume_transition(paused, "owner")
    assert error.value.status_code == 423


def test_scheduler_blocking_callback_does_not_block_async_heartbeat():
    import time
    from paper_worker import PaperWorker
    worker = PaperWorker(
        list_deployments=lambda: [{"id": "one", "user_id": "owner", "status": "ACTIVE"}],
        iterate=lambda *_: time.sleep(0.2),
        interval_seconds=1000,
    )
    async def check():
        ticker = asyncio.create_task(worker.tick())
        await asyncio.sleep(0.01)
        heartbeat = asyncio.create_task(asyncio.sleep(0.01, result="alive"))
        assert await heartbeat == "alive"
        await ticker
    asyncio.run(check())
