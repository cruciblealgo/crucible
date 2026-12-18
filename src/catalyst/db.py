# ==========================================================
# Catalyst Terminal — Supabase Database Persistence
# ==========================================================
# Async module to insert generated trade memos into the
# catalyst_alerts table via the Supabase REST API (PostgREST).
#
# Uses raw httpx — no supabase-py dependency required.
#
# Public API:
#   insert_trade_memo(memo, microstructure) -> bool
# ==========================================================

from __future__ import annotations

import logging
from typing import Any

import httpx

from src.common.config import settings
from src.catalyst.schemas import AnalystTradeMemo

log = logging.getLogger("catalyst.db")

# ── Track whether we've already warned about missing config ──
_warned_no_config: bool = False


def _is_configured() -> bool:
    """Check if Supabase credentials are present."""
    global _warned_no_config
    if settings.SUPABASE_URL and settings.SUPABASE_KEY:
        return True
    if not _warned_no_config:
        log.warning(
            "[DB] SUPABASE_URL / SUPABASE_KEY not set — "
            "database persistence is disabled. "
            "Add them to .env to enable."
        )
        _warned_no_config = True
    return False


def _build_row(
    memo: AnalystTradeMemo,
    microstructure: dict[str, Any],
) -> dict[str, Any]:
    """Serialise an AnalystTradeMemo into a PostgREST-compatible row."""
    return {
        "ticker": memo.ticker,
        "catalyst_title": memo.catalyst_title,
        "impact_score": memo.impact_score,
        "sentiment": memo.sentiment,
        "trade_bias": memo.trade_bias,
        "mtf_suitable": memo.mtf_suitable,
        "trade_params": {
            "suggested_entry": memo.suggested_entry,
            "stop_loss": memo.stop_loss,
            "targets": memo.targets,
            "risk_reward_ratio": memo.risk_reward_ratio,
        },
        "thesis": memo.thesis,
        "microstructure": {
            "ltp": microstructure.get("ltp", 0.0),
            "pChange": microstructure.get("pChange", 0.0),
            "delivery_pct": microstructure.get("delivery_pct", 0.0),
            "rvol": microstructure.get("rvol", 1.0),
            "status": microstructure.get("status", "unknown"),
        },
    }


# ==========================================================
# Public API
# ==========================================================

async def insert_trade_memo(
    memo: AnalystTradeMemo,
    microstructure: dict[str, Any],
) -> bool:
    """Insert a trade memo into the catalyst_alerts table.

    Uses the Supabase REST API (PostgREST) with the service-role
    API key.  Gracefully no-ops if Supabase is not configured.

    Parameters
    ----------
    memo
        The structured trade memo from ``analyze_headline()``.
    microstructure
        Market microstructure dict from ``get_market_microstructure()``.

    Returns
    -------
    bool
        True if the row was inserted (HTTP 201), False otherwise.
    """
    if not _is_configured():
        return False

    url = f"{settings.SUPABASE_URL.rstrip('/')}/rest/v1/catalyst_alerts"
    headers = {
        "apikey": settings.SUPABASE_KEY,
        "Authorization": f"Bearer {settings.SUPABASE_KEY}",
        "Content-Type": "application/json",
        "Prefer": "return=minimal",
    }
    row = _build_row(memo, microstructure)

    try:
        async with httpx.AsyncClient() as client:
            resp = await client.post(
                url, json=row, headers=headers, timeout=10.0,
            )

        if resp.status_code == 201:
            log.info(
                "[DB] Persisted memo: %s | impact=%d | %s",
                memo.ticker, memo.impact_score, memo.trade_bias,
            )
            return True

        log.warning(
            "[DB] Insert returned HTTP %s for %s: %s",
            resp.status_code, memo.ticker, resp.text[:300],
        )
        return False

    except httpx.TimeoutException:
        log.warning("[DB] Timeout inserting memo for %s", memo.ticker)
        return False
    except Exception as exc:
        log.error("[DB] Insert error for %s: %s", memo.ticker, exc)
        return False
