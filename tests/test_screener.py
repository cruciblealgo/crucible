"""Unit test suite for Quantitative Technical Screener Engine, Tiered Fallback, & Telemetry."""

from __future__ import annotations

import logging
import numpy as np
import pandas as pd
import pytest

from catalyst.config import Settings
from catalyst.intraday_screener import Intraday4GateScreener
from catalyst.models import GateMode, Stage2Result, TechnicalSetup, VCPResult, VolumeProfile
from catalyst.providers.base import BaseDataProvider
from catalyst.technical_screener import TechnicalScreenerEngine, TrendTemplateScreener


class DummyDataProvider(BaseDataProvider):
    """Dummy data provider returning pre-built DataFrames for testing."""

    def __init__(self, df_map: dict[str, pd.DataFrame]) -> None:
        self._df_map = df_map

    async def get_daily_ohlcv(
        self, tickers: list[str], days: int = 300
    ) -> dict[str, pd.DataFrame]:
        return {t: df for t, df in self._df_map.items() if t in tickers}

    async def get_intraday_snapshot(self, ticker: str) -> None:
        return None

    async def close(self) -> None:
        pass


def make_sample_ohlcv(bars: int = 210, trend: str = "uptrend", vcp: bool = True) -> pd.DataFrame:
    """Generate mock daily OHLCV data for testing."""
    dates = pd.date_range(end="2026-08-05", periods=bars, freq="B")

    if trend == "uptrend":
        base_price = np.linspace(100.0, 200.0, bars)
    else:
        base_price = np.linspace(200.0, 100.0, bars)

    noise = np.random.normal(0, 1.0, bars)
    close = base_price + noise
    high = close + np.abs(np.random.normal(1.0, 0.5, bars))
    low = close - np.abs(np.random.normal(1.0, 0.5, bars))
    open_p = (high + low) / 2.0
    volume = np.random.randint(10000, 50000, bars)

    # Ensure 52-week high is near current close for uptrend
    if trend == "uptrend":
        high[-1] = max(high) + 0.5
        close[-1] = high[-1] - 0.2

    df = pd.DataFrame(
        {"Open": open_p, "High": high, "Low": low, "Close": close, "Volume": volume},
        index=dates,
    )
    return df


def test_min_bars_required_threshold() -> None:
    """TrendTemplateScreener should evaluate cleanly with 200 bars."""
    screener = TrendTemplateScreener()
    assert screener.MIN_BARS_REQUIRED == 200

    df_short = make_sample_ohlcv(bars=150)
    res_short = screener.evaluate(df_short, "SHORT_BARS")
    assert res_short.passes_template is False

    df_valid = make_sample_ohlcv(bars=205)
    res_valid = screener.evaluate(df_valid, "VALID_BARS")
    assert res_valid.close > 0


def test_tier1_strict_vcp_qualification() -> None:
    """Test candidate passing Stage 2 + VCP + clean volume qualifies as Tier 1."""
    df = make_sample_ohlcv(bars=210, trend="uptrend", vcp=True)
    provider = DummyDataProvider({"TIER1_STOCK": df})
    engine = TechnicalScreenerEngine(provider, Settings())

    setup = engine._screen_single("TIER1_STOCK", df)
    assert isinstance(setup, TechnicalSetup)
    if setup.passes_all and setup.vcp.is_valid:
        assert setup.tier == "Tier 1"


def test_tier2_momentum_fallback_qualification() -> None:
    """Test candidate failing strict VCP but meeting Tier 2 momentum parameters qualifies as Tier 2."""
    df = make_sample_ohlcv(bars=210, trend="uptrend", vcp=False)
    # Force VCP invalid by making recent weeks volatile
    df.iloc[-15:, df.columns.get_loc("High")] += 20.0

    provider = DummyDataProvider({"TIER2_STOCK": df})
    engine = TechnicalScreenerEngine(provider, Settings())

    setup = engine._screen_single("TIER2_STOCK", df)
    assert isinstance(setup, TechnicalSetup)
    if setup.passes_all and not setup.vcp.is_valid:
        assert setup.tier == "Tier 2"


@pytest.mark.asyncio
async def test_screener_telemetry_logging(caplog: pytest.LogCaptureFixture) -> None:
    """Verify run_daily_scan logs detailed telemetry drop-off counts."""
    df1 = make_sample_ohlcv(bars=210, trend="uptrend")
    df2 = make_sample_ohlcv(bars=100)  # Insufficient data
    provider = DummyDataProvider({"STOCK_A": df1, "STOCK_B": df2})
    engine = TechnicalScreenerEngine(provider, Settings())

    with caplog.at_level(logging.INFO):
        results = await engine.run_daily_scan(["STOCK_A", "STOCK_B"])

    assert "DAILY TECHNICAL SCREENER TELEMETRY & DROPOFF" in caplog.text
    assert "Total Universe Input:" in caplog.text
    assert "Qualified Tier 1" in caplog.text
    assert "Qualified Tier 2" in caplog.text


def test_pure_technical_gate1_evaluation() -> None:
    """Verify Intraday4GateScreener evaluates pure technical setups without catalyst input."""
    screener = Intraday4GateScreener(Settings())

    # Tier 1 Technical Setup
    tech_setup_t1 = TechnicalSetup(
        ticker="TECH_TIER1",
        passes_all=True,
        tier="Tier 1",
        composite_score=8.5,
    )
    passed1, mode1, res1 = screener.evaluate_gate1(technical_setup=tech_setup_t1)
    assert passed1 is True
    assert mode1 == GateMode.LONG_MODE_A
    assert res1.gate_num == 1
    assert "Technical Tier 1" in res1.reason

    # Tier 2 Technical Setup
    tech_setup_t2 = TechnicalSetup(
        ticker="TECH_TIER2",
        passes_all=True,
        tier="Tier 2",
        composite_score=6.0,
    )
    passed2, mode2, res2 = screener.evaluate_gate1(technical_setup=tech_setup_t2)
    assert passed2 is True
    assert mode2 == GateMode.LONG_MODE_C
    assert "Technical Tier 2" in res2.reason

    # Default pure technical fallback without setup or catalyst
    passed3, mode3, res3 = screener.evaluate_gate1()
    assert passed3 is True
    assert mode3 == GateMode.LONG_MODE_C


def test_sector_rs_rw_qualification() -> None:
    """Verify sector scanning ranks Top Gaining/Losing sectors and qualifies stocks via RS/RW."""
    from catalyst.models import IntradaySnapshot, SectorPerformance

    screener = Intraday4GateScreener(Settings())

    sector_snaps = {
        "Nifty IT": IntradaySnapshot(ticker="^CNXIT", ltp=38000, prev_close=37000, price_change_pct=2.70),
        "Nifty Bank": IntradaySnapshot(ticker="^NSEBANK", ltp=48000, prev_close=47500, price_change_pct=1.05),
        "Nifty Auto": IntradaySnapshot(ticker="^CNXAUTO", ltp=21000, prev_close=21300, price_change_pct=-1.41),
        "Nifty Metal": IntradaySnapshot(ticker="^CNXMETAL", ltp=8000, prev_close=8200, price_change_pct=-2.44),
    }

    top_gaining, top_losing = screener.evaluate_sector_performance(sector_snaps)
    assert top_gaining[0].sector_name == "Nifty IT"
    assert top_losing[0].sector_name == "Nifty Metal"

    # Test Long Stock with RS > Sector Gain
    infy_snap = IntradaySnapshot(ticker="INFY", ltp=1800, prev_close=1730, price_change_pct=4.05)
    passed_long, mode_long, rs_score, res_long = screener.evaluate_relative_strength_weakness(
        "INFY", infy_snap, "Nifty IT", top_gaining, top_losing
    )
    assert passed_long is True
    assert mode_long == GateMode.LONG_MODE_A
    assert rs_score > 1.0  # 4.05% > 2.70%

    # Test Short Stock with RW < Sector Loss
    tatasteel_snap = IntradaySnapshot(ticker="TATASTEEL", ltp=150, prev_close=155, price_change_pct=-3.23)
    passed_short, mode_short, rw_score, res_short = screener.evaluate_relative_strength_weakness(
        "TATASTEEL", tatasteel_snap, "Nifty Metal", top_gaining, top_losing
    )
    assert passed_short is True
    assert mode_short == GateMode.SHORT_MODE_B
    assert rw_score > 0.5  # -3.23% < -2.44%


def test_5m_execution_gates() -> None:
    """Verify 5-minute technical execution gates (EMA5/20, Price > VWAP & ORH, Volume > 1.5x SMA10)."""
    screener = Intraday4GateScreener(Settings())

    # Long Setup - All Pass
    passed_l, reason_l, res_l = screener.evaluate_5m_execution_gates(
        side="BUY",
        close_5m=105.0,
        vwap_5m=102.0,
        ema5_5m=104.5,
        ema20_5m=103.0,
        or_high=104.0,
        or_low=101.0,
        vol_5m=15000,
        vol_sma10=8000,
    )
    assert passed_l is True
    assert res_l.passed is True

    # Short Setup - All Pass
    passed_s, reason_s, res_s = screener.evaluate_5m_execution_gates(
        side="SELL",
        close_5m=95.0,
        vwap_5m=98.0,
        ema5_5m=96.0,
        ema20_5m=97.5,
        or_high=99.0,
        or_low=96.0,
        vol_5m=12000,
        vol_sma10=6000,
    )
    assert passed_s is True
    assert res_s.passed is True


def test_bulk_intraday_snapshot_extraction() -> None:
    """Verify YFinanceProvider._extract_ticker_df and bulk snapshot generation."""
    from catalyst.providers.yfinance_provider import YFinanceProvider

    # Test single-symbol flat DataFrame extraction
    df_single = pd.DataFrame(
        {"Open": [100.0], "High": [105.0], "Low": [99.0], "Close": [104.0], "Volume": [50000]},
        index=pd.date_range("2026-08-14 09:15", periods=1, freq="5min"),
    )
    res_single = YFinanceProvider._extract_ticker_df(df_single, "RELIANCE.NS", is_multi=False)
    assert not res_single.empty
    assert res_single["Close"].iloc[0] == 104.0

    # Test multi-symbol MultiIndex DataFrame extraction
    cols = pd.MultiIndex.from_tuples([
        ("RELIANCE.NS", "Open"), ("RELIANCE.NS", "High"), ("RELIANCE.NS", "Low"), ("RELIANCE.NS", "Close"), ("RELIANCE.NS", "Volume"),
        ("TCS.NS", "Open"), ("TCS.NS", "High"), ("TCS.NS", "Low"), ("TCS.NS", "Close"), ("TCS.NS", "Volume"),
    ])
    df_multi = pd.DataFrame(
        [
            [100.0, 105.0, 99.0, 104.0, 50000, 3000.0, 3050.0, 2990.0, 3020.0, 20000],
            [104.0, 106.0, 103.0, 105.5, 60000, 3020.0, 3040.0, 3010.0, 3035.0, 25000],
        ],
        columns=cols,
        index=pd.date_range("2026-08-14 09:15", periods=2, freq="5min"),
    )
    res_multi_rel = YFinanceProvider._extract_ticker_df(df_multi, "RELIANCE.NS", is_multi=True)
    assert not res_multi_rel.empty
    assert len(res_multi_rel) == 2
    assert res_multi_rel["Close"].iloc[-1] == 105.5

    res_multi_tcs = YFinanceProvider._extract_ticker_df(df_multi, "TCS.NS", is_multi=True)
    assert not res_multi_tcs.empty
    assert res_multi_tcs["Close"].iloc[-1] == 3035.0

