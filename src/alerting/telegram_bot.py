# ==========================================================
# Catalyst Terminal — Telegram Alert Dispatcher
# ==========================================================
# Formats and sends high-impact catalyst alerts to Telegram.
# Uses httpx for lightweight POST requests (no heavy bot lib).
# Rate-limited to 20 messages/minute per Telegram's limits.
# ==========================================================

from __future__ import annotations

import asyncio
import logging
from datetime import datetime

import httpx

from src.common.config import settings, TELEGRAM_MAX_PER_MINUTE
from src.common.schemas import CatalystEvent, EnrichedEvent

log = logging.getLogger("catalyst.telegram")

# ── Rate limiter state ──
_send_timestamps: list[float] = []


# ==========================================================
# Emoji Helpers
# ==========================================================

_SENTIMENT_EMOJI = {
    "bullish": "🟢",
    "bearish": "🔴",
    "neutral": "⚪",
}

_URGENCY_LABEL = {
    "breaking": "🚨 BREAKING",
    "important": "📢 IMPORTANT",
    "routine": "📋 UPDATE",
}

_EVENT_LABEL = {
    "earnings": "Earnings",
    "acquisition": "Acquisition / M&A",
    "order_win": "Order Win",
    "regulatory_action": "Regulatory Action",
    "rate_decision": "Rate Decision",
    "guidance": "Guidance Update",
    "block_deal": "Block Deal",
    "insider_trade": "Insider Trade",
    "management_change": "Management Change",
    "credit_rating": "Credit Rating",
    "dividend": "Dividend",
    "buyback": "Buyback",
    "ipo": "IPO / Listing",
    "other": "Market Update",
}


def _impact_flames(score: int) -> str:
    """Generate fire emojis: 1 flame per 2 points, capped at 5."""
    flames = min(5, max(1, (score + 1) // 2))
    return "🔥" * flames


def format_alert(event: EnrichedEvent) -> str:
    """Format an EnrichedEvent into a Telegram message string."""
    c = event.catalyst

    urgency = _URGENCY_LABEL.get(c.urgency, "📋 UPDATE")
    event_label = _EVENT_LABEL.get(c.event_type, "Market Update")
    sentiment = _SENTIMENT_EMOJI.get(c.sentiment, "⚪")

    # Header
    lines = [
        f"{urgency} — {event_label}",
        "",
    ]

    # Sentiment + Summary
    summary = c.summary or event.raw_title
    lines.append(f"{sentiment} {summary}")
    lines.append("")

    # Tickers
    if c.tickers:
        ticker_str = ", ".join(f"`{t}`" for t in c.tickers)
        lines.append(f"📊 Tickers: {ticker_str}")
    else:
        lines.append("📊 Tickers: _General Market_")

    # Impact
    flames = _impact_flames(c.impact_score)
    boost_note = " ⬆️" if event.boosted else ""
    lines.append(f"🎯 Impact: {flames} ({c.impact_score}/10){boost_note}")

    # Sentiment label
    lines.append(f"📈 Sentiment: {c.sentiment.capitalize()}")

    # Summary (only if different from title)
    if c.summary and c.summary != event.raw_title:
        lines.append(f"📝 {c.summary}")

    # Source
    if event.source_url:
        lines.append(f"")
        lines.append(f"🔗 Source: {event.source}")
    elif event.source:
        lines.append(f"")
        lines.append(f"🔗 {event.source}")

    return "\n".join(lines)


# ==========================================================
# Rate-Limited Sender
# ==========================================================

async def _enforce_rate_limit():
    """Block until we're under TELEGRAM_MAX_PER_MINUTE sends."""
    now = datetime.now().timestamp()
    cutoff = now - 60.0

    # Prune old timestamps
    while _send_timestamps and _send_timestamps[0] < cutoff:
        _send_timestamps.pop(0)

    if len(_send_timestamps) >= TELEGRAM_MAX_PER_MINUTE:
        wait = _send_timestamps[0] + 60.0 - now + 0.1
        log.warning(f"[TG] Rate limit: waiting {wait:.1f}s")
        await asyncio.sleep(max(0, wait))


async def _send_telegram(text: str, dry_run: bool = False) -> bool:
    """POST a message to the Telegram Bot API."""
    if dry_run:
        log.info(f"[TG DRY-RUN] Would send:\n{text}")
        return True

    await _enforce_rate_limit()

    url = f"https://api.telegram.org/bot{settings.TELEGRAM_BOT_TOKEN}/sendMessage"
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
            log.info("[TG] Alert dispatched successfully")
            return True
    except httpx.HTTPStatusError as e:
        # If Markdown fails (unmatched backticks etc), retry without parse_mode
        if e.response.status_code == 400:
            log.warning("[TG] Markdown failed, retrying as plain text")
            payload["parse_mode"] = ""
            try:
                async with httpx.AsyncClient() as client:
                    resp = await client.post(url, json=payload, timeout=10.0)
                    resp.raise_for_status()
                    _send_timestamps.append(datetime.now().timestamp())
                    return True
            except Exception as e2:
                log.error(f"[TG] Plain text fallback failed: {e2}")
                return False
        log.error(f"[TG] HTTP {e.response.status_code}: {e.response.text[:200]}")
        return False
    except Exception as e:
        log.error(f"[TG] Send error: {e}")
        return False


# ==========================================================
# Public API
# ==========================================================

async def dispatch_alert(event: EnrichedEvent, dry_run: bool = False) -> bool:
    """Format and dispatch a single enriched event to Telegram.

    Only sends if the event's `should_alert` flag is True.
    """
    if not event.should_alert:
        return False

    text = format_alert(event)
    return await _send_telegram(text, dry_run=dry_run)


async def dispatch_batch(
    events: list[EnrichedEvent],
    dry_run: bool = False,
) -> int:
    """Dispatch all alertable events. Returns count of messages sent."""
    sent = 0
    for event in events:
        if event.should_alert:
            ok = await dispatch_alert(event, dry_run=dry_run)
            if ok:
                sent += 1
    if sent:
        log.info(f"[TG] Dispatched {sent} alerts")
    return sent
