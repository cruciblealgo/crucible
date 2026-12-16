# ==========================================================
# Catalyst Terminal — Unified Pydantic Event Models
# ==========================================================
# All data structures flowing through the ingestion → processing
# → alerting pipeline are defined here as Pydantic v2 models.
# ==========================================================

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


# ==========================================================
# Ingestion-layer models (raw input)
# ==========================================================

class RawHeadline(BaseModel):
    """A single news headline scraped from RSS or HTML."""

    title: str
    url: str = ""
    source: str  # e.g. "ET Markets", "Moneycontrol Markets"
    published: datetime | None = None
    content_snippet: str = ""


class BSEFiling(BaseModel):
    """A single corporate announcement from BSE India."""

    company_name: str
    scrip_code: str = ""
    subject: str
    filing_date: datetime | None = None
    pdf_url: str = ""


# ==========================================================
# Processing-layer models (Gemini NLP output)
# ==========================================================

class CatalystEvent(BaseModel):
    """Structured output schema for Gemini 2.0 Flash parsing.

    This model is passed directly to `response_schema` in the
    Gemini SDK so the LLM returns type-safe JSON.
    """

    tickers: list[str] = Field(
        default_factory=list,
        description="NSE ticker symbols mentioned (e.g. RELIANCE, TCS).",
    )
    event_type: Literal[
        "earnings",
        "acquisition",
        "order_win",
        "regulatory_action",
        "rate_decision",
        "guidance",
        "block_deal",
        "insider_trade",
        "management_change",
        "credit_rating",
        "dividend",
        "buyback",
        "ipo",
        "other",
    ] = Field(
        default="other",
        description="Category of the market catalyst.",
    )
    sentiment: Literal["bullish", "bearish", "neutral"] = Field(
        default="neutral",
        description="Directional sentiment of the event.",
    )
    impact_score: int = Field(
        default=3,
        ge=1,
        le=10,
        description="Market impact score from 1 (negligible) to 10 (extreme).",
    )
    urgency: Literal["breaking", "important", "routine"] = Field(
        default="routine",
        description="Time-sensitivity of the event.",
    )
    summary: str = Field(
        default="",
        description="One-sentence plain-English summary of the catalyst.",
    )


# ==========================================================
# Enriched event (after scoring post-processing)
# ==========================================================

class EnrichedEvent(BaseModel):
    """CatalystEvent + metadata attached by scoring.py."""

    catalyst: CatalystEvent
    source: str = ""
    source_url: str = ""
    raw_title: str = ""
    original_impact: int = 0  # Before boost
    boosted: bool = False
    ingested_at: datetime = Field(default_factory=datetime.now)
    should_alert: bool = False
