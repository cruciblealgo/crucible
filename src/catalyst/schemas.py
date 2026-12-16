# ==========================================================
# Catalyst Terminal — Trade Memo Schemas
# ==========================================================
# Pydantic models specific to the catalyst trade-memo
# pipeline (Gemini structured output → Telegram alert).
#
# Kept separate from src/common/schemas.py to avoid coupling
# the Phase 2 catalyst layer with the Phase 1 ingestion layer.
# ==========================================================

from __future__ import annotations

from datetime import datetime
from typing import List, Literal

from pydantic import BaseModel, Field


class AnalystTradeMemo(BaseModel):
    """Structured institutional trade memo produced by Gemini.

    This model is passed directly to ``response_schema`` in the
    Gemini SDK so the LLM returns type-safe JSON matching this
    exact shape.
    """

    ticker: str = Field(
        ...,
        description="NSE ticker symbol (e.g. RELIANCE, TCS).",
    )
    catalyst_title: str = Field(
        ...,
        description="One-line title summarising the catalyst event.",
    )
    impact_score: int = Field(
        default=5,
        ge=1,
        le=10,
        description="Market impact score from 1 (negligible) to 10 (extreme).",
    )
    sentiment: str = Field(
        default="NEUTRAL",
        description='Directional sentiment: "BULLISH", "BEARISH", or "NEUTRAL".',
    )
    trade_bias: str = Field(
        default="Avoid / Priced In",
        description=(
            'Actionable trade bias: "Bullish Swing", '
            '"Intraday Momentum", or "Avoid / Priced In".'
        ),
    )
    mtf_suitable: bool = Field(
        default=False,
        description="Whether the setup is suitable for Margin Trading Facility.",
    )
    suggested_entry: str = Field(
        default="",
        description='Suggested entry zone, e.g. "₹82.50 - ₹83.10".',
    )
    stop_loss: str = Field(
        default="",
        description='Stop-loss level, e.g. "₹79.80".',
    )
    targets: List[str] = Field(
        default_factory=list,
        description=(
            'Tiered price targets, e.g. '
            '["T1: ₹86.50", "T2: ₹89.00", "T3: ₹92.50"].'
        ),
    )
    risk_reward_ratio: str = Field(
        default="",
        description='Risk-to-reward ratio, e.g. "1:2.8".',
    )
    thesis: str = Field(
        default="",
        description=(
            "2-sentence institutional summary connecting the catalyst "
            "to volume, delivery, and price-action context."
        ),
    )


# ==========================================================
# BTST / Swing Screener Signal
# ==========================================================

class BTSTSignal(BaseModel):
    """Technical screening output for BTST & Swing setups.

    Captures Minervini/Weinstein Stage 2 criteria, VCP
    detection, strict volume asymmetry engine, and 3:05 PM
    intraday BTST trigger metrics.
    """

    ticker: str = Field(
        ...,
        description="NSE ticker symbol (e.g. POLYCAB, LODHA).",
    )
    ltp: float = Field(
        default=0.0,
        description="Last traded price (₹).",
    )
    day_change_pct: float = Field(
        default=0.0,
        description="Day's percentage change.",
    )

    # ── Stage 2 / Trend Template ──
    stage2_score: int = Field(
        default=0,
        ge=0,
        le=3,
        description="Count of Weinstein Stage 2 criteria met (0-3).",
    )
    stage2_criteria: List[str] = Field(
        default_factory=list,
        description="List of Stage 2 criteria that passed.",
    )

    # ── VCP (Volatility Contraction Pattern) ──
    vcp_detected: bool = Field(
        default=False,
        description="Whether a VCP with tightening contractions was detected.",
    )
    vcp_contractions: int = Field(
        default=0,
        ge=0,
        description="Number of successive tightening contractions.",
    )
    final_contraction_pct: float = Field(
        default=0.0,
        description="Final (cheat) contraction range as % of price. ≤8% is ideal.",
    )

    # ── Volume Asymmetry Engine ──
    volume_asymmetry: float = Field(
        default=1.0,
        description="Up-day volume / Down-day volume ratio (20d window).",
    )
    demand_days: int = Field(
        default=0,
        description="Count of bullish days with volume ≥ 1.5x SMA(vol,20).",
    )
    supply_dry_days: int = Field(
        default=0,
        description="Count of bearish days with volume ≤ 0.6x SMA(vol,20) (VDU).",
    )
    volume_disqualified: bool = Field(
        default=False,
        description="True if a down day had volume > SMA(vol,20) inside base → hard reject.",
    )

    # ── RVOL & Delivery ──
    rvol: float = Field(
        default=1.0,
        description="Relative volume vs 20-day average.",
    )
    delivery_pct: float = Field(
        default=0.0,
        description="Delivery quantity as % of traded quantity.",
    )

    # ── 3:05 PM Intraday BTST Trigger ──
    intraday_high: float = Field(
        default=0.0,
        description="Intraday high price.",
    )
    intraday_low: float = Field(
        default=0.0,
        description="Intraday low price.",
    )
    closing_location_ratio: float = Field(
        default=0.0,
        description="(LTP - Low) / (High - Low). ≥ 0.80 required for BTST.",
    )
    vwap: float = Field(
        default=0.0,
        description="Intraday VWAP. LTP must be above VWAP for BTST trigger.",
    )
    vol_ratio_vs_yesterday: float = Field(
        default=1.0,
        description="Today's volume / yesterday's volume. ≥ 1.50 required.",
    )

    # ── Risk Management ──
    stop_loss: float = Field(
        default=0.0,
        description="Computed stop-loss level (₹).",
    )
    risk_pct: float = Field(
        default=0.0,
        description="(LTP - SL) / LTP × 100. Must be ≤ 4.5% to pass.",
    )

    # ── OI Context (F&O) ──
    oi_change_pct: float = Field(
        default=0.0,
        description="Open Interest change %. Positive = long buildup.",
    )

    # ── Scoring & Classification ──
    rs_rank: float = Field(
        default=0.0,
        description="Relative strength vs Nifty 50 (0-100 percentile).",
    )
    composite_score: float = Field(
        default=0.0,
        description="Weighted aggregate score for ranking (0-100).",
    )
    setup_type: Literal[
        "PEAD_BTST_SWING",
        "VCP_BREAKOUT",
        "STAGE2_PULLBACK",
        "VOLUME_SURGE",
    ] = Field(
        default="STAGE2_PULLBACK",
        description="Classified setup type.",
    )
    action: str = Field(
        default="WATCH",
        description="Action recommendation: STRONG BUY / BUY / WATCH.",
    )
    scan_time: datetime = Field(
        default_factory=datetime.now,
        description="Timestamp of the scan.",
    )


