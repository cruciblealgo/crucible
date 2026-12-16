# ==========================================================
# Catalyst Terminal — Dual-Format Trade Memo Dispatcher
# ==========================================================
# Formats AnalystTradeMemo objects into TWO distinct Telegram
# message formats based on impact score:
#
#   Impact >= 7 → TRADE SETUP (full institutional card)
#   Impact <  7 → TRADE MEMO  (compact 3-line format)
#
# Public API:
#   format_trade_memo(memo, microstructure) -> str
#   send_trade_memo(memo, microstructure, dry_run) -> bool
# ==========================================================

from __future__ import annotations

import asyncio
import logging
from datetime import datetime
from typing import Any

import httpx

from src.common.config import settings, TELEGRAM_MAX_PER_MINUTE, TRADE_SETUP_MIN_IMPACT
from src.catalyst.schemas import AnalystTradeMemo

log = logging.getLogger("catalyst.telegram")
logger = log

# ── Rate limiter state ──
_send_timestamps: list[float] = []


# ==========================================================
# Emoji / Label Helpers
# ==========================================================

_SENTIMENT_EMOJI = {
    "BULLISH": "🟢",
    "BEARISH": "🔴",
    "NEUTRAL": "⚪",
}

_BIAS_EMOJI = {
    "Bullish Swing": "📈",
    "Intraday Momentum": "⚡",
    "Avoid / Priced In": "⏸️",
}


def _impact_bar(score: int) -> str:
    """Visual impact bar: filled vs empty blocks, plus fire emojis."""
    filled = min(10, max(0, score))
    bar = "█" * filled + "░" * (10 - filled)
    flames = "🔥" * min(5, max(1, (score + 1) // 2))
    return f"`[{bar}]` {score}/10 {flames}"


def _mtf_badge(suitable: bool) -> str:
    """MTF suitability badge."""
    return "✅ MTF Eligible" if suitable else "❌ Not MTF"


def _rvol_label(rvol: float) -> str:
    """Human-readable RVOL label with emoji."""
    if rvol >= 2.0:
        return f"🔺 {rvol:.2f}x (Very High)"
    elif rvol >= 1.5:
        return f"🔼 {rvol:.2f}x (High)"
    elif rvol >= 1.0:
        return f"➡️ {rvol:.2f}x (Normal)"
    else:
        return f"🔻 {rvol:.2f}x (Below Avg)"


def _delivery_label(pct: float) -> str:
    """Human-readable delivery percentage label."""
    if pct >= 60:
        return f"🟢 {pct:.1f}% (Strong)"
    elif pct >= 40:
        return f"🟡 {pct:.1f}% (Moderate)"
    elif pct > 0:
        return f"🔴 {pct:.1f}% (Weak)"
    else:
        return "⚫ N/A"


# ==========================================================
# FORMAT 1: TRADE SETUP (Impact >= 7)
# ==========================================================
# Full institutional card with entry/SL/targets/R:R/MTF.
# ==========================================================

def _format_trade_setup(
    memo: AnalystTradeMemo,
    microstructure: dict[str, Any],
) -> str:
    """Format a high-conviction actionable Trade Setup."""
    sent_emoji = _SENTIMENT_EMOJI.get(memo.sentiment, "⚪")
    bias_emoji = _BIAS_EMOJI.get(memo.trade_bias, "📋")
    ltp = microstructure.get("ltp", 0.0)
    p_change = microstructure.get("pChange", 0.0)
    delivery_pct = microstructure.get("delivery_pct", 0.0)
    rvol = microstructure.get("rvol", 1.0)
    change_arrow = "▲" if p_change >= 0 else "▼"

    lines: list[str] = []

    # ── Header ──
    lines.append(f"🚀 *TRADE SETUP* — `{memo.ticker}` {sent_emoji}")
    lines.append(f"_{memo.catalyst_title}_")
    lines.append("")

    # ── Impact ──
    lines.append(f"🎯 *Impact:* {_impact_bar(memo.impact_score)}")
    lines.append(f"📊 *Sentiment:* {memo.sentiment} {sent_emoji}")
    lines.append("")

    # ── Trade Setup ──
    lines.append("━━━━━ *TRADE SETUP* ━━━━━")
    lines.append(f"{bias_emoji} *Bias:* {memo.trade_bias}")
    lines.append(f"🎯 *Entry:* `{memo.suggested_entry}`")
    lines.append(f"🛑 *Stop-Loss:* `{memo.stop_loss}`")
    lines.append("")

    # ── Targets ──
    lines.append("🎯 *Targets:*")
    for target in memo.targets:
        lines.append(f"  ➤ `{target}`")
    lines.append("")

    # ── Risk Metrics ──
    lines.append("━━━━━ *RISK METRICS* ━━━━━")
    lines.append(f"⚖️ *R:R Ratio:* `{memo.risk_reward_ratio}`")
    lines.append(f"🏦 *MTF:* {_mtf_badge(memo.mtf_suitable)}")
    lines.append("")

    # ── Market Context ──
    lines.append("━━━━━ *MARKET DATA* ━━━━━")
    lines.append(f"💰 *LTP:* `₹{ltp:,.2f}` ({change_arrow} {p_change:+.2f}%)")
    lines.append(f"📦 *Delivery:* {_delivery_label(delivery_pct)}")
    lines.append(f"📊 *RVOL:* {_rvol_label(rvol)}")
    lines.append("")

    # ── Thesis ──
    lines.append("━━━━━ *THESIS* ━━━━━")
    lines.append(f"_{memo.thesis}_")
    lines.append("")

    # ── Footer ──
    timestamp = datetime.now().strftime("%H:%M:%S IST")
    lines.append(f"⏱️ {timestamp} | Catalyst Terminal v3")

    return "\n".join(lines)


# ==========================================================
# FORMAT 2: TRADE MEMO (Impact < 7)
# ==========================================================
# Compact info-only format: Scrip, Summary, Reason.
# No entry/SL/targets — avoids misleading non-actionable data.
# ==========================================================

def _format_trade_memo_compact(
    memo: AnalystTradeMemo,
    microstructure: dict[str, Any],
) -> str:
    """Format a compact info-only Trade Memo for low-impact events."""
    sent_emoji = _SENTIMENT_EMOJI.get(memo.sentiment, "⚪")
    ltp = microstructure.get("ltp", 0.0)
    p_change = microstructure.get("pChange", 0.0)
    change_arrow = "▲" if p_change >= 0 else "▼"

    lines = [
        f"📋 *MARKET UPDATE* — `{memo.ticker}` {sent_emoji}",
        f"_{memo.catalyst_title}_",
        "",
        f"💰 LTP: `₹{ltp:,.2f}` ({change_arrow} {p_change:+.2f}%) | "
        f"Impact: {memo.impact_score}/10",
        f"📊 Bias: {memo.trade_bias}",
        "",
        f"_{memo.thesis}_",
        "",
        f"⏱️ {datetime.now().strftime('%H:%M:%S IST')} | Catalyst Terminal v3",
    ]

    return "\n".join(lines)


# ==========================================================
# Auto-Routing Formatter
# ==========================================================

def format_trade_memo(
    memo: AnalystTradeMemo,
    microstructure: dict[str, Any],
) -> str:
    """Auto-route to the correct format based on impact score.

    Impact >= TRADE_SETUP_MIN_IMPACT → Full Trade Setup card
    Impact <  TRADE_SETUP_MIN_IMPACT → Compact Trade Memo
    """
    if memo.impact_score >= TRADE_SETUP_MIN_IMPACT:
        return _format_trade_setup(memo, microstructure)
    else:
        return _format_trade_memo_compact(memo, microstructure)


# ==========================================================
# Rate-Limited Sender
# ==========================================================

async def _enforce_rate_limit():
    """Block until we're under TELEGRAM_MAX_PER_MINUTE sends."""
    now = datetime.now().timestamp()
    cutoff = now - 60.0

    while _send_timestamps and _send_timestamps[0] < cutoff:
        _send_timestamps.pop(0)

    if len(_send_timestamps) >= TELEGRAM_MAX_PER_MINUTE:
        wait = _send_timestamps[0] + 60.0 - now + 0.1
        log.warning("[TG] Rate limit: waiting %.1fs", wait)
        await asyncio.sleep(max(0, wait))


async def _send_telegram(text: str, dry_run: bool = False) -> bool:
    """POST a message to the Telegram Bot API."""
    if dry_run:
        log.info("[TG DRY-RUN] Would send:\n%s", text)
        return True

    await _enforce_rate_limit()

    url = (
        f"https://api.telegram.org/bot{settings.TELEGRAM_BOT_TOKEN}"
        f"/sendMessage"
    )
    payload = {
        "chat_id": settings.TELEGRAM_CHAT_ID,
        "text": text,
        "parse_mode": "Markdown",
        "disable_web_page_preview": True,
    }

    try:
        async with httpx.AsyncClient() as client:
            resp = await client.post(url, json=payload, timeout=10.0)
            resp.raise_for_status()
            _send_timestamps.append(datetime.now().timestamp())
            log.info("[TG] Dispatched successfully")
            return True
    except httpx.HTTPStatusError as e:
        if e.response.status_code == 400:
            log.warning("[TG] Markdown failed, retrying as plain text")
            payload["parse_mode"] = ""
            try:
                async with httpx.AsyncClient() as client:
                    resp = await client.post(
                        url, json=payload, timeout=10.0
                    )
                    resp.raise_for_status()
                    _send_timestamps.append(datetime.now().timestamp())
                    return True
            except Exception as e2:
                log.error("[TG] Plain text fallback failed: %s", e2)
                return False
        log.error(
            "[TG] HTTP %s: %s",
            e.response.status_code, e.response.text[:200],
        )
        return False
    except Exception as e:
        log.error("[TG] Send error: %s", e)
        return False


# ==========================================================
# Public API
# ==========================================================

async def send_trade_memo(
    memo: AnalystTradeMemo,
    microstructure: dict[str, Any],
    dry_run: bool = False,
) -> bool:
    """Format and dispatch a trade memo to Telegram.

    Automatically routes to Trade Setup (≥7) or compact Memo (<7)
    based on the memo's impact_score.
    """
    try:
        text = format_trade_memo(memo, microstructure)
        ok = await _send_telegram(text, dry_run=dry_run)
        if not ok:
            raise Exception("Telegram dispatch returned False")
        return True
    except Exception as e:
        logger.error(f"TELEGRAM/GEMINI DISPATCH FAILED: {str(e)}")
        return False


async def send_startup_ping(dry_run: bool = False) -> bool:
    """Validate Telegram credentials and send a startup ping.

    Calls the ``getMe`` API to verify the bot token, then sends
    a short "online" message to the configured chat.  Returns
    ``True`` if both succeed.

    This should be called once during ``main()`` startup so that
    credential problems surface immediately rather than on the
    first real alert dispatch.
    """
    if dry_run:
        log.info("[TG] Startup ping skipped (dry-run mode)")
        return True

    bot_token = settings.TELEGRAM_BOT_TOKEN
    if not bot_token:
        log.error("[TG] TELEGRAM_BOT_TOKEN is empty — cannot validate")
        return False

    # Step 1: Validate token via getMe
    me_url = f"https://api.telegram.org/bot{bot_token}/getMe"
    try:
        async with httpx.AsyncClient() as client:
            resp = await client.get(me_url, timeout=10.0)
            resp.raise_for_status()
            data = resp.json()

        if not data.get("ok"):
            log.error("[TG] getMe failed: %s", data)
            return False

        bot_name = data.get("result", {}).get("username", "unknown")
        log.info("[TG] ✓ Bot verified: @%s", bot_name)

    except Exception as exc:
        log.error("[TG] Bot token validation failed: %s", exc)
        return False

    # Step 2: Send startup ping message
    timestamp = datetime.now().strftime("%H:%M:%S IST")
    ping_text = (
        f"🟢 *Catalyst Terminal Online*\n"
        f"Bot: @{bot_name} | {timestamp}\n"
        f"BSE (5s) • RSS (30s) • BTST • Pre-Market"
    )
    return await _send_telegram(ping_text, dry_run=False)
