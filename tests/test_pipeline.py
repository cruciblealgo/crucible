"""End-to-end mock pipeline test suite.

Tests the entire Catalyst-VCP Engine pipeline using mock data —
no live APIs, no network access, no market hours required.

Run with:
    pytest tests/test_pipeline.py -v
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock, patch

import numpy as np
import pandas as pd
import pytest

from catalyst.config import Settings
from catalyst.filter import DedupEngine, NoiseFilter
from catalyst.models import (
    BTSTSignal,
    ConvictionSource,
    EventSource,
    IntradaySnapshot,
    LLMAnalysis,
    RawEvent,
    TradeMemo,
)
from catalyst.nlp_engine import _extract_json
from catalyst.notifier import format_trade_memo_telegram
from catalyst.strategy import StrategyEngine
from catalyst.technical_screener import (
    BTSTExecutor,
    TechnicalScreenerEngine,
    TrendTemplateScreener,
    VCPDetector,
    VolumeAsymmetryEngine,
)


# ═══════════════════════════════════════════════════════════════════════════
# Fixtures
# ═══════════════════════════════════════════════════════════════════════════


@pytest.fixture
def settings() -> Settings:
    """Create test settings with default values."""
    return Settings(
        GEMINI_API_KEY="test-key",
        TELEGRAM_BOT_TOKEN="",
        TELEGRAM_CHAT_ID="",
        SUPABASE_URL="",
        SUPABASE_KEY="",
    )


@pytest.fixture
def sample_event() -> RawEvent:
    """A realistic BSE corporate announcement headline."""
    return RawEvent(
        source=EventSource.BSE,
        headline=(
            "Reliance Industries Ltd has informed the Exchange that "
            "the Company has received an order worth Rs. 2,400 Crore "
            "from ONGC for deep-water exploration services."
        ),
        url="https://www.bseindia.com/example.pdf",
        published_at=datetime.now(timezone.utc),
        scrip_code="500325",
        company_name="RELIANCE INDUSTRIES LTD.",
    )


@pytest.fixture
def noise_event() -> RawEvent:
    """A compliance noise event that should be filtered."""
    return RawEvent(
        source=EventSource.BSE,
        headline="Loss of Share Certificates - Duplicate Issuance",
        url="",
        scrip_code="500123",
    )


@pytest.fixture
def sample_analysis() -> LLMAnalysis:
    """A mock LLM analysis result."""
    return LLMAnalysis(
        ticker="NSE:RELIANCE",
        company_name="Reliance Industries Ltd",
        event_category="Order Win",
        impact_score=8,
        trade_idea="Swing Bullish",
        key_catalyst_summary=(
            "Won ₹2,400 Cr ONGC contract for deep-water exploration. "
            "Significant order representing strong demand."
        ),
    )


def _make_ohlcv(
    days: int = 300,
    base_price: float = 2500.0,
    trend: float = 0.001,
    volatility: float = 0.015,
    seed: int = 42,
) -> pd.DataFrame:
    """Generate synthetic OHLCV data for testing.

    Creates a realistic uptrending stock with configurable drift and
    volatility.  The last 30 days are given lower volatility to simulate
    a VCP-like contraction.
    """
    rng = np.random.RandomState(seed)
    dates = pd.bdate_range(end=datetime.now(), periods=days)

    prices = [base_price]
    for i in range(1, days):
        # Reduce volatility in the final 30 bars (simulate contraction)
        vol = volatility * 0.4 if i >= days - 30 else volatility
        ret = trend + rng.normal(0, vol)
        prices.append(prices[-1] * (1 + ret))

    closes = np.array(prices)
    highs = closes * (1 + rng.uniform(0.002, 0.02, days))
    lows = closes * (1 - rng.uniform(0.002, 0.02, days))
    opens = closes * (1 + rng.uniform(-0.01, 0.01, days))

    # Volume: higher on up days, lower on down days (asymmetry)
    base_vol = 1_000_000
    volumes = []
    for i in range(days):
        if closes[i] >= opens[i]:
            volumes.append(int(base_vol * rng.uniform(1.2, 2.0)))
        else:
            volumes.append(int(base_vol * rng.uniform(0.3, 0.7)))

    # Last 3 days: very low volume (VDU simulation)
    for i in range(-3, 0):
        volumes[i] = int(base_vol * 0.3)

    return pd.DataFrame(
        {
            "Open": opens,
            "High": highs,
            "Low": lows,
            "Close": closes,
            "Volume": volumes,
        },
        index=dates,
    )


# ═══════════════════════════════════════════════════════════════════════════
# Tests: Deduplication Engine
# ═══════════════════════════════════════════════════════════════════════════


class TestDedupEngine:
    def test_new_event_is_not_duplicate(self, settings: Settings, sample_event: RawEvent):
        dedup = DedupEngine(settings)
        assert not dedup.is_duplicate(sample_event)
        assert sample_event.fingerprint != ""

    def test_same_event_is_duplicate(self, settings: Settings, sample_event: RawEvent):
        dedup = DedupEngine(settings)
        dedup.is_duplicate(sample_event)
        assert dedup.is_duplicate(sample_event)

    def test_cold_start_absorption(self, settings: Settings, sample_event: RawEvent):
        dedup = DedupEngine(settings)
        assert not dedup.warmed_up

        dedup.absorb_batch([sample_event])
        assert dedup.warmed_up
        assert dedup.cache_size == 1

        # Event should now be considered a duplicate
        assert dedup.is_duplicate(sample_event)

    def test_different_events_not_duplicate(self, settings: Settings):
        dedup = DedupEngine(settings)
        event1 = RawEvent(source=EventSource.BSE, headline="Event A")
        event2 = RawEvent(source=EventSource.BSE, headline="Event B")
        assert not dedup.is_duplicate(event1)
        assert not dedup.is_duplicate(event2)

    def test_fingerprint_is_stable(self):
        fp1 = DedupEngine.fingerprint("Hello World")
        fp2 = DedupEngine.fingerprint("  Hello   World  ")
        assert fp1 == fp2  # Whitespace normalization


# ═══════════════════════════════════════════════════════════════════════════
# Tests: Noise Filter
# ═══════════════════════════════════════════════════════════════════════════


class TestNoiseFilter:
    def test_compliance_noise_is_filtered(self, noise_event: RawEvent):
        nf = NoiseFilter()
        assert nf.is_noise(noise_event)

    def test_trading_window_is_filtered(self):
        nf = NoiseFilter()
        event = RawEvent(
            source=EventSource.BSE,
            headline="Trading Window Closure for Insiders",
        )
        assert nf.is_noise(event)

    def test_xbrl_filing_is_filtered(self):
        nf = NoiseFilter()
        event = RawEvent(
            source=EventSource.BSE,
            headline="Submission of XBRL Filing for Q3 FY2025",
        )
        assert nf.is_noise(event)

    def test_real_catalyst_passes(self, sample_event: RawEvent):
        nf = NoiseFilter()
        assert not nf.is_noise(sample_event)

    def test_earnings_announcement_passes(self):
        nf = NoiseFilter()
        event = RawEvent(
            source=EventSource.RSS_ECONOMIC_TIMES,
            headline="TCS Q3 profit jumps 15% to Rs 12,000 crore, beats estimates",
        )
        assert not nf.is_noise(event)

    def test_stats_tracking(self, sample_event: RawEvent, noise_event: RawEvent):
        nf = NoiseFilter()
        nf.is_noise(sample_event)
        nf.is_noise(noise_event)
        stats = nf.stats
        assert stats["noise_dropped"] == 1
        assert stats["passed"] == 1
        assert stats["total"] == 2


# ═══════════════════════════════════════════════════════════════════════════
# Tests: JSON Extraction
# ═══════════════════════════════════════════════════════════════════════════


class TestJSONExtraction:
    def test_pure_json(self):
        text = '{"ticker": "NSE:TCS", "impact_score": 7}'
        result = _extract_json(text)
        assert result is not None
        assert result["ticker"] == "NSE:TCS"

    def test_fenced_json(self):
        text = '```json\n{"ticker": "NSE:TCS", "impact_score": 7}\n```'
        result = _extract_json(text)
        assert result is not None
        assert result["impact_score"] == 7

    def test_embedded_json(self):
        text = 'Here is the analysis:\n{"ticker": "NSE:TCS"}\nEnd.'
        result = _extract_json(text)
        assert result is not None

    def test_invalid_json(self):
        text = "This is not JSON at all."
        result = _extract_json(text)
        assert result is None


# ═══════════════════════════════════════════════════════════════════════════
# Tests: Stage 2 Trend Template
# ═══════════════════════════════════════════════════════════════════════════


class TestStage2TrendTemplate:
    def test_uptrending_stock_passes(self):
        screener = TrendTemplateScreener()
        df = _make_ohlcv(days=300, trend=0.001, seed=42)
        result = screener.evaluate(df, "RELIANCE")

        assert result.close > 0
        assert result.sma50 > 0
        assert result.sma200 > 0
        assert result.passes_template is True
        assert result.sma200_slope_rising is True
        assert result.pct_from_52w_high >= 0.80

    def test_downtrending_stock_fails(self):
        screener = TrendTemplateScreener()
        df = _make_ohlcv(days=300, trend=-0.002, seed=42)
        result = screener.evaluate(df, "WEAK_STOCK")

        assert result.passes_template is False

    def test_insufficient_data(self):
        screener = TrendTemplateScreener()
        df = _make_ohlcv(days=100)  # Less than 252
        result = screener.evaluate(df, "SHORT")

        assert result.passes_template is False


# ═══════════════════════════════════════════════════════════════════════════
# Tests: VCP Detector
# ═══════════════════════════════════════════════════════════════════════════


class TestVCPDetector:
    def test_contracting_base_is_valid(self, settings: Settings):
        detector = VCPDetector(settings)
        df = _make_ohlcv(days=300, trend=0.001, volatility=0.015, seed=42)
        result = detector.detect(df, "RELIANCE")

        assert len(result.contractions) > 0
        assert result.pivot_price > 0
        assert result.num_contractions >= 2

    def test_empty_data(self, settings: Settings):
        detector = VCPDetector(settings)
        df = pd.DataFrame(columns=["Open", "High", "Low", "Close", "Volume"])
        result = detector.detect(df, "EMPTY")

        assert not result.is_valid
        assert len(result.contractions) == 0

    def test_contraction_math(self, settings: Settings):
        detector = VCPDetector(settings)
        df = _make_ohlcv(days=300, seed=42)
        result = detector.detect(df, "TEST")

        for c in result.contractions:
            expected_range = (c.period_high - c.period_low) / c.period_high
            assert abs(c.range_pct - round(expected_range, 4)) < 0.001


# ═══════════════════════════════════════════════════════════════════════════
# Tests: Volume Asymmetry
# ═══════════════════════════════════════════════════════════════════════════


class TestVolumeAsymmetry:
    def test_asymmetric_volume_detected(self, settings: Settings):
        engine = VolumeAsymmetryEngine(settings)
        df = _make_ohlcv(days=300, seed=42)
        result = engine.analyze(df, base_lookback=30, ticker="RELIANCE")

        assert result.sma_vol_20 > 0
        assert result.avg_green_ratio > 0
        assert result.avg_red_ratio > 0
        # Our synthetic data has low red-day volume
        assert result.avg_red_ratio < result.avg_green_ratio

    def test_vdu_trigger(self, settings: Settings):
        engine = VolumeAsymmetryEngine(settings)
        df = _make_ohlcv(days=300, seed=42)  # Last 3 days have low volume
        result = engine.analyze(df, base_lookback=30, ticker="VDU_TEST")

        assert result.vdu_triggered is True

    def test_distribution_detection(self, settings: Settings):
        engine = VolumeAsymmetryEngine(settings)
        # Create data with high red-day volume (distribution)
        df = _make_ohlcv(days=300, seed=42)
        # Inject a high-volume red day
        idx = len(df) - 15
        df.iloc[idx, df.columns.get_loc("Close")] = df.iloc[idx]["Open"] * 0.98
        df.iloc[idx, df.columns.get_loc("Volume")] = 5_000_000

        result = engine.analyze(df, base_lookback=30, ticker="DIST_TEST")
        assert result.distribution_detected is True


# ═══════════════════════════════════════════════════════════════════════════
# Tests: BTST Executor
# ═══════════════════════════════════════════════════════════════════════════


class TestBTSTExecutor:
    def test_strong_btst_signal_passes(self, settings: Settings):
        executor = BTSTExecutor(settings)
        snapshot = IntradaySnapshot(
            ticker="RELIANCE",
            ltp=2860.0,
            day_high=2870.0,
            day_low=2820.0,  # CLR = (2860-2820)/(2870-2820) = 0.80
            vwap=2830.0,
            intraday_volume=5_000_000,
            prev_day_volume=2_000_000,
            price_change_pct=2.5,
            oi_change_pct=5.0,
        )

        signal = executor.evaluate(snapshot)
        assert signal.passes_btst is True
        assert signal.clr >= 0.80
        assert signal.intraday_volume_ratio >= 1.50
        assert signal.fo_long_buildup is True

    def test_weak_clr_fails(self, settings: Settings):
        executor = BTSTExecutor(settings)
        snapshot = IntradaySnapshot(
            ticker="WEAK",
            ltp=100.0,
            day_high=200.0,
            day_low=50.0,  # CLR = (100-50)/(200-50) = 0.33
            vwap=95.0,
            intraday_volume=5_000_000,
            prev_day_volume=2_000_000,
        )

        signal = executor.evaluate(snapshot)
        assert signal.passes_btst is False
        assert signal.clr < 0.80

    def test_below_vwap_fails(self, settings: Settings):
        executor = BTSTExecutor(settings)
        snapshot = IntradaySnapshot(
            ticker="BELOW_VWAP",
            ltp=95.0,
            day_high=100.0,
            day_low=80.0,  # CLR = (95-80)/(100-80) = 0.75 < 0.80
            vwap=97.0,  # LTP < VWAP
            intraday_volume=5_000_000,
            prev_day_volume=2_000_000,
        )

        signal = executor.evaluate(snapshot)
        assert signal.passes_btst is False


# ═══════════════════════════════════════════════════════════════════════════
# Tests: Strategy Fusion
# ═══════════════════════════════════════════════════════════════════════════


class TestStrategyFusion:
    def test_high_conviction_catalyst_and_tech(
        self, settings: Settings, sample_event: RawEvent, sample_analysis: LLMAnalysis
    ):
        """High impact + technical pass → HIGH_CONVICTION."""
        from catalyst.models import Stage2Result, TechnicalSetup, VCPResult, VolumeProfile

        tech_cache = {
            "RELIANCE": TechnicalSetup(
                ticker="RELIANCE",
                stage2=Stage2Result(
                    close=2850, sma50=2800, sma200=2600,
                    passes_template=True, high_52w=2900,
                    pct_from_52w_high=0.98,
                ),
                vcp=VCPResult(
                    is_valid=True, pivot_price=2870,
                    final_spread_pct=0.04, base_low=2750,
                ),
                volume=VolumeProfile(
                    distribution_detected=False,
                    vdu_triggered=True,
                ),
                passes_all=True,
                composite_score=8.5,
            )
        }

        strategy = StrategyEngine(settings, tech_cache)
        memo = strategy.evaluate_catalyst(sample_event, sample_analysis)

        assert memo is not None
        assert memo.conviction == ConvictionSource.HIGH_CONVICTION
        assert memo.confidence in ("High", "Very High")
        assert memo.entry_price > 0
        assert memo.stop_loss > 0
        assert memo.target_1 > memo.entry_price
        assert memo.risk_pct > 0
        assert memo.risk_pct <= 0.04  # Max risk cap

    def test_catalyst_only_no_tech(
        self, settings: Settings, sample_event: RawEvent, sample_analysis: LLMAnalysis
    ):
        """High impact but no technical cache → CATALYST_ONLY."""
        strategy = StrategyEngine(settings, {})
        memo = strategy.evaluate_catalyst(sample_event, sample_analysis)

        assert memo is not None
        assert memo.conviction == ConvictionSource.CATALYST_ONLY
        assert memo.confidence == "Medium"

    def test_low_impact_no_tech_skipped(
        self, settings: Settings, sample_event: RawEvent
    ):
        """Low impact + no tech → SKIP (returns None)."""
        low_analysis = LLMAnalysis(
            ticker="NSE:UNKNOWN",
            impact_score=3,
            event_category="Other",
            trade_idea="Neutral",
        )
        strategy = StrategyEngine(settings, {})
        memo = strategy.evaluate_catalyst(sample_event, low_analysis)

        assert memo is None

    def test_alert_dispatch_criteria(self, settings: Settings):
        strategy = StrategyEngine(settings, {})

        high_conv_memo = TradeMemo(
            ticker="TEST",
            conviction=ConvictionSource.HIGH_CONVICTION,
        )
        assert strategy.should_dispatch_alert(high_conv_memo)

        btst_memo = TradeMemo(
            ticker="TEST",
            conviction=ConvictionSource.BTST_ALERT,
        )
        assert strategy.should_dispatch_alert(btst_memo)

        tech_only_memo = TradeMemo(
            ticker="TEST",
            conviction=ConvictionSource.TECHNICAL_ONLY,
        )
        assert not strategy.should_dispatch_alert(tech_only_memo)


# ═══════════════════════════════════════════════════════════════════════════
# Tests: Telegram Formatting
# ═══════════════════════════════════════════════════════════════════════════


class TestTelegramFormatting:
    def test_format_complete_memo(self):
        memo = TradeMemo(
            ticker="RELIANCE",
            company_name="Reliance Industries Ltd",
            event_category="Order Win",
            catalyst_impact=8,
            catalyst_summary="Won ₹2,400 Cr ONGC contract",
            trade_idea="Swing Bullish",
            stage2_pass=True,
            vcp_valid=True,
            vcp_pivot=2870.0,
            volume_profile_clean=True,
            vdu_triggered=True,
            entry_price=2850.0,
            stop_loss=2750.0,
            target_1=3000.0,
            target_2=3100.0,
            risk_pct=0.035,
            reward_risk_ratio=1.5,
            position_risk_label="3.5% risk",
            conviction=ConvictionSource.HIGH_CONVICTION,
            confidence="Very High",
        )

        text = format_trade_memo_telegram(memo)
        assert "CATALYST ALERT" in text
        assert "RELIANCE" in text
        assert "Order Win" in text
        assert "Entry" in text
        assert "Stop Loss" in text
        assert "Very High" in text

    def test_escape_special_chars(self):
        memo = TradeMemo(
            ticker="M&M",
            company_name="Mahindra & Mahindra",
            event_category="Earnings Beat",
            catalyst_impact=7,
            catalyst_summary="Q3 PAT up 25% (YoY) to ₹3,500 Cr.",
            conviction=ConvictionSource.CATALYST_ONLY,
        )

        text = format_trade_memo_telegram(memo)
        # Verify the formatter produces a valid string without crashing
        assert "CATALYST ALERT" in text
        assert "Earnings Beat" in text
        # HTML mode: ampersand should be escaped to &amp;
        assert "M&amp;M" in text
        assert "Mahindra &amp; Mahindra" in text

    def test_dotted_ticker_no_crash(self):
        """Tickers like CONCOR.NS, L&T.NS must not crash HTML formatting."""
        memo = TradeMemo(
            ticker="CONCOR.NS",
            company_name="Container Corp of India",
            event_category="Board Meeting",
            catalyst_impact=5,
            catalyst_summary="Quarterly results declared.",
            conviction=ConvictionSource.CATALYST_ONLY,
            entry_price=750.0,
            stop_loss=720.0,
            target_1=800.0,
            target_2=830.0,
            risk_pct=0.04,
            reward_risk_ratio=1.7,
            position_risk_label="4.0% risk",
        )

        text = format_trade_memo_telegram(memo)
        assert "CONCOR.NS" in text
        assert "Trade Setup" in text
        # Dots, hyphens should pass through without escaping in HTML mode
        assert "." in text


# ═══════════════════════════════════════════════════════════════════════════
# Tests: Risk Calculator
# ═══════════════════════════════════════════════════════════════════════════


class TestRiskCalculator:
    def test_risk_capped_at_4_percent(self, settings: Settings):
        from catalyst.models import Stage2Result, TechnicalSetup, VCPResult, VolumeProfile

        tech_cache = {
            "TEST": TechnicalSetup(
                ticker="TEST",
                stage2=Stage2Result(close=100, passes_template=True, high_52w=105),
                vcp=VCPResult(is_valid=True, pivot_price=102, base_low=90),
                volume=VolumeProfile(distribution_detected=False),
                passes_all=True,
                composite_score=8,
            )
        }

        strategy = StrategyEngine(settings, tech_cache)
        event = RawEvent(source=EventSource.BSE, headline="Big order win")
        analysis = LLMAnalysis(
            ticker="NSE:TEST", impact_score=9, event_category="Order Win"
        )

        memo = strategy.evaluate_catalyst(event, analysis)
        assert memo is not None
        assert memo.risk_pct <= 0.04

    def test_target1_greater_than_entry(self, settings: Settings):
        from catalyst.models import Stage2Result, TechnicalSetup, VCPResult, VolumeProfile

        tech_cache = {
            "TEST2": TechnicalSetup(
                ticker="TEST2",
                stage2=Stage2Result(close=500, passes_template=True, high_52w=520),
                vcp=VCPResult(is_valid=True, pivot_price=510, base_low=485),
                volume=VolumeProfile(distribution_detected=False),
                passes_all=True,
                composite_score=7,
            )
        }

        strategy = StrategyEngine(settings, tech_cache)
        event = RawEvent(source=EventSource.BSE, headline="FDA approval")
        analysis = LLMAnalysis(
            ticker="NSE:TEST2", impact_score=8, event_category="FDA Approval"
        )

        memo = strategy.evaluate_catalyst(event, analysis)
        assert memo is not None
        assert memo.target_1 > memo.entry_price
        assert memo.target_2 > memo.target_1
        assert memo.reward_risk_ratio >= 1.0
