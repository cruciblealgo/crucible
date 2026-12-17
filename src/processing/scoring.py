# ==========================================================
# Catalyst Terminal — Impact & Urgency Scoring Engine
# ==========================================================
# Post-processes CatalystEvent objects from the NLP engine:
#   1. Nifty 50 tickers → +1 impact score boost
#   2. Nifty 200 tickers → +1 impact score boost
#      (boosts do NOT stack: a Nifty 50 ticker gets +1, not +2)
#   3. Events during market hours → urgency bump
#   4. Determines alert eligibility (impact >= 6 OR breaking)
# ==========================================================

from __future__ import annotations

import logging
from datetime import datetime, time as dtime
from typing import Union

from src.common.config import (
    MIN_IMPACT_SCORE,
    NIFTY_50_TICKERS,
    NIFTY_200_TICKERS,
)
from src.common.schemas import (
    BSEFiling,
    CatalystEvent,
    EnrichedEvent,
    RawHeadline,
)

log = logging.getLogger("catalyst.scoring")


def enrich_event(
    item: Union[RawHeadline, BSEFiling],
    catalyst: CatalystEvent,
) -> EnrichedEvent:
    """Apply scoring rules and produce an EnrichedEvent.

    Scoring Rules:
      1. If ANY ticker in the event is in the Nifty 50 / Nifty 200 set,
         boost impact_score by +1 (capped at 10).
      2. If the event is ingested during market hours (09:15 – 15:30 IST)
         and urgency is "routine", upgrade urgency to "important".
      3. Alert eligibility: impact_score >= MIN_IMPACT_SCORE (6) OR
         urgency == "breaking".
    """
    original_impact = catalyst.impact_score
    boosted = False

    # ── Rule 1: Index membership boost ──
    for ticker in catalyst.tickers:
        ticker_upper = ticker.strip().upper()
        if ticker_upper in NIFTY_50_TICKERS or ticker_upper in NIFTY_200_TICKERS:
            catalyst.impact_score = min(10, catalyst.impact_score + 1)
            boosted = True
            break  # Only apply once

    # ── Rule 2: Market-hours urgency bump ──
    now_t = datetime.now().time()
    is_market_hours = dtime(9, 15) <= now_t <= dtime(15, 30)
    if is_market_hours and catalyst.urgency == "routine":
        # Don't bump to "breaking", just to "important" during live session
        if catalyst.impact_score >= 5:
            catalyst.urgency = "important"

    # ── Rule 3: Alert eligibility ──
    should_alert = (
        catalyst.impact_score >= MIN_IMPACT_SCORE
        or catalyst.urgency == "breaking"
    )

    # ── Build source metadata ──
    if isinstance(item, RawHeadline):
        source = item.source
        source_url = item.url
        raw_title = item.title
    elif isinstance(item, BSEFiling):
        source = "BSE Corporate Filing"
        source_url = item.pdf_url
        raw_title = f"{item.company_name}: {item.subject}"
    else:
        source = "Unknown"
        source_url = ""
        raw_title = ""

    enriched = EnrichedEvent(
        catalyst=catalyst,
        source=source,
        source_url=source_url,
        raw_title=raw_title,
        original_impact=original_impact,
        boosted=boosted,
        should_alert=should_alert,
    )

    if should_alert:
        log.info(
            f"[SCORE] ALERT: {catalyst.tickers} | "
            f"impact={catalyst.impact_score} "
            f"({'↑' if boosted else '='}{original_impact}) | "
            f"urgency={catalyst.urgency} | {catalyst.event_type}"
        )
    else:
        log.debug(
            f"[SCORE] skip: {catalyst.tickers} | "
            f"impact={catalyst.impact_score} | {catalyst.urgency}"
        )

    return enriched


def enrich_batch(
    items: list[tuple[Union[RawHeadline, BSEFiling], CatalystEvent]],
) -> list[EnrichedEvent]:
    """Score and enrich a batch of parsed events.

    Returns ALL enriched events (caller decides which to alert on
    using the `should_alert` flag).
    """
    enriched: list[EnrichedEvent] = []
    for item, catalyst in items:
        enriched.append(enrich_event(item, catalyst))

    alertable = [e for e in enriched if e.should_alert]
    if alertable:
        log.info(
            f"[SCORE] Batch: {len(enriched)} processed, "
            f"{len(alertable)} alertable"
        )
    return enriched
