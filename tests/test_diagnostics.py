"""Automated Test Suite for Fleet Diagnostics and Subsystems Integration."""

from __future__ import annotations

import pytest
from scripts.healthcheck_fleet import run_diagnostics, print_ascii_dashboard


@pytest.mark.asyncio
async def test_fleet_diagnostics_suite_execution(monkeypatch):
    """Verify master diagnostic runner executes end-to-end and validates all 5 subsystems."""
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "mock_bot_token_123")
    monkeypatch.setenv("TELEGRAM_CHAT_ID", "6601833347")
    diag = await run_diagnostics(ping_telegram=False)

    assert diag is not None
    assert diag["all_nominal"] is True
    assert "timestamp" in diag

    # 1. Config subsystem
    c = diag["config"]
    assert c["entry_time"] == "09:45"
    assert c["square_off_time"] == "15:05"
    assert c["lot_size"] == 65
    assert c["min_vwap_dev_pct"] == 0.35
    assert c["status"] == "PASS"

    # 2. Kotak Neo subsystem
    k = diag["kotak"]
    assert k["authenticated"] is True
    assert k["ucc"] == "X3HU4"
    assert k["cash_available"] > 0
    assert k["margin_available"] > 0
    assert k["status"] == "PASS"

    # 3. Upstox subsystem
    u = diag["upstox"]
    assert u["near_month_future"].startswith("NSE_FO|NIFTY")
    assert u["near_month_future"].endswith("FUT")
    assert "Tuesday" in u["weekly_expiry"]
    assert u["bars_loaded"] > 0
    assert u["status"] == "PASS"

    # 4. Indicator & Regime Classifier
    r = diag["regime"]
    assert r["regime"] in ("BULLISH", "BEARISH", "NEUTRAL")
    assert r["recommended_spread"] in ("BULL_PUT_SPREAD", "BEAR_CALL_SPREAD", "IRON_CONDOR")
    assert r["status"] == "PASS"

    # 5. Telegram
    t = diag["telegram"]
    assert t["configured"] is True
    assert t["status"] == "PASS"


def test_ascii_dashboard_rendering(capsys):
    """Verify ASCII status dashboard prints formatted output cleanly."""
    mock_diag = {
        "timestamp": "2026-08-17 17:30:00 IST",
        "all_nominal": True,
        "config": {
            "entry_time": "09:45",
            "square_off_time": "15:05",
            "lot_size": 65,
            "max_lots": 1,
            "min_vwap_dev_pct": 0.35,
            "status": "PASS",
        },
        "kotak": {
            "authenticated": True,
            "ucc": "X3HU4",
            "cash_available": 100000.0,
            "margin_available": 100000.0,
            "margin_used": 0.0,
            "status": "PASS",
        },
        "upstox": {
            "near_month_future": "NSE_FO|NIFTY26AUGFUT",
            "weekly_expiry": "2026-08-18 (Tuesday)",
            "futures_ltp": 24500.0,
            "futures_vwap": 24480.0,
            "futures_ema5": 24510.0,
            "futures_ema20": 24490.0,
            "spot_ltp": 24500.0,
            "bars_loaded": 75,
            "status": "PASS",
        },
        "regime": {
            "regime": "NEUTRAL",
            "recommended_spread": "IRON_CONDOR",
            "reason": "1-DTE Monday Gamma Shield",
            "status": "PASS",
        },
        "telegram": {
            "configured": True,
            "chat_id": "6601833347",
            "ping_dispatched": "SKIPPED",
            "status": "PASS",
        },
    }

    print_ascii_dashboard(mock_diag)
    captured = capsys.readouterr()
    assert "MASTER ENGINE FLEET" in captured.out
    assert "KOTAK NEO BROKER SUBSYSTEM" in captured.out
    assert "UPSTOX MARKET DATA" in captured.out
    assert "INDICATOR & REGIME CLASSIFIER" in captured.out
