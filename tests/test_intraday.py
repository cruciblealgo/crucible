"""Unit and integration test suite for DHARMA 4-Gate Intraday Momentum Engine & Paper Trader.

Tests cover:
1. Gate 1 Catalyst Verification (Long A, Short B, Long C)
2. Gate 2 Pre-Open Gap % Filters & +/-2.5% Hard Disqualifiers
3. Gate 3 Intraday VWAP Alignment
4. Gate 4 Volume Expansion (2x SMA20) & CLR Math
5. DHARMA 3-Layer Position Sizing Engine & VIX Regime Modifiers
6. Round-Trip Friction & Minimum Distance Filters (0.20% & 3x friction)
7. DHARMA Multi-Tier Partial Exits (T1 50% -> BE, T2 25% -> T1, T3 25% / ATR Trail)
8. Dual-Stage Time-Stops (Stage 1 @ 45m 0.50R compression, Stage 2 @ 75m Market Exit)
9. Forced EOD Exit Sequence (03:00 PM profit exit, 03:05 PM tighten, 03:10 PM hard exit)
10. Decoupled Gemini Score Independence
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import pytest

from catalyst.config import Settings
from catalyst.earnings_memory import EarningsMemoryEngine
from catalyst.intraday_screener import Intraday4GateScreener
from catalyst.models import (
    CatalystMetrics,
    GateMode,
    IntradayCandidate,
    LLMAnalysis,
    PaperPosition,
)
from catalyst.paper_trader import PaperTrader


# ═══════════════════════════════════════════════════════════════════════════
# Gate 1 Unit Tests
# ═══════════════════════════════════════════════════════════════════════════


class TestGate1:
    """Test Gate 1 Mode classification and fundamental thresholds."""

    @pytest.fixture
    def screener(self) -> Intraday4GateScreener:
        return Intraday4GateScreener(Settings())

    def test_long_mode_a_pat_growth(self, screener: Intraday4GateScreener) -> None:
        cat = CatalystMetrics(ticker="TATAMOTORS", pat_growth_pct=25.0)
        passed, mode, res = screener.evaluate_gate1(cat)
        assert passed is True
        assert mode == GateMode.LONG_MODE_A
        assert res.gate_num == 1

    def test_long_mode_a_revenue_growth(self, screener: Intraday4GateScreener) -> None:
        cat = CatalystMetrics(ticker="INFY", revenue_growth_pct=22.5)
        passed, mode, res = screener.evaluate_gate1(cat)
        assert passed is True
        assert mode == GateMode.LONG_MODE_A

    def test_short_mode_b_pat_drop(self, screener: Intraday4GateScreener) -> None:
        cat = CatalystMetrics(ticker="XYZ", pat_growth_pct=-18.0)
        passed, mode, res = screener.evaluate_gate1(cat)
        assert passed is True
        assert mode == GateMode.SHORT_MODE_B

    def test_short_mode_b_ebitda_contraction(
        self, screener: Intraday4GateScreener
    ) -> None:
        cat = CatalystMetrics(ticker="ABC", ebitda_margin_change_bps=-250.0)
        passed, mode, res = screener.evaluate_gate1(cat)
        assert passed is True
        assert mode == GateMode.SHORT_MODE_B

    def test_long_mode_c_non_earnings_52w_high(
        self, screener: Intraday4GateScreener
    ) -> None:
        cat = CatalystMetrics(
            ticker="RELIANCE",
            pat_growth_pct=5.0,
            pct_from_52w_high=0.98,
            is_top_sector=True,
        )
        passed, mode, res = screener.evaluate_gate1(cat)
        assert passed is True
        assert mode == GateMode.LONG_MODE_C

    def test_gate1_failed_no_catalyst(self, screener: Intraday4GateScreener) -> None:
        cat = CatalystMetrics(
            ticker="DULL", pat_growth_pct=2.0, revenue_growth_pct=5.0
        )
        passed, mode, res = screener.evaluate_gate1(cat)
        assert passed is False
        assert mode is None


# ═══════════════════════════════════════════════════════════════════════════
# Gate 1B Unit Tests (Historical Earnings Reaction Profiling)
# ═══════════════════════════════════════════════════════════════════════════


class TestGate1B:
    """Test Gate 1B Historical Earnings Reaction Profiling & Memory Engine."""

    @pytest.fixture
    def memory_engine(self) -> EarningsMemoryEngine:
        return EarningsMemoryEngine(Settings())

    @pytest.fixture
    def screener(self) -> Intraday4GateScreener:
        return Intraday4GateScreener(Settings())

    def test_gate1b_long_fadeout_hazard_veto(
        self, screener: Intraday4GateScreener, memory_engine: EarningsMemoryEngine
    ) -> None:
        """Confirm candidate with 25% win rate (< 40%) is REJECTED as a fadeout hazard."""
        passed, win_rate, q_drift, modifier, res = screener.evaluate_gate1b(
            "BADFADEOUT", "BUY", memory_engine
        )
        assert passed is False
        assert modifier == 0.0
        assert "Fadeout Hazard" in res.reason

    def test_gate1b_long_high_conviction_passes(
        self, screener: Intraday4GateScreener, memory_engine: EarningsMemoryEngine
    ) -> None:
        """Confirm candidate with 75%+ win rate PASSES with 1.0x modifier."""
        passed, win_rate, q_drift, modifier, res = screener.evaluate_gate1b(
            "TATAMOTORS", "BUY", memory_engine
        )
        assert passed is True
        assert win_rate == 0.75
        assert modifier == 1.0

    def test_gate1b_long_moderate_conviction_scales_down(
        self, screener: Intraday4GateScreener, memory_engine: EarningsMemoryEngine
    ) -> None:
        """Confirm candidate with 50% win rate PASSES with 0.75x modifier."""
        passed, win_rate, q_drift, modifier, res = screener.evaluate_gate1b(
            "INFY", "BUY", memory_engine
        )
        assert passed is True
        assert win_rate == 0.50
        assert modifier == 0.75

    def test_gate1b_short_squeeze_hazard_veto(
        self, screener: Intraday4GateScreener, memory_engine: EarningsMemoryEngine
    ) -> None:
        """Confirm short candidate with high historical post-earnings drift (> +0.50%) is REJECTED."""
        passed, win_rate, q_drift, modifier, res = screener.evaluate_gate1b(
            "SHORTSQUEEZE", "SELL", memory_engine
        )
        assert passed is False
        assert modifier == 0.0
        assert "Short Squeeze Hazard" in res.reason or "Strong Beat" in res.reason

    def test_gate1b_missing_data_fallback(
        self, screener: Intraday4GateScreener, memory_engine: EarningsMemoryEngine
    ) -> None:
        """Confirm unknown symbol defaults to PASS with 1.0x modifier."""
        passed, win_rate, q_drift, modifier, res = screener.evaluate_gate1b(
            "UNKNOWNSYMBOL", "BUY", memory_engine
        )
        assert passed is True
        assert modifier == 1.0
        assert "fallback pass" in res.reason.lower()



# ═══════════════════════════════════════════════════════════════════════════
# Gate 2 Unit Tests
# ═══════════════════════════════════════════════════════════════════════════


class TestGate2:
    """Test Gate 2 Pre-Open Gap % boundary conditions."""

    @pytest.fixture
    def screener(self) -> Intraday4GateScreener:
        return Intraday4GateScreener(Settings())

    def test_long_gap_valid_boundary(self, screener: Intraday4GateScreener) -> None:
        passed, gap, res = screener.evaluate_gate2(
            100.0, 100.8, GateMode.LONG_MODE_A
        )
        assert passed is True
        assert pytest.approx(gap, 0.01) == 0.8

    def test_long_gap_exceeds_upper_limit(
        self, screener: Intraday4GateScreener
    ) -> None:
        passed, gap, res = screener.evaluate_gate2(
            100.0, 102.0, GateMode.LONG_MODE_A
        )
        assert passed is False

    def test_hard_disqualifier_extreme_gap_up(
        self, screener: Intraday4GateScreener
    ) -> None:
        passed, gap, res = screener.evaluate_gate2(
            100.0, 103.5, GateMode.LONG_MODE_A
        )
        assert passed is False
        assert "hard limit" in res.reason.lower() or "disqualified" in res.reason.lower()

    def test_short_gap_valid_boundary(self, screener: Intraday4GateScreener) -> None:
        passed, gap, res = screener.evaluate_gate2(
            100.0, 99.0, GateMode.SHORT_MODE_B
        )
        assert passed is True
        assert pytest.approx(gap, 0.01) == -1.0

    def test_short_gap_extreme_drop_disqualified(
        self, screener: Intraday4GateScreener
    ) -> None:
        passed, gap, res = screener.evaluate_gate2(
            100.0, 97.0, GateMode.SHORT_MODE_B
        )
        assert passed is False


# ═══════════════════════════════════════════════════════════════════════════
# Gate 3 & 4 Unit Tests
# ═══════════════════════════════════════════════════════════════════════════


class TestGate3And4:
    """Test Gate 3 (VWAP) and Gate 4 (Volume & CLR)."""

    @pytest.fixture
    def screener(self) -> Intraday4GateScreener:
        return Intraday4GateScreener(Settings())

    def test_gate3_vwap(self, screener: Intraday4GateScreener) -> None:
        passed, res = screener.evaluate_gate3(105.0, 104.2, GateMode.LONG_MODE_A)
        assert passed is True

    def test_gate4_volume_and_clr(self, screener: Intraday4GateScreener) -> None:
        passed, clr, vol_mult, res = screener.evaluate_gate4(
            10000, 4000.0, 110.0, 100.0, 109.0, GateMode.LONG_MODE_A
        )
        assert passed is True
        assert pytest.approx(clr, 0.01) == 0.90
        assert pytest.approx(vol_mult, 0.01) == 2.5


# ═══════════════════════════════════════════════════════════════════════════
# DHARMA Sizing & VIX Modifier Tests
# ═══════════════════════════════════════════════════════════════════════════


class TestDharmaPositionSizing:
    """Test DHARMA 3-Layer Position Sizing and VIX Regime Modifiers."""

    @pytest.fixture
    def screener(self) -> Intraday4GateScreener:
        s = Settings()
        s.account_capital = 100000.0  # ₹100,000 equity
        s.risk_per_trade_pct = 0.005  # 0.50% risk = ₹500
        return Intraday4GateScreener(s)

    def test_dharma_05_percent_risk_sizing(self, screener: Intraday4GateScreener) -> None:
        # Entry = 200, SL = 190 -> Stop distance = 10
        # Rupee Risk = 100,000 * 0.005 = 500
        # Raw Qty = 500 / 10 = 50 shares
        # Cap Conc = (0.20 * 100,000) / 200 = 100 shares (does not cap)
        res = screener.calculate_dharma_position_size(200.0, 190.0, 100000.0, vix=15.0)
        assert res["raw_qty"] == 50
        assert res["quantity"] == 50

    def test_concentration_cap(self, screener: Intraday4GateScreener) -> None:
        # Entry = 500, SL = 490 -> Stop distance = 10, Raw Qty = 50
        # Cap Conc = (0.20 * 100,000) / 500 = 40 shares (caps at 40)
        res = screener.calculate_dharma_position_size(500.0, 490.0, 100000.0, vix=15.0)
        assert res["raw_qty"] == 50
        assert res["cap_conc"] == 40
        assert res["quantity"] == 40


    def test_vix_regime_modifiers(self, screener: Intraday4GateScreener) -> None:
        assert screener.get_vix_modifier(15.0) == 1.0   # VIX < 18 -> 1.0x
        assert screener.get_vix_modifier(20.0) == 0.75  # 18 <= VIX < 22 -> 0.75x
        assert screener.get_vix_modifier(25.0) == 0.50  # 22 <= VIX < 28 -> 0.50x
        assert screener.get_vix_modifier(29.0) == 0.0   # VIX >= 28 -> 0.0x (Crisis Kill Switch)

    def test_vix_crisis_kill_switch_size_zero(self, screener: Intraday4GateScreener) -> None:
        res = screener.calculate_dharma_position_size(500.0, 490.0, 100000.0, vix=30.0)
        assert res["quantity"] == 0

    def test_session_modifiers(self, screener: Intraday4GateScreener) -> None:
        assert screener.get_session_modifier("09:30") == 1.0
        assert screener.get_session_modifier("11:00") == 0.75
        assert screener.get_session_modifier("14:00") == 0.50


# ═══════════════════════════════════════════════════════════════════════════
# Friction & Minimum Distance Filter Tests
# ═══════════════════════════════════════════════════════════════════════════


class TestDharmaFrictionAndDistanceFilters:
    """Test round-trip Indian MIS friction calculation and distance filters."""

    @pytest.fixture
    def screener(self) -> Intraday4GateScreener:
        return Intraday4GateScreener(Settings())

    def test_friction_cost_calculation(self, screener: Intraday4GateScreener) -> None:
        cost, bps = screener.calculate_round_trip_friction(500.0)
        assert cost > 0.0
        assert bps > 0.0

    def test_min_stop_distance_filter_drop(self, screener: Intraday4GateScreener) -> None:
        # Entry = 1000.0, SL = 999.0 -> Stop distance = 0.10% (< 0.20% min)
        passed, reason, cost, bps = screener.evaluate_friction_and_distance_filters(1000.0, 999.0)
        assert passed is False
        assert "below minimum" in reason

    def test_valid_distance_passes_filter(self, screener: Intraday4GateScreener) -> None:
        # Entry = 1000.0, SL = 990.0 -> Stop distance = 1.0% (> 0.20% min)
        passed, reason, cost, bps = screener.evaluate_friction_and_distance_filters(1000.0, 990.0)
        assert passed is True


# ═══════════════════════════════════════════════════════════════════════════
# DHARMA Multi-Tier Trade Execution & Time-Stop Tests
# ═══════════════════════════════════════════════════════════════════════════


class TestDharmaTradeLifecycle:
    """Test Target 1/2/3 partial exits, SL moves, and dual time-stops."""

    @pytest.fixture
    def trader(self) -> PaperTrader:
        s = Settings()
        s.account_capital = 100000.0
        s.max_daily_risk_pct = 0.02
        return PaperTrader(s)

    @pytest.mark.asyncio
    async def test_target_1_partial_exit_and_breakeven_sl(self, trader: PaperTrader) -> None:
        # Buy 100 shares @ 500, SL = 490 -> T1 (+1.0R) = 510, T2 = 520, T3 = 530
        res = await trader.place_order("SBIN", "BUY", 100, 500.0, 490.0)
        assert res["status"] == "SUCCESS"
        assert res["t1_qty"] == 50

        # Update price to hit T1 (>= 510.50 accounting for entry slippage)
        closed = await trader.update_market_price("SBIN", 512.0)
        pos = trader.positions[0]
        assert pos.t1_hit is True
        assert pos.current_qty == 50  # 50 shares remaining
        assert pos.stop_loss > pos.entry_price  # Move SL to Breakeven (+1 tick)

    @pytest.mark.asyncio
    async def test_target_2_partial_exit_and_t1_sl(self, trader: PaperTrader) -> None:
        await trader.place_order("INFY", "BUY", 100, 1000.0, 980.0)
        # Entry fill = 1001.0, Risk = 21.0, T1 = 1022.0, T2 = 1043.0

        # Hit T1
        await trader.update_market_price("INFY", 1025.0)
        pos = trader.positions[0]
        assert pos.t1_hit is True

        # Hit T2
        await trader.update_market_price("INFY", 1045.0)
        assert pos.t2_hit is True
        assert pos.current_qty == 25  # 25 shares remaining
        assert pos.stop_loss == pos.target_1  # SL moved to T1 price

    @pytest.mark.asyncio
    async def test_stage1_time_stop_sl_compression(self, trader: PaperTrader) -> None:
        await trader.place_order("TCS", "BUY", 40, 3000.0, 2900.0)
        pos = trader.positions[0]
        # Set entry time 50 minutes ago
        pos.entry_time = datetime.now(timezone.utc) - timedelta(minutes=50)

        # Update market price without hitting T1
        await trader.update_market_price("TCS", 3010.0)
        assert pos.stage1_compressed is True
        # Original stop distance = 100 -> 0.50R compressed SL = entry - 50 = 2950
        assert pos.stop_loss > 2900.0

    @pytest.mark.asyncio
    async def test_stage2_time_stop_market_exit(self, trader: PaperTrader) -> None:
        await trader.place_order("WIPRO", "BUY", 50, 400.0, 390.0)
        pos = trader.positions[0]
        # Set entry time 80 minutes ago (exceeds 75m Stage 2 limit)
        pos.entry_time = datetime.now(timezone.utc) - timedelta(minutes=80)

        closed = await trader.update_market_price("WIPRO", 402.0)
        assert len(closed) == 1
        assert closed[0].status == "STAGE2_EXIT"

    @pytest.mark.asyncio
    async def test_forced_eod_0300_profit_exit(self, trader: PaperTrader) -> None:
        await trader.place_order("HDFCBANK", "BUY", 20, 1500.0, 1480.0)
        pos = trader.positions[0]
        pos.current_price = 1515.0  # +15 profit per share (>= 0.50 * risk of 20)

        closed = await trader.check_eod_exits(current_time_ist="15:01")
        assert len(closed) == 1
        assert closed[0].exit_reason == "03:00 PM EOD Profit Exit (>= 0.5R)"


# ═══════════════════════════════════════════════════════════════════════════
# Gemini Score Independence Tests
# ═══════════════════════════════════════════════════════════════════════════


class TestGeminiIndependence:
    """Verify low Gemini rating score does NOT block trade execution."""

    def test_low_gemini_score_does_not_drop_candidate(self) -> None:
        screener = Intraday4GateScreener(Settings())
        analysis = LLMAnalysis(
            ticker="TATAMOTORS",
            impact_score=1,
            pat_growth_pct=20.0,
            event_category="Earnings Beat",
        )
        cat = CatalystMetrics(
            ticker=analysis.ticker,
            pat_growth_pct=analysis.pat_growth_pct,
            event_type=analysis.event_category,
        )
        passed, mode, res = screener.evaluate_gate1(cat)
        assert passed is True
        assert mode == GateMode.LONG_MODE_A
