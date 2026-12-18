# ==========================================================
# Catalyst Terminal — Central Noise Pre-Filtering Engine
# ==========================================================
# Pre-filters zero-impact, routine regulatory announcements and
# compliance disclosures before hitting Gemini NLP or sending alerts.
# ==========================================================

from __future__ import annotations

import logging
import re

log = logging.getLogger("catalyst.filters")

# ── Production Noise-Keyword List ──
ROUTINE_NOISE_KEYWORDS: list[str] = [
    # Share Certificates & Transfers
    "loss of share certificate",
    "duplicate share certificate",
    "issue of duplicate",
    "reg 39(3)",
    "reg 7(3)",
    "reg 40(9)",
    "reg 74(5)",
    "demat",
    "dematerialisation",

    # Trading Windows & Insider Trading
    "trading window",
    "closure of trading window",
    "trading window closure",
    "closure of window",

    # Compliance & Filings
    "compliance certificate",
    "secretarial audit",
    "secretarial compliance",
    "newspaper publication",
    "newspaper advertisement",
    "newspaper notice",
    "reconciliation of share capital",
    "statement of investor complaints",
    "investor grievance",
    "change in rta",
    "registrar and share transfer agent",

    # Corporate Governance Routine Procedures
    "voting results",
    "scrutinizer report",
    "proceeding of agm",
    "proceeding of egm",
    "proceedings of 2",
    "proceedings of 3",
    "summary of proceedings",

    # Routine Investor Meets & Transcripts
    "audio recording",
    "transcript of investor",
    "transcript of analyst",
    "link of audio recording",
    "schedule of analyst",
    "schedule of investor",
    "investor presentation - routine",

    # Price Volatility Clarifications (usually "no unreported news")
    "clarification on price movement",
    "clarification on movement in price",
    "spurt in volume",
    "spurt in price",
]

# Compiled regex for fast, case-insensitive substring matching
_ROUTINE_NOISE_RE = re.compile(
    r"|".join(map(re.escape, ROUTINE_NOISE_KEYWORDS)),
    re.IGNORECASE,
)


def is_routine_noise(headline: str) -> bool:
    """Normalize headline text and check for routine regulatory noise keywords.

    Parameters
    ----------
    headline : str
        Headline, filing subject, or announcement title to evaluate.

    Returns
    -------
    bool
        True if the text contains a routine noise keyword and should be dropped.
    """
    if not headline:
        return False

    normalized = headline.lower().strip()
    if _ROUTINE_NOISE_RE.search(normalized):
        log.info(f"[PRE-FILTER] Dropped routine disclosure: {headline[:70]}...")
        return True
    return False
