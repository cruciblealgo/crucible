# ==========================================================
# Catalyst Terminal — Elite BTST & Swing Screener Engine
# ==========================================================
# Technical screener implementing:
#   1. Weinstein Stage 2 / Minervini Trend Template
#   2. VCP (Volatility Contraction Pattern) with cheat check
#   3. Strict Volume Asymmetry Engine with hard disqualification
#   4. 3:05 PM Intraday BTST Trigger (CLR, VWAP, Risk Filter)
#
# Formulas:
#   Stage 2:  Close > SMA(50) > SMA(200)
#             SMA(200)_today > SMA(200)_20d_ago
#             Close >= 0.80 × 52W_High
#   VCP:      Contraction_k < Contraction_{k-1}
#             Final cheat contraction ≤ 8%
#   Volume:   Demand: bullish vol >= 1.50× (or 2.50× for BTST)
#             VDU: bearish vol <= 0.60× (final < 0.50×)
#             HARD REJECT: down day vol > SMA(vol,20) in base
#   BTST:     CLR = (LTP - Low)/(High - Low) >= 0.80
#             LTP > VWAP
#             Vol_today >= 1.50 × Vol_yesterday
#             Risk% = (LTP - SL)/LTP × 100 <= 4.5%
#
# Public API:
#   run_btst_scan(deduplicator) -> list[BTSTSignal]
# ==========================================================

from __future__ import annotations

import asyncio
import logging
from datetime import datetime
from typing import Any

from src.common.config import (
    BTST_MAX_SIGNALS,
    BTST_MIN_STAGE2_SCORE,
    BTST_SCAN_CONCURRENCY,
    NIFTY_200_TICKERS,
)
from src.catalyst.schemas import BTSTSignal
from src.catalyst.dedup import AlertDeduplicator
from src.catalyst.market_data import get_market_microstructure

log = logging.getLogger("catalyst.btst")

# ── Concurrency limiter for yfinance calls ──
_semaphore: asyncio.Semaphore | None = None


def _get_semaphore() -> asyncio.Semaphore:
    """Lazy-init the semaphore (must be created inside an event loop)."""
    global _semaphore
    if _semaphore is None:
        _semaphore = asyncio.Semaphore(BTST_SCAN_CONCURRENCY)
    return _semaphore


# ==========================================================
# 1. TREND TEMPLATE — Weinstein Stage 2 / Minervini
# ==========================================================
# Criteria:
#   C1: Close > SMA(Close, 50) > SMA(Close, 200)
#   C2: SMA(Close, 200)_today > SMA(Close, 200)_20_days_ago
#   C3: Close >= 0.80 × 52_Week_High
# ==========================================================

def _sma(values: list[float], period: int) -> float:
    """Simple Moving Average over the last `period` values."""
    if len(values) < period:
        return 0.0
    return sum(values[-period:]) / period


def _check_stage2(
    closes: list[float],
    high_52w: float,
) -> tuple[int, list[str]]:
    """Evaluate the 3 strict Weinstein/Minervini Stage 2 criteria.

    Returns (score out of 3, list of criteria names that passed).
    """
    score = 0
    passed: list[str] = []

    if len(closes) < 200:
        # Degrade gracefully — need at least 200 bars for full eval
        if len(closes) < 50:
            return 0, []

    ltp = closes[-1]

    # ── Moving averages ──
    sma50 = _sma(closes, 50)
    sma200 = _sma(closes, 200) if len(closes) >= 200 else _sma(closes, len(closes))

    # C1: Close > SMA(50) > SMA(200)
    if ltp > sma50 > sma200 > 0:
        score += 1
        passed.append("TREND_ALIGNED")

    # C2: SMA(200)_today > SMA(200)_20_days_ago
    if len(closes) >= 220:
        sma200_20d_ago = sum(closes[-220:-20]) / 200
        if sma200 > sma200_20d_ago:
            score += 1
            passed.append("200DMA_RISING")
    elif len(closes) >= 200:
        # Not enough data for 20d-ago comparison, approximate with slope
        sma200_prev = sum(closes[-210:-10]) / 200 if len(closes) >= 210 else sma200
        if sma200 >= sma200_prev:
            score += 1
            passed.append("200DMA_RISING")

    # C3: Close >= 0.80 × 52-Week High
    if high_52w > 0 and ltp >= high_52w * 0.80:
        score += 1
        passed.append("NEAR_52W_HIGH")

    return score, passed


# ==========================================================
# 2. VCP — Volatility Contraction Pattern
# ==========================================================
# Measures successive pullback depths over the base period.
# Each contraction must be tighter than the prior one.
# Final "cheat" contraction: ≤ 8% price spread.
# ==========================================================

def _detect_vcp(
    highs: list[float],
    lows: list[float],
    closes: list[float],
    window: int = 50,
) -> tuple[bool, int, float]:
    """Detect VCP with successive tightening contractions.

    Returns (detected, contraction_count, final_contraction_pct).
    """
    if len(highs) < window or len(lows) < window:
        return False, 0, 0.0

    recent_highs = highs[-window:]
    recent_lows = lows[-window:]
    recent_closes = closes[-window:]

    # Find swing pivot points to measure contractions
    # Split the window into overlapping segments and measure
    # the high-low range of each segment
    seg_count = 5
    seg_size = window // seg_count
    contractions: list[float] = []

    for i in range(seg_count):
        start = i * seg_size
        end = min(start + seg_size, window)
        seg_h = recent_highs[start:end]
        seg_l = recent_lows[start:end]

        if not seg_h or not seg_l:
            continue

        seg_range = max(seg_h) - min(seg_l)
        mid_price = (max(seg_h) + min(seg_l)) / 2
        if mid_price > 0:
            range_pct = (seg_range / mid_price) * 100
            contractions.append(range_pct)

    if len(contractions) < 3:
        return False, 0, 0.0

    # Count successive tightening contractions
    # Contraction_k < Contraction_{k-1}
    tightening_count = 0
    for i in range(1, len(contractions)):
        if contractions[i] < contractions[i - 1]:
            tightening_count += 1

    # Final (cheat) contraction
    final_contraction = contractions[-1] if contractions else 0.0

    # VCP detected if:
    # - At least 2 tightening contractions
    # - Final contraction ≤ 8%
    detected = tightening_count >= 2 and final_contraction <= 8.0

    return detected, tightening_count, round(final_contraction, 2)


# ==========================================================
# 3. VOLUME ASYMMETRY ENGINE — Strict Enforcement
# ==========================================================
# Demand Days:  Bullish day vol >= 1.50 × SMA(vol, 20)
#               (BTST threshold: >= 2.50 ×)
# Supply VDU:   Bearish day vol <= 0.60 × SMA(vol, 20)
#               Final VDU: < 0.50 × SMA(vol, 20)
# HARD REJECT:  Down day with vol > SMA(vol, 20) inside base
# ==========================================================

def _analyze_volume_asymmetry(
    closes: list[float],
    volumes: list[float],
    window: int = 20,
    base_window: int = 40,
) -> dict[str, Any]:
    """Strict volume asymmetry analysis with hard disqualification.

    Returns dict with keys:
        volume_asymmetry, demand_days, supply_dry_days,
        disqualified, disqualify_reason
    """
    result = {
        "volume_asymmetry": 1.0,
        "demand_days": 0,
        "demand_days_btst": 0,  # Stricter 2.5x threshold
        "supply_dry_days": 0,
        "final_vdu": False,
        "disqualified": False,
        "disqualify_reason": "",
    }

    if len(closes) < base_window + 1 or len(volumes) < base_window + 1:
        return result

    # SMA(volume, 20) — rolling average
    sma_vol_20 = sum(volumes[-window - 1:-1]) / window if len(volumes) > window else 1.0
    if sma_vol_20 <= 0:
        return result

    up_vol = 0.0
    down_vol = 0.0
    demand_count = 0
    demand_count_btst = 0
    supply_dry_count = 0

    # Analyze the base window (most recent N bars)
    for i in range(-base_window, 0):
        if abs(i) >= len(closes):
            continue

        price_change = closes[i] - closes[i - 1]
        vol = volumes[i]

        # Compute rolling SMA(vol, 20) at this point
        vol_start = max(0, len(volumes) + i - window)
        vol_end = len(volumes) + i
        local_sma = sum(volumes[vol_start:vol_end]) / max(1, vol_end - vol_start)

        if local_sma <= 0:
            continue

        if price_change > 0:
            # ── Bullish day ──
            up_vol += vol

            # Demand day: vol >= 1.50 × SMA(vol, 20)
            if vol >= 1.50 * local_sma:
                demand_count += 1
            # BTST-grade demand: vol >= 2.50 × SMA(vol, 20)
            if vol >= 2.50 * local_sma:
                demand_count_btst += 1

        elif price_change < 0:
            # ── Bearish day ──
            down_vol += vol

            # Supply exhaustion / VDU: vol <= 0.60 × SMA(vol, 20)
            if vol <= 0.60 * local_sma:
                supply_dry_count += 1

            # *** HARD DISQUALIFICATION ***
            # Down day with volume > SMA(vol, 20) inside the base
            if vol > local_sma:
                result["disqualified"] = True
                result["disqualify_reason"] = (
                    f"Down-day vol ({vol:,.0f}) > SMA20 ({local_sma:,.0f}) "
                    f"at bar {i}"
                )

    # Volume asymmetry ratio
    if down_vol > 0:
        result["volume_asymmetry"] = round(up_vol / down_vol, 2)
    else:
        result["volume_asymmetry"] = 3.0  # All up days

    result["demand_days"] = demand_count
    result["demand_days_btst"] = demand_count_btst
    result["supply_dry_days"] = supply_dry_count

    # Check final VDU (most recent bearish day)
    for i in range(-1, -base_window, -1):
        if abs(i) >= len(closes):
            break
        if closes[i] < closes[i - 1]:
            local_sma = sma_vol_20
            if volumes[i] < 0.50 * local_sma:
                result["final_vdu"] = True
            break

    return result


# ==========================================================
# 4. 3:05 PM BTST INTRADAY TRIGGER
# ==========================================================
# CLR: (LTP - Low) / (High - Low) >= 0.80
# LTP > VWAP
# Vol_today >= 1.50 × Vol_yesterday
# Risk%: (LTP - SL) / LTP × 100 <= 4.5%
# ==========================================================

def _compute_btst_trigger(
    ltp: float,
    intraday_high: float,
    intraday_low: float,
    vwap: float,
    vol_today: float,
    vol_yesterday: float,
    sma200: float,
) -> dict[str, Any]:
    """Evaluate the 3:05 PM BTST intraday trigger conditions.

    Returns dict with computed metrics and pass/fail flags.
    """
    result = {
        "clr": 0.0,
        "clr_pass": False,
        "vwap_pass": False,
        "vol_ratio_pass": False,
        "vol_ratio": 1.0,
        "stop_loss": 0.0,
        "risk_pct": 0.0,
        "risk_pass": False,
        "all_pass": False,
    }

    # ── Closing Location Ratio ──
    price_range = intraday_high - intraday_low
    if price_range > 0:
        result["clr"] = round((ltp - intraday_low) / price_range, 4)
    result["clr_pass"] = result["clr"] >= 0.80

    # ── LTP > VWAP ──
    result["vwap_pass"] = ltp > vwap > 0

    # ── Volume ratio vs yesterday ──
    if vol_yesterday > 0:
        result["vol_ratio"] = round(vol_today / vol_yesterday, 2)
    result["vol_ratio_pass"] = result["vol_ratio"] >= 1.50

    # ── Stop Loss = max(SMA200, intraday_low, recent swing low) ──
    # Use the higher of SMA200 and intraday low as the stop
    stop_candidates = [intraday_low]
    if sma200 > 0:
        stop_candidates.append(sma200)
    result["stop_loss"] = round(max(stop_candidates), 2)

    # ── Risk Filter ──
    if ltp > 0:
        result["risk_pct"] = round(
            ((ltp - result["stop_loss"]) / ltp) * 100, 2
        )
    result["risk_pass"] = 0 < result["risk_pct"] <= 4.5

    # ── All conditions must pass ──
    result["all_pass"] = all([
        result["clr_pass"],
        result["vwap_pass"],
        result["vol_ratio_pass"],
        result["risk_pass"],
    ])

    return result


# ==========================================================
# Relative Strength Rank
# ==========================================================

def _calc_rs_rank(
    stock_returns: float,
    all_returns: list[float],
) -> float:
    """Calculate RS percentile rank vs all scanned stocks."""
    if not all_returns:
        return 50.0
    below = sum(1 for r in all_returns if r < stock_returns)
    return round((below / len(all_returns)) * 100, 1)


# ==========================================================
# Composite Score (Elite Weighted)
# ==========================================================

def _calc_composite(
    stage2_score: int,
    vcp_detected: bool,
    vcp_contractions: int,
    final_contraction_pct: float,
    volume_asymmetry: float,
    demand_days: int,
    supply_dry_days: int,
    rvol: float,
    delivery_pct: float,
    clr: float,
    risk_pct: float,
    rs_rank: float,
) -> float:
    """Weighted composite score (0-100) for elite ranking.

    Weights:
        Stage 2 trend (3 pts max)       → 20%
        VCP quality                      → 15%
        Volume asymmetry engine          → 20%
        Intraday BTST trigger quality    → 20%
        RVOL + Delivery                  → 10%
        RS Rank                          → 15%
    """
    # Stage 2: 0-3 → 0-20
    s2 = min(stage2_score / 3.0, 1.0) * 20

    # VCP: detected + contraction quality + tight final
    vcp_base = 8.0 if vcp_detected else 0.0
    vcp_depth = min(vcp_contractions / 4.0, 1.0) * 4.0
    vcp_tight = max(0, (8.0 - final_contraction_pct) / 8.0) * 3.0 if vcp_detected else 0.0
    vcp_score = min(15.0, vcp_base + vcp_depth + vcp_tight)

    # Volume asymmetry: ratio + demand/supply counts
    va_ratio = min(volume_asymmetry / 3.0, 1.0) * 10
    va_demand = min(demand_days / 5.0, 1.0) * 5
    va_supply = min(supply_dry_days / 3.0, 1.0) * 5
    va_score = min(20.0, va_ratio + va_demand + va_supply)

    # Intraday BTST trigger quality
    clr_score = min(clr / 1.0, 1.0) * 10
    risk_score = max(0, (4.5 - risk_pct) / 4.5) * 10 if risk_pct > 0 else 0.0
    btst_score = min(20.0, clr_score + risk_score)

    # RVOL + Delivery
    rv = min(rvol / 3.0, 1.0) * 5
    dp = min(delivery_pct / 70.0, 1.0) * 5
    market_score = rv + dp

    # RS Rank
    rs = min(rs_rank / 100.0, 1.0) * 15

    composite = s2 + vcp_score + va_score + btst_score + market_score + rs
    return round(min(100.0, composite), 1)


# ==========================================================
# Setup Type Classification
# ==========================================================

def _classify_setup(
    vcp_detected: bool,
    clr: float,
    demand_days_btst: int,
    rvol: float,
    stage2_score: int,
    day_change_pct: float,
) -> tuple[str, str]:
    """Classify the signal into setup type and action.

    Returns (setup_type, action).
    """
    # PEAD_BTST_SWING: VCP + strong demand + high CLR
    if vcp_detected and clr >= 0.80 and demand_days_btst >= 1:
        return "PEAD_BTST_SWING", "STRONG BUY (BTST -> SWING RUNNER)"

    # VCP_BREAKOUT: VCP without full BTST trigger
    if vcp_detected and stage2_score >= 2:
        return "VCP_BREAKOUT", "BUY (Swing Entry)"

    # VOLUME_SURGE: massive volume on green day
    if rvol >= 2.0 and day_change_pct > 2.0:
        return "VOLUME_SURGE", "BUY (Momentum)"

    return "STAGE2_PULLBACK", "WATCH (Pullback Entry)"


# ==========================================================
# Single Stock Scan — Synchronous Core
# ==========================================================

def _sync_fetch_and_evaluate(
    ticker: str,
    nifty_returns: float | None,
) -> dict[str, Any] | None:
    """Synchronous yfinance fetch + full evaluation pipeline.

    Runs inside a thread-pool executor.
    """
    try:
        import yfinance as yf  # type: ignore[import-untyped]
    except ImportError:
        log.error("[BTST] yfinance not installed — cannot run screener")
        return None

    try:
        yf_ticker = f"{ticker}.NS"
        stock = yf.Ticker(yf_ticker)

        # ── Fetch 1Y daily OHLCV ──
        hist = stock.history(period="1y", interval="1d")
        if hist is None or len(hist) < 50:
            return None

        closes = hist["Close"].tolist()
        highs = hist["High"].tolist()
        lows = hist["Low"].tolist()
        volumes = hist["Volume"].tolist()

        if not closes or closes[-1] <= 0:
            return None

        ltp = closes[-1]
        high_52w = max(highs) if highs else ltp
        low_52w = min(lows) if lows else ltp

        # ── Stock returns ──
        stock_returns_full = (
            ((closes[-1] - closes[0]) / closes[0]) * 100
            if closes[0] > 0 else 0.0
        )

        # ── 1. Stage 2 Trend Template ──
        stage2_score, stage2_criteria = _check_stage2(closes, high_52w)

        # ── 2. VCP Detection ──
        vcp_detected, vcp_contractions, final_contraction = _detect_vcp(
            highs, lows, closes
        )

        # ── 3. Volume Asymmetry Engine ──
        vol_analysis = _analyze_volume_asymmetry(closes, volumes)

        # ── RVOL ──
        sma_vol_20 = sum(volumes[-20:]) / 20 if len(volumes) >= 20 else 1
        rvol = round(volumes[-1] / sma_vol_20, 2) if sma_vol_20 > 0 else 1.0

        # ── Day change ──
        prev_close = closes[-2] if len(closes) >= 2 else ltp
        day_change = round(
            ((ltp - prev_close) / prev_close) * 100, 2
        ) if prev_close > 0 else 0.0

        # ── Intraday proxies from daily data ──
        # (Real intraday data would come from NSE at 3:05 PM)
        intraday_high = highs[-1] if highs else ltp
        intraday_low = lows[-1] if lows else ltp
        vol_today = volumes[-1] if volumes else 0
        vol_yesterday = volumes[-2] if len(volumes) >= 2 else vol_today

        # VWAP proxy: typical price × volume weighted
        # (High + Low + Close) / 3 as proxy when no tick data
        vwap_proxy = (intraday_high + intraday_low + ltp) / 3

        # SMA200 for stop-loss computation
        sma200 = _sma(closes, 200) if len(closes) >= 200 else _sma(closes, 50)

        # ── 4. BTST Trigger ──
        btst = _compute_btst_trigger(
            ltp, intraday_high, intraday_low,
            vwap_proxy, vol_today, vol_yesterday, sma200,
        )

        return {
            "ticker": ticker,
            "ltp": round(ltp, 2),
            "day_change_pct": day_change,
            # Stage 2
            "stage2_score": stage2_score,
            "stage2_criteria": stage2_criteria,
            # VCP
            "vcp_detected": vcp_detected,
            "vcp_contractions": vcp_contractions,
            "final_contraction_pct": final_contraction,
            # Volume
            "volume_asymmetry": vol_analysis["volume_asymmetry"],
            "demand_days": vol_analysis["demand_days"],
            "demand_days_btst": vol_analysis["demand_days_btst"],
            "supply_dry_days": vol_analysis["supply_dry_days"],
            "volume_disqualified": vol_analysis["disqualified"],
            "disqualify_reason": vol_analysis["disqualify_reason"],
            "rvol": rvol,
            # Intraday
            "intraday_high": round(intraday_high, 2),
            "intraday_low": round(intraday_low, 2),
            "vwap": round(vwap_proxy, 2),
            "vol_ratio_vs_yesterday": btst["vol_ratio"],
            "clr": btst["clr"],
            # Risk
            "stop_loss": btst["stop_loss"],
            "risk_pct": btst["risk_pct"],
            # BTST trigger
            "btst_trigger_pass": btst["all_pass"],
            "clr_pass": btst["clr_pass"],
            "vwap_pass": btst["vwap_pass"],
            "vol_ratio_pass": btst["vol_ratio_pass"],
            "risk_pass": btst["risk_pass"],
            # Returns
            "stock_returns_full": stock_returns_full,
            "high_52w": high_52w,
            "low_52w": low_52w,
        }

    except Exception as exc:
        log.debug("[BTST] yfinance error for %s: %s", ticker, exc)
        return None


# ==========================================================
# Async Single Stock Scanner
# ==========================================================

async def _scan_single_stock(
    ticker: str,
    nifty_returns: float | None,
) -> dict[str, Any] | None:
    """Fetch and evaluate a single ticker (async wrapper)."""
    sem = _get_semaphore()

    async with sem:
        try:
            result = await asyncio.get_running_loop().run_in_executor(
                None, _sync_fetch_and_evaluate, ticker, nifty_returns
            )
            await asyncio.sleep(0.5)  # Rate-limit kindness
            return result
        except Exception as exc:
            log.debug("[BTST] Error scanning %s: %s", ticker, exc)
            return None


# ==========================================================
# Nifty 50 Benchmark Returns
# ==========================================================

async def _fetch_nifty_returns() -> float | None:
    """Fetch Nifty 50 1Y returns for RS comparison."""
    try:
        import yfinance as yf  # type: ignore[import-untyped]

        def _sync():
            nifty = yf.Ticker("^NSEI")
            hist = nifty.history(period="1y", interval="1d")
            if hist is not None and len(hist) >= 2:
                closes = hist["Close"].tolist()
                return ((closes[-1] - closes[0]) / closes[0]) * 100
            return None

        return await asyncio.get_running_loop().run_in_executor(None, _sync)
    except Exception as exc:
        log.warning("[BTST] Could not fetch Nifty returns: %s", exc)
        return None


# ==========================================================
# Public API: Run Full Elite Scan
# ==========================================================

async def run_btst_scan(
    deduplicator: AlertDeduplicator,
) -> list[BTSTSignal]:
    """Execute the full Elite BTST/Swing scan pipeline.

    Pipeline:
        1. Fetch Nifty 50 benchmark returns
        2. Scan all tickers concurrently (semaphore-limited)
        3. HARD REJECT: volume-disqualified stocks
        4. Filter by Stage 2 minimum score
        5. Apply 3:05 PM BTST trigger conditions
        6. Risk filter: reject if risk% > 4.5%
        7. Enrich with NSE microstructure (delivery %)
        8. Score, rank, deduplicate
        9. Return top N signals

    Parameters
    ----------
    deduplicator
        The shared ``AlertDeduplicator`` instance.

    Returns
    -------
    list[BTSTSignal]
        Top ``BTST_MAX_SIGNALS`` qualifying signals, sorted by
        composite score descending.
    """
    log.info(
        "[BTST] ═══ ELITE BTST SCAN ═══ %d tickers at %s",
        len(NIFTY_200_TICKERS),
        datetime.now().strftime("%H:%M:%S"),
    )

    # Step 1: Benchmark
    nifty_returns = await _fetch_nifty_returns()
    if nifty_returns is not None:
        log.info("[BTST] Nifty 50 1Y returns: %.2f%%", nifty_returns)

    # Step 2: Concurrent scan
    tickers = sorted(NIFTY_200_TICKERS)
    tasks = [_scan_single_stock(t, nifty_returns) for t in tickers]
    results = await asyncio.gather(*tasks, return_exceptions=True)

    # Collect valid results
    raw_data: list[dict[str, Any]] = []
    for result in results:
        if isinstance(result, dict) and result is not None:
            raw_data.append(result)

    log.info(
        "[BTST] Data fetched: %d/%d tickers returned data",
        len(raw_data), len(tickers),
    )

    if not raw_data:
        log.warning("[BTST] No data returned from scan")
        return []

    # Step 3: HARD REJECT — volume disqualified
    vol_qualified = [
        d for d in raw_data if not d.get("volume_disqualified", False)
    ]
    vol_rejected = len(raw_data) - len(vol_qualified)
    if vol_rejected:
        log.info(
            "[BTST] Volume hard-reject: %d tickers disqualified "
            "(down-day vol > SMA20 in base)", vol_rejected,
        )

    # Step 4: Stage 2 filter
    stage2_qualified = [
        d for d in vol_qualified
        if d["stage2_score"] >= BTST_MIN_STAGE2_SCORE
    ]
    log.info(
        "[BTST] Stage 2 filter: %d pass (>= %d/3)",
        len(stage2_qualified), BTST_MIN_STAGE2_SCORE,
    )

    if not stage2_qualified:
        log.info("[BTST] No tickers passed Stage 2 filter")
        return []

    # Step 5 & 6: BTST trigger + risk filter
    btst_qualified: list[dict[str, Any]] = []
    for d in stage2_qualified:
        # Log why stocks fail
        if not d.get("clr_pass"):
            log.debug("[BTST] %s: CLR fail (%.2f < 0.80)", d["ticker"], d.get("clr", 0))
            continue
        if not d.get("vwap_pass"):
            log.debug("[BTST] %s: VWAP fail (LTP below VWAP)", d["ticker"])
            continue
        if not d.get("vol_ratio_pass"):
            log.debug("[BTST] %s: Vol ratio fail (%.2f < 1.50)", d["ticker"], d.get("vol_ratio_vs_yesterday", 0))
            continue
        if not d.get("risk_pass"):
            log.debug("[BTST] %s: Risk fail (%.2f%% > 4.5%%)", d["ticker"], d.get("risk_pct", 0))
            continue
        btst_qualified.append(d)

    log.info(
        "[BTST] BTST trigger: %d pass (CLR≥0.80, LTP>VWAP, Vol≥1.5x, Risk≤4.5%%)",
        len(btst_qualified),
    )

    if not btst_qualified:
        # Fall back to showing best Stage 2 stocks even without BTST trigger
        log.info("[BTST] No BTST triggers — showing top Stage 2 candidates as WATCH")
        btst_qualified = stage2_qualified[:BTST_MAX_SIGNALS]
        for d in btst_qualified:
            d["_fallback"] = True

    # RS rank computation
    all_returns = [d["stock_returns_full"] for d in raw_data]

    # Step 7 & 8: Enrich, score, deduplicate
    signals: list[BTSTSignal] = []
    for data in btst_qualified:
        ticker = data["ticker"]
        is_fallback = data.get("_fallback", False)

        # Classify setup
        setup_type, action = _classify_setup(
            data["vcp_detected"],
            data.get("clr", 0),
            data.get("demand_days_btst", 0),
            data["rvol"],
            data["stage2_score"],
            data["day_change_pct"],
        )

        if is_fallback:
            action = "WATCH (Pullback Entry)"

        # Dedup gate
        if deduplicator.is_duplicate_signal(ticker, "BTST_SWING"):
            log.debug("[BTST] Skipping %s — already signalled today", ticker)
            continue

        # NSE microstructure enrichment
        delivery_pct = 0.0
        oi_change_pct = 0.0
        try:
            micro = await get_market_microstructure(ticker)
            if micro.get("status") != "failed":
                delivery_pct = micro.get("delivery_pct", 0.0)
                if micro.get("ltp", 0) > 0:
                    data["ltp"] = micro["ltp"]
                    data["day_change_pct"] = micro.get("pChange", data["day_change_pct"])
        except Exception:
            pass

        # RS rank
        rs_rank = _calc_rs_rank(data["stock_returns_full"], all_returns)

        # Composite score
        composite = _calc_composite(
            stage2_score=data["stage2_score"],
            vcp_detected=data["vcp_detected"],
            vcp_contractions=data["vcp_contractions"],
            final_contraction_pct=data.get("final_contraction_pct", 0.0),
            volume_asymmetry=data["volume_asymmetry"],
            demand_days=data["demand_days"],
            supply_dry_days=data["supply_dry_days"],
            rvol=data["rvol"],
            delivery_pct=delivery_pct,
            clr=data.get("clr", 0.0),
            risk_pct=data.get("risk_pct", 0.0),
            rs_rank=rs_rank,
        )

        signal = BTSTSignal(
            ticker=ticker,
            ltp=data["ltp"],
            day_change_pct=data["day_change_pct"],
            stage2_score=data["stage2_score"],
            stage2_criteria=data.get("stage2_criteria", []),
            vcp_detected=data["vcp_detected"],
            vcp_contractions=data["vcp_contractions"],
            final_contraction_pct=data.get("final_contraction_pct", 0.0),
            volume_asymmetry=data["volume_asymmetry"],
            demand_days=data["demand_days"],
            supply_dry_days=data["supply_dry_days"],
            volume_disqualified=False,  # Already filtered out
            rvol=data["rvol"],
            delivery_pct=delivery_pct,
            intraday_high=data.get("intraday_high", 0.0),
            intraday_low=data.get("intraday_low", 0.0),
            closing_location_ratio=data.get("clr", 0.0),
            vwap=data.get("vwap", 0.0),
            vol_ratio_vs_yesterday=data.get("vol_ratio_vs_yesterday", 1.0),
            stop_loss=data.get("stop_loss", 0.0),
            risk_pct=data.get("risk_pct", 0.0),
            oi_change_pct=oi_change_pct,
            rs_rank=rs_rank,
            composite_score=composite,
            setup_type=setup_type,
            action=action,
        )
        signals.append(signal)

    # Step 9: Sort by composite score, take top N
    signals.sort(key=lambda s: s.composite_score, reverse=True)
    top_signals = signals[:BTST_MAX_SIGNALS]

    log.info(
        "[BTST] ═══ RESULT: %d signals (top %d of %d) ═══",
        len(top_signals), BTST_MAX_SIGNALS, len(signals),
    )
    for s in top_signals:
        log.info(
            "[BTST]   %s: score=%.1f | S2=%d/3 | VCP=%s(%d) "
            "| VA=%.1f | CLR=%.2f | Risk=%.1f%% | %s",
            s.ticker, s.composite_score, s.stage2_score,
            "✓" if s.vcp_detected else "✗", s.vcp_contractions,
            s.volume_asymmetry, s.closing_location_ratio,
            s.risk_pct, s.setup_type,
        )

    return top_signals
