# ==========================================================
# Catalyst Terminal — BSE Corporate Announcements Poller
# ==========================================================
# Polls the BSE India corporate announcements endpoint for
# new company disclosures. Scrapes ALL announcements (not
# filtered by index) so that mid/small-cap catalysts are
# captured. Scoring.py handles noise filtering downstream.
#
# Strategy:
#   1. Try BSE's semi-public AJAX JSON API first (faster).
#   2. Fall back to HTML scraping if the API is blocked.
# ==========================================================

from __future__ import annotations

import asyncio
import logging
from datetime import datetime

import httpx
from bs4 import BeautifulSoup

from src.common.config import (
    BSE_API_URL,
    BSE_ANNOUNCEMENTS_URL,
    DEDUP_DB_PATH,
    HTTP_HEADERS,
    HTTP_TIMEOUT,
)
from src.common.schemas import BSEFiling
from src.catalyst.dedup import AlertDeduplicator
from src.catalyst.filters import is_routine_noise

log = logging.getLogger("catalyst.bse")


# ── Persistent SQLite deduplicator (shared via injection) ──
_dedup: AlertDeduplicator | None = None


def set_shared_deduplicator(dedup: AlertDeduplicator) -> None:
    """Inject the centralised AlertDeduplicator from main.py.

    Must be called before the first ``poll_bse_filings()`` invocation
    so that all modules share a single SQLite connection + lock.
    """
    global _dedup
    _dedup = dedup


def _get_dedup() -> AlertDeduplicator:
    """Return the shared AlertDeduplicator (falls back to lazy-init)."""
    global _dedup
    if _dedup is None:
        log.warning("[BSE] No shared deduplicator injected — creating local instance")
        _dedup = AlertDeduplicator(db_path=DEDUP_DB_PATH)
    return _dedup


# BSE-specific HTTP headers to mimic a browser session
_BSE_HEADERS = {
    **HTTP_HEADERS,
    "Referer": "https://www.bseindia.com/corporates/ann.html",
    "Accept": "application/json, text/plain, */*",
    "Origin": "https://www.bseindia.com",
}


# ==========================================================
# Method 1: BSE AJAX JSON API
# ==========================================================

async def _fetch_via_api(client: httpx.AsyncClient) -> list[BSEFiling]:
    """Fetch announcements via BSE's semi-public AJAX endpoint."""
    filings: list[BSEFiling] = []
    try:
        # The BSE API accepts query params for date range and category
        today_str = datetime.now().strftime("%Y%m%d")
        params = {
            "strCat": "-1",      # All categories
            "strPrevDate": today_str,
            "strScrip": "",
            "strSearch": "P",    # Latest announcements
            "strToDate": today_str,
            "strType": "C",      # Corporate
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
            company = str(row.get("SLONGNAME", row.get("COMPANY_NAME", ""))).strip()
            scrip = str(row.get("SCRIP_CD", row.get("SCRIPCODE", ""))).strip()
            subject = str(row.get("HEADLINE", row.get("NEWSSUB", ""))).strip()
            date_raw = str(row.get("NEWS_DT", row.get("DT_TM", ""))).strip()
            pdf = str(row.get("ATTACHMENT", row.get("ATTACHMENTNAME", ""))).strip()

            if not company or not subject:
                continue

            # Drop zero-impact routine disclosures before deduplicating or storing
            if is_routine_noise(subject):
                log.debug("[BSE API] Dropped routine noise filing: %s - %s", company, subject[:50])
                continue

            date_str = date_raw[:10] if date_raw else ""
            if _get_dedup().is_duplicate_filing(company, subject):
                continue

            filing_date = None
            for fmt in ("%Y-%m-%dT%H:%M:%S", "%d-%m-%Y %H:%M:%S", "%d/%m/%Y"):
                try:
                    filing_date = datetime.strptime(date_raw[:19], fmt)
                    break
                except (ValueError, IndexError):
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

    except httpx.HTTPStatusError as e:
        log.warning(f"[BSE API] HTTP {e.response.status_code}")
        raise  # Let caller fall back to HTML
    except Exception as e:
        log.warning(f"[BSE API] error: {e}")
        raise

    return filings


# ==========================================================
# Method 2: HTML Scraping Fallback
# ==========================================================

async def _fetch_via_html(client: httpx.AsyncClient) -> list[BSEFiling]:
    """Scrape BSE announcements HTML page as a fallback."""
    filings: list[BSEFiling] = []
    try:
        resp = await client.get(
            BSE_ANNOUNCEMENTS_URL,
            headers=_BSE_HEADERS,
            timeout=HTTP_TIMEOUT,
            follow_redirects=True,
        )
        resp.raise_for_status()
        soup = BeautifulSoup(resp.text, "html.parser")

        # BSE uses a table with class "mGrid" for announcements
        table = soup.find("table", {"id": "ctl00_ContentPlaceHolder1_gvData"})
        if not table:
            table = soup.find("table", class_="mGrid")
        if not table:
            log.warning("[BSE HTML] Could not find announcements table")
            return filings

        rows = table.find_all("tr")[1:]  # Skip header row
        for row in rows:
            cells = row.find_all("td")
            if len(cells) < 4:
                continue

            scrip = cells[0].get_text(strip=True)
            company = cells[1].get_text(strip=True)
            subject = cells[2].get_text(strip=True)
            date_str = cells[3].get_text(strip=True) if len(cells) > 3 else ""

            if not company or not subject:
                continue

            # Drop zero-impact routine disclosures before deduplicating or storing
            if is_routine_noise(subject):
                log.debug("[BSE HTML] Dropped routine noise filing: %s - %s", company, subject[:50])
                continue

            if _get_dedup().is_duplicate_filing(company, subject):
                continue

            filing_date = None
            for fmt in ("%d-%m-%Y %H:%M:%S", "%d/%m/%Y", "%d-%m-%Y"):
                try:
                    filing_date = datetime.strptime(date_str, fmt)
                    break
                except ValueError:
                    continue

            pdf_url = ""
            pdf_link = cells[2].find("a") if len(cells) > 2 else None
            if pdf_link and pdf_link.get("href"):
                pdf_url = pdf_link["href"]
                if not pdf_url.startswith("http"):
                    pdf_url = f"https://www.bseindia.com{pdf_url}"

            filings.append(
                BSEFiling(
                    company_name=company,
                    scrip_code=scrip,
                    subject=subject,
                    filing_date=filing_date,
                    pdf_url=pdf_url,
                )
            )

    except Exception as e:
        log.warning(f"[BSE HTML] scrape error: {e}")

    return filings


# ==========================================================
# Public API
# ==========================================================

async def poll_bse_filings() -> list[BSEFiling]:
    """Poll BSE for new corporate announcements.

    Tries the AJAX JSON API first; falls back to HTML scraping.
    Returns only new (deduplicated) filings.
    """
    async with httpx.AsyncClient(headers=HTTP_HEADERS) as client:
        try:
            filings = await _fetch_via_api(client)
            if filings:
                log.info(f"[BSE] Fetched {len(filings)} new filings (API)")
                return filings
        except Exception:
            log.info("[BSE] API failed, falling back to HTML scrape")

        filings = await _fetch_via_html(client)
        if filings:
            log.info(f"[BSE] Fetched {len(filings)} new filings (HTML)")
        return filings
