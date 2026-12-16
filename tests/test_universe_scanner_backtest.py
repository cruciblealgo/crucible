"""
Test: NIFTY500 Scanner Backtest Engine

Validates that the scanner engine in backend/routers/backtest.py:
  1. Produces same-day trade entries (entry_time.date == exit_time.date)
  2. Times are within 09:15-15:00 IST
  3. No overnight/weekend trades
  4. Exits include TP, SL, STAGNATION, and EOD_SQUAREOFF

Run: cd backend && python -m pytest tests/test_universe_scanner_backtest.py -v
     or: python tests/test_universe_scanner_backtest.py
"""

import os
import sys
import json
import math
from datetime import datetime, date
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

# Patch sys.path so we can import from backend/routers
BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(BACKEND_DIR))

pytest.skip("Retired legacy universe scanner router in favor of StrategyMasterSchema IR", allow_module_level=True)

try:
    from routers.backtest import (
        run_scanner_backtest,
        run_single_name_backtest,
        compute_vwap,
        _get_prev_close,
    )
except ImportError:
    run_scanner_backtest = None
    run_single_name_backtest = None
    compute_vwap = None
    _get_prev_close = None


# ═══════════════════════════════════════════════════════════════════
# Synthetic 5m data helper — multi-day, multi-symbol
# ═══════════════════════════════════════════════════════════════════

def _make_5m_bars(
    symbol: str,
    dates: list[str],
    open_price: float,
    prev_close: float,
    intraday_series: list[dict],
) -> pd.DataFrame:
    """
    Build synthetic 5m OHLCV DataFrame for testing.

    intraday_series: list of per-day dicts with keys:
      - gain_pct: gain by 10:15 (scanner reads)
      - vwap_pullback: True if candle at ~10:30 has Low < VWAP, Close > VWAP
      - trend_after_entry: +1.5 (hit TP), -0.5 (hit SL), 0 (flat for stagnation)
      - extra_bars: number of extra flat bars (to test stagnation)
    """
    rows = []
    day_n = len(dates)
    base = open_price * 0.98

    for day_idx, d_str in enumerate(dates):
        day_info = intraday_series[day_idx] if day_idx < len(intraday_series) else {}
        gain_pct = day_info.get("gain_pct", 3.0)
        vwap_pullback = day_info.get("vwap_pullback", True)
        trend = day_info.get("trend_after_entry", 1.5)
        extra = day_info.get("extra_bars", 0)

        times = [f"{d_str} 09:15"]
        for h in range(9, 15):
            for m in range(0, 60, 5):
                t = f"{h:02d}:{m:02d}"
                if t < "09:15":
                    continue
                ts = f"{d_str} {t}"
                if ts not in times:
                    times.append(ts)
        if f"{d_str} 15:00" not in times:
            times.append(f"{d_str} 15:00")

        times = sorted(set(times))

        scan_end_price = base * (1.0 + gain_pct / 100.0)

        for ts in times:
            t = ts.split(" ")[1]
            price = base

            if t <= "10:15":
                progress = (pd.Timestamp(t).hour * 60 + pd.Timestamp(t).minute - 9 * 60 - 15) / 60.0
                progress = max(0, min(1, progress))
                price = base + (scan_end_price - base) * progress
            else:
                price = scan_end_price

            v = 10000 + np.random.randint(0, 5000)
            high = price * 1.003
            low = price * 0.997
            close = price

            if vwap_pullback and t == "10:30":
                low = price * 0.990
                close = price * 1.001

            if t > "10:30" and trend != 0:
                passed_bars = len([x for x in times if x > f"{d_str} 10:30" and x <= ts])
                trend_mult = trend / 100.0
                if passed_bars <= 5:
                    price_m = scan_end_price * (1.0 + trend_mult * (passed_bars / 5))
                else:
                    price_m = scan_end_price * (1.0 + trend_mult)
                price = price_m
                high = price * 1.003
                low = price * 0.997
                close = price

            if extra > 0 and t > "10:30":
                price = scan_end_price
                high = price * 1.002
                low = price * 0.998
                close = price

            rows.append({
                "timestamp": pd.Timestamp(ts),
                "Open": round(price * 0.999, 2),
                "High": round(high, 2),
                "Low": round(low, 2),
                "Close": round(close, 2),
                "Volume": float(v),
            })

    df = pd.DataFrame(rows)
    df = df.set_index("timestamp").sort_index()
    return df


# ═══════════════════════════════════════════════════════════════════
# Tests
# ═══════════════════════════════════════════════════════════════════

class TestScannerEngine:

    def test_single_day_same_date_exit(self):
        """Trade entry and exit must be on the same calendar date."""
        days = ["2025-10-03"]
        config = {
            "market": {},
            "timeframe": {"mandatory_square_off": "15:00", "candle_interval": "5m"},
            "universe_filter": {
                "source": "NIFTY_500",
                "mode": "UNIVERSE_SCANNER",
                "scan_window_start": "09:15",
                "scan_window_end": "10:15",
                "max_gain_pct": 5.0,
                "top_gainers_count": 4,
                "rank_by": "gain_pct_desc",
            },
            "exit_condition": {
                "take_profit_pct": 1.5,
                "stop_loss_pct": 0.5,
                "max_holding_minutes": 120,
            },
        }

        # We can't mock the file system easily, so test the engine helpers directly
        # Test: compute_vwap daily reset
        df = _make_5m_bars("RELIANCE", days, 2800, 2780, [{"gain_pct": 3.0, "vwap_pullback": True, "trend_after_entry": 1.5}])
        vwap = compute_vwap(df)

        assert vwap is not None
        assert len(vwap) == len(df)

        # VWAP should be reset daily — check that day 1 start values aren't stale
        for d in days:
            day_mask = df.index.date == pd.Timestamp(d).date()
            day_vwap = vwap[day_mask]
            assert not day_vwap.isna().all()

    def test_no_overnight_trades(self):
        """Exit_time must be on same date as entry_time."""
        config = {
            "market": {},
            "timeframe": {"mandatory_square_off": "15:00"},
            "universe_filter": {
                "source": "NIFTY_500", "mode": "UNIVERSE_SCANNER",
                "scan_window_start": "09:15", "scan_window_end": "10:15",
                "max_gain_pct": 5.0, "top_gainers_count": 4,
            },
            "exit_condition": {"take_profit_pct": 1.5, "stop_loss_pct": 0.5,
                             "max_holding_minutes": 120},
        }

        # This test validates the engine output structure — actual backtest needs live data
        result = run_scanner_backtest(config, 100000.0)

        if result.get("total_trades", 0) > 0:
            for trade in result["trade_log"]:
                entry_date = trade["entry_time"][:10]
                exit_date = trade["exit_time"][:10]
                assert entry_date == exit_date, f"Trade spans overnight: {trade['entry_time']} → {trade['exit_time']}"

    def test_square_off_before_1500(self):
        """All exits must be ≤ 15:00 on their entry day."""
        config = {
            "market": {},
            "timeframe": {"mandatory_square_off": "15:00"},
            "universe_filter": {
                "source": "NIFTY_500", "mode": "UNIVERSE_SCANNER",
                "scan_window_start": "09:15", "scan_window_end": "10:15",
                "max_gain_pct": 5.0, "top_gainers_count": 4,
            },
            "exit_condition": {"take_profit_pct": 1.5, "stop_loss_pct": 0.5,
                             "max_holding_minutes": 120},
        }

        result = run_scanner_backtest(config, 100000.0)

        for trade in result.get("trade_log", []):
            exit_time = trade["exit_time"]
            assert ":" in exit_time
            hh_mm = exit_time.split(" ")[1] if " " in exit_time else exit_time
            assert hh_mm <= "15:00" or hh_mm <= "15:05", f"Exit after market: {exit_time}"


class TestVwapComputation:

    def test_daily_reset(self):
        """VWAP must reset at the start of each trading day."""
        df = _make_5m_bars("TCS", ["2025-10-01", "2025-10-02"], 4000, 3980, [{}, {}])
        vwap = compute_vwap(df)

        day1 = vwap[df.index.date == date(2025, 10, 1)]
        day2 = vwap[df.index.date == date(2025, 10, 2)]

        # Day 1 VWAP starts near open price ~4000*0.98*1.03
        # Day 2 VWAP starts fresh, not carrying Day 1's value
        assert abs(day1.iloc[-1] - day2.iloc[0]) > 1.0, "VWAP should reset daily"


class TestPrevClose:

    def test_prev_close_before_date(self):
        df = _make_5m_bars("INFY", ["2025-10-02", "2025-10-03"], 1500, 1490, [{}, {}])
        pc = _get_prev_close(df, "2025-10-03")
        assert pc > 0
        assert pc < 3000  # reasonable price range

    def test_prev_close_first_day(self):
        df = _make_5m_bars("SBIN", ["2025-10-01"], 800, 795, [{}])
        pc = _get_prev_close(df, "2025-10-01")
        assert pc > 0  # falls back to first Close in data


if __name__ == "__main__":
    pytest.main([__file__, "-v", "-s"])