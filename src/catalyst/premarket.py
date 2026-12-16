# ==========================================================
# Catalyst Terminal — Pre-Market Catalyst Watchlist
# ==========================================================
# Automated module that runs between 08:30–09:00 AM IST.
#
# Workflow:
#   1. Pull BSE disclosures filed after 15:30 of the previous
#      trading day (or Friday for Monday scans).
#   2. Filter for high-impact corporate events: Earnings,
#      Board Meetings, Major Order Wins, USFDA, Capacity.
#   3. Format and send a "Pre-Market Catalyst Watchlist" to
#      Telegram before the 09:15 AM opening bell.
#
# Public API:
#   run_premarket_scan() -> list[BSEFiling]
#   send_premarket_watchlist(filings, dry_run) -> bool
# ==========================================================

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timedelta
from typing import Any

import httpx

from src.common.config import (
    BSE_API_URL,
    HTTP_HEADERS,
    HTTP_TIMEOUT,
)
from src.common.schemas import BSEFiling

log = logging.getLogger("catalyst.premarket")

# ── BSE-specific headers ──
_BSE_HEADERS = {
    **HTTP_HEADERS,
    "Referer": "https://www.bseindia.com/corporates/ann.html",
    "Accept": "application/json, text/plain, */*",
    "Origin": "https://www.bseindia.com",
}

# ── High-impact keywords for filtering ──
_HIGH_IMPACT_KEYWORDS = [
    # Earnings & Results
    "financial result", "quarterly result", "annual result",
    "standalone result", "consolidated result", "profit",
    "revenue", "earnings", "EPS",
    # Board Meetings
    "board meeting", "outcome of board",
    # Orders & Contracts
    "order", "contract", "LOI", "letter of intent",
    "work order", "purchase order",
    # Regulatory / Approvals
    "USFDA", "approval", "patent", "license",
    "ANDA", "regulatory",
    # Corporate Actions
    "dividend", "buyback", "bonus", "split",
    "demerger", "amalgamation", "merger",
    "rights issue", "preferential",
    # Capacity & Expansion
    "capacity", "expansion", "commissioning",
    "plant", "capex", "greenfield", "brownfield",
    # Stake Changes
    "promoter", "stake", "shareholding",
    "acquisition", "disinvestment",
    # Rating Changes
    "credit rating", "upgrade", "downgrade",
    "CRISIL", "ICRA", "CARE", "India Ratings",
]


def _is_high_impact(subject: str) -> bool:
    """Check if a filing subject matches any high-impact keyword."""
    subject_lower = subject.lower()
    return any(kw in subject_lower for kw in _HIGH_IMPACT_KEYWORDS)


def _get_previous_trading_day() -> datetime:
    """Return the previous trading day's 15:30 cutoff.

    Handles weekends:
      Monday    → Friday 15:30
      Sunday    → Friday 15:30
      Saturday  → Friday 15:30
      Otherwise → Yesterday 15:30
    """
    now = datetime.now()
    weekday = now.weekday()  # 0=Mon, 5=Sat, 6=Sun

    if weekday == 0:  # Monday
        prev = now - timedelta(days=3)  # → Friday
    elif weekday == 6:  # Sunday
        prev = now - timedelta(days=2)  # → Friday
    elif weekday == 5:  # Saturday
        prev = now - timedelta(days=1)  # → Friday
    else:
        prev = now - timedelta(days=1)  # → Yesterday

    return prev.replace(hour=15, minute=30, second=0, microsecond=0)


# ==========================================================
# Fetch Overnight Disclosures from BSE API
# ==========================================================

async def _fetch_overnight_filings() -> list[BSEFiling]:
    """Fetch BSE disclosures filed after 15:30 of the previous trading day."""
    cutoff = _get_previous_trading_day()
    today_str = datetime.now().strftime("%Y%m%d")
    prev_str = cutoff.strftime("%Y%m%d")

    log.info(
        "[PREMARKET] Fetching disclosures from %s 15:30 to now",
        cutoff.strftime("%Y-%m-%d"),
    )

    filings: list[BSEFiling] = []

    try:
        async with httpx.AsyncClient(headers=HTTP_HEADERS) as client:
            params = {
                "strCat": "-1",
                "strPrevDate": prev_str,
                "strScrip": "",
                "strSearch": "P",
                "strToDate": today_str,
                "strType": "C",
            }

            resp = await client.get(
                BSE_API_URL,
                params=params,
                headers=_BSE_HEADERS,
                timeout=HTTP_TIMEOUT,
            )
            resp.raise_for_status()
            data = resp.json()

            if not isinstance(data, dict):
                return filings

            table = data.get("Table", [])
            if not isinstance(table, list):
                return filings

            for row in table:
                company = str(
                    row.get("SLONGNAME", row.get("COMPANY_NAME", ""))
                ).strip()
                scrip = str(
                    row.get("SCRIP_CD", row.get("SCRIPCODE", ""))
                ).strip()
                subject = str(
                    row.get("HEADLINE", row.get("NEWSSUB", ""))
                ).strip()
                date_raw = str(
                    row.get("NEWS_DT", row.get("DT_TM", ""))
                ).strip()
                pdf = str(
                    row.get("ATTACHMENT", row.get("ATTACHMENTNAME", ""))
                ).strip()

                if not company or not subject:
                    continue

                # Parse filing date
                filing_date = None
                for fmt in (
                    "%Y-%m-%dT%H:%M:%S",
                    "%d-%m-%Y %H:%M:%S",
                    "%d/%m/%Y",
                ):
                    try:
                        filing_date = datetime.strptime(date_raw[:19], fmt)
                        break
                    except (ValueError, IndexError):
                        continue

                # Only include filings after the cutoff
                if filing_date and filing_date < cutoff:
                    continue

                if pdf and not pdf.startswith("http"):
                    pdf = f"https://www.bseindia.com/xml-data/corpfiling/AttachHis/{pdf}"

                filings.append(
                    BSEFiling(
                        company_name=company,
                        scrip_code=scrip,
                        subject=subject,
                        filing_date=filing_date,
                        pdf_url=pdf,
                    )
                )

    except Exception as e:
        log.error("[PREMARKET] BSE API error: %s", e)

    return filings


# ==========================================================
# Format Pre-Market Watchlist
# ==========================================================

def format_premarket_watchlist(filings: list[BSEFiling]) -> str:
    """Format the pre-market watchlist as a Telegram message."""
    if not filings:
        return (
            "📋 *PRE-MARKET CATALYST WATCHLIST*\n"
            "───────────────────────────────\n"
            "_No significant overnight disclosures detected._\n"
            f"\n⏱️ {datetime.now().strftime('%H:%M IST')} | Market opens at 09:15"
        )

    now_str = datetime.now().strftime("%H:%M IST")
    cutoff = _get_previous_trading_day()
    since_str = cutoff.strftime("%d %b %Y, %H:%M")

    lines = [
        "📋 *PRE-MARKET CATALYST WATCHLIST*",
        f"_Disclosures since {since_str} IST_",
        "───────────────────────────────",
        "",
    ]

    for i, filing in enumerate(filings, 1):
        # Classify urgency
        is_earnings = any(
            kw in filing.subject.lower()
            for kw in ["result", "profit", "revenue", "earnings"]
        )
        is_order = any(
            kw in filing.subject.lower()
            for kw in ["order", "contract", "LOI"]
        )
        is_board = "board" in filing.subject.lower()

        if is_earnings:
            emoji = "📊"
            tag = "RESULTS"
        elif is_order:
            emoji = "📦"
            tag = "ORDER"
        elif is_board:
            emoji = "🏛️"
            tag = "BOARD"
        else:
            emoji = "📌"
            tag = "DISCLOSURE"

        time_str = (
            filing.filing_date.strftime("%H:%M")
            if filing.filing_date
            else "N/A"
        )

        lines.append(f"{emoji} *{i}. {filing.company_name}*")
        lines.append(f"   [{tag}] {filing.subject[:100]}")
        lines.append(f"   Scrip: `{filing.scrip_code}` | Filed: {time_str}")
        lines.append("")

    lines.append("───────────────────────────────")
    lines.append(
        f"📊 {len(filings)} catalysts | "
        f"⏱️ {now_str} | Market opens at 09:15"
    )

    return "\n".join(lines)


# ==========================================================
# Public API
# ==========================================================

async def run_premarket_scan() -> list[BSEFiling]:
    """Execute the full pre-market scan.

    Returns high-impact overnight BSE filings sorted by date.
    """
    all_filings = await _fetch_overnight_filings()

    # Filter for high-impact events
    high_impact = [f for f in all_filings if _is_high_impact(f.subject)]

    log.info(
        "[PREMARKET] %d total overnight filings → %d high-impact",
        len(all_filings), len(high_impact),
    )

    # Sort by filing date (most recent first)
    high_impact.sort(
        key=lambda f: f.filing_date or datetime.min,
        reverse=True,
    )

    return high_impact


async def send_premarket_watchlist(
    filings: list[BSEFiling],
    dry_run: bool = False,
) -> bool:
    """Format and dispatch the pre-market watchlist to Telegram."""
    from src.catalyst.telegram import _send_telegram

    text = format_premarket_watchlist(filings)

    if dry_run:
        log.info("[PREMARKET DRY-RUN] Would send:\n%s", text)
        return True

    result = await _send_telegram(text, dry_run=dry_run)
    if result:
        log.info("[PREMARKET] Watchlist dispatched (%d filings)", len(filings))
    else:
        log.error("[PREMARKET] Failed to dispatch watchlist")
    return result
