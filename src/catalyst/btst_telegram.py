# ==========================================================
# Catalyst Terminal — Elite BTST Telegram Formatter
# ==========================================================
# Formats BTSTSignal objects into the institutional-grade
# Telegram message format with risk management section.
#
# Public API:
#   format_btst_signal(signal) -> str
#   format_btst_scan_report(signals) -> str
#   send_btst_alert(signals, dry_run) -> bool
# ==========================================================

from __future__ import annotations

import logging
from datetime import datetime

from src.catalyst.schemas import BTSTSignal

log = logging.getLogger("catalyst.btst_telegram")


# ==========================================================
# Helpers
# ==========================================================

def _clr_label(clr: float) -> str:
    """Human-readable CLR position."""
    pct = int(clr * 100)
    if pct >= 90:
        return f"Top {100 - pct}% of Range"
    elif pct >= 80:
        return f"Top {100 - pct}% of Range"
    elif pct >= 50:
        return f"Upper {pct}% of Range"
    else:
        return f"Lower {pct}% of Range"


def _oi_label(oi_pct: float) -> str:
    """OI change interpretation."""
    if oi_pct > 5:
        return f"+{oi_pct:.1f}% (Long Buildup)"
    elif oi_pct > 0:
        return f"+{oi_pct:.1f}% (Mild Longs)"
    elif oi_pct < -5:
        return f"{oi_pct:.1f}% (Short Covering)"
    elif oi_pct < 0:
        return f"{oi_pct:.1f}% (Unwinding)"
    else:
        return "0.0% (Flat)"


def _action_emoji(action: str) -> str:
    """Emoji for the action recommendation."""
    if "STRONG BUY" in action:
        return "⚡"
    elif "BUY" in action:
        return "🟢"
    else:
        return "👀"


def _risk_rr_label(risk_pct: float) -> str:
    """Risk/Reward label based on risk%."""
    if risk_pct <= 0:
        return "N/A"
    # Assume T1 = +2-3% (BTST gap), compute rough R:R
    target_pct = 2.5  # midpoint of 2-3%
    rr = target_pct / risk_pct if risk_pct > 0 else 0
    return f"1:{rr:.1f}"


# ==========================================================
# Single Signal Formatter (Elite Format)
# ==========================================================

def format_btst_signal(signal: BTSTSignal) -> str:
    """Format a single BTSTSignal into the elite Telegram format.

    Output matches the spec:
        🚀 ELITE BTST & SWING SETUP 🚀
        -----------------------------------
        📍 Symbol: LODHA
        🎯 Setup: PEAD_BTST_SWING
        💵 LTP: ₹1,284.00 (Top 18% of Range)
        📊 VWAP: ₹1,257.00 | Vol Ratio: 2.40x
        📈 OI Change: +8.5% (Long Buildup)

        🛡️ RISK MANAGEMENT:
        - Entry: ₹1,284.00 (At 3:10 PM)
        - Stop Loss: ₹1,238.00 (Risk: 3.58%)
        - Target 1 (BTST): +2% to +3% Morning Gap / 1:1.5 RR
        - Target 2 (Runner): Trail using 10-EMA Close

        ⚡ Action: STRONG BUY (BTST -> SWING RUNNER)
    """
    action_emoji = _action_emoji(signal.action)
    clr_text = _clr_label(signal.closing_location_ratio)
    oi_text = _oi_label(signal.oi_change_pct)
    rr_text = _risk_rr_label(signal.risk_pct)
    scan_time_str = signal.scan_time.strftime("%H:%M")

    # T1 targets: +2% to +3% from LTP
    t1_low = round(signal.ltp * 1.02, 2)
    t1_high = round(signal.ltp * 1.03, 2)

    lines = [
        "🚀 *ELITE BTST & SWING SETUP* 🚀",
        "───────────────────────────────────",
        f"📍 *Symbol:* `{signal.ticker}`",
        f"🎯 *Setup:* {signal.setup_type}",
        f"💵 *LTP:* `₹{signal.ltp:,.2f}` ({clr_text})",
        f"📊 *VWAP:* `₹{signal.vwap:,.2f}` | Vol Ratio: {signal.vol_ratio_vs_yesterday:.2f}x",
        f"📈 *OI Change:* {oi_text}",
        "",
        "🛡️ *RISK MANAGEMENT:*",
        f"  • Entry: `₹{signal.ltp:,.2f}` (At {scan_time_str} PM)",
        f"  • Stop Loss: `₹{signal.stop_loss:,.2f}` (Risk: {signal.risk_pct:.2f}%)",
        f"  • Target 1 (BTST): +2% to +3% Morning Gap / {rr_text} RR",
        f"  • Target 2 (Runner): Trail using 10-EMA Close",
        "",
        f"{action_emoji} *Action:* {signal.action}",
    ]

    return "\n".join(lines)


def format_btst_signal_detailed(signal: BTSTSignal) -> str:
    """Extended format with full technical breakdown.

    Includes Stage 2, VCP, and volume asymmetry details
    below the main signal card.
    """
    base = format_btst_signal(signal)

    # Stage 2 criteria display
    s2_checks = " ".join(
        f"✅" if c in signal.stage2_criteria else "❌"
        for c in ["TREND_ALIGNED", "200DMA_RISING", "NEAR_52W_HIGH"]
    )

    detail_lines = [
        "",
        "━━━━━ *TECHNICALS* ━━━━━",
        f"📊 Stage 2: {s2_checks} ({signal.stage2_score}/3)",
        f"📐 VCP: {'✅ ' + str(signal.vcp_contractions) + ' contractions (last: ' + f'{signal.final_contraction_pct:.1f}%' + ')' if signal.vcp_detected else '❌ Not detected'}",
        f"📦 Vol Asymmetry: {signal.volume_asymmetry:.1f}x | "
        f"Demand: {signal.demand_days}d | VDU: {signal.supply_dry_days}d",
        f"📊 RVOL: {signal.rvol:.1f}x | Delivery: {signal.delivery_pct:.1f}%",
        f"💪 RS Rank: {signal.rs_rank:.0f}th pctl | Score: *{signal.composite_score:.0f}/100*",
    ]

    return base + "\n".join(detail_lines)


# ==========================================================
# Full Scan Report
# ==========================================================

def format_btst_scan_report(signals: list[BTSTSignal]) -> str:
    """Format a list of elite BTST signals into a Telegram report."""
    if not signals:
        return (
            "🔭 *ELITE BTST SCREENER* — No qualifying setups today.\n"
            "_All stocks filtered by: Stage 2 + VCP + Vol Asymmetry + "
            "CLR≥0.80 + Risk≤4.5%_"
        )

    scan_time = signals[0].scan_time.strftime("%H:%M")

    lines = [
        f"🔭 *ELITE BTST SCREENER* — {scan_time} IST",
        f"_{len(signals)} high-conviction setups detected_",
        "",
    ]

    for i, signal in enumerate(signals, 1):
        if i > 1:
            lines.append("")
            lines.append(f"{'═' * 35}")
            lines.append("")

        lines.append(f"*#{i}*")
        lines.append(format_btst_signal_detailed(signal))

    # Footer
    timestamp = datetime.now().strftime("%H:%M:%S IST")
    lines.append("")
    lines.append(f"{'━' * 35}")
    lines.append(f"⏱️ {timestamp} | Catalyst Terminal v3")
    lines.append(
        "_Filters: Stage2≥{}/3 | VCP+VolAsym | "
        "CLR≥0.80 | Risk≤4.5%_".format(
            signals[0].stage2_score if signals else 2
        )
    )

    return "\n".join(lines)


# ==========================================================
# Dispatcher
# ==========================================================

async def send_btst_alert(
    signals: list[BTSTSignal],
    dry_run: bool = False,
) -> bool:
    """Format and dispatch BTST scan results to Telegram.

    Sends each signal as an individual message (for Telegram
    readability) rather than one massive block.

    Parameters
    ----------
    signals
        List of qualifying BTSTSignal objects (already ranked).
    dry_run
        If True, logs the message instead of sending.

    Returns
    -------
    bool
        True if all dispatches were successful.
    """
    from src.catalyst.telegram import _send_telegram

    if not signals:
        return True

    # Send as a single consolidated report
    text = format_btst_scan_report(signals)

    if dry_run:
        log.info("[BTST TG DRY-RUN] Would send:\n%s", text)
        return True

    result = await _send_telegram(text, dry_run=dry_run)
    if result:
        log.info(
            "[BTST TG] Elite scan dispatched (%d signals)", len(signals)
        )
    else:
        log.error("[BTST TG] Failed to dispatch elite scan report")
    return result
