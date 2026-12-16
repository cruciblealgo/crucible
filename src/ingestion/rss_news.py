# ==========================================================
# Catalyst Terminal — RSS & HTML News Aggregator
# ==========================================================
# Polls financial RSS feeds and scrapes Moneycontrol's HTML
# markets page for headlines. Deduplicates by SHA-256 hash.
#
# Sources:
#   - ET Markets          (native RSS)
#   - Livemint Markets    (native RSS)
#   - Reuters India Biz   (native RSS)
#   - Moneycontrol Mkts   (HTML scrape)
# ==========================================================

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timedelta, timezone

import feedparser
import httpx
from bs4 import BeautifulSoup

from src.common.config import (
    DEDUP_DB_PATH,
    HTTP_HEADERS,
    HTTP_TIMEOUT,
    RSS_FEEDS,
)
from src.common.schemas import RawHeadline
from src.catalyst.dedup import AlertDeduplicator
from src.catalyst.filters import is_routine_noise

log = logging.getLogger("catalyst.rss")

# ── Max-age filter: discard articles older than this ──
_MAX_HEADLINE_AGE = timedelta(minutes=60)


def _is_too_old(pub_dt: datetime | None) -> bool:
    """Return True if the published timestamp is older than _MAX_HEADLINE_AGE.

    Articles with no timestamp are allowed through (we can't filter what
    we can't measure).
    """
    if pub_dt is None:
        return False
    # Ensure timezone-aware comparison
    now = datetime.now(timezone.utc)
    if pub_dt.tzinfo is None:
        pub_dt = pub_dt.replace(tzinfo=timezone.utc)
    return (now - pub_dt) > _MAX_HEADLINE_AGE


# ── Persistent SQLite deduplicator (shared via injection) ──
_dedup: AlertDeduplicator | None = None


def set_shared_deduplicator(dedup: AlertDeduplicator) -> None:
    """Inject the centralised AlertDeduplicator from main.py.

    Must be called before the first ``poll_all_feeds()`` invocation
    so that all modules share a single SQLite connection + lock.
    """
    global _dedup
    _dedup = dedup


def _get_dedup() -> AlertDeduplicator:
    """Return the shared AlertDeduplicator (falls back to lazy-init)."""
    global _dedup
    if _dedup is None:
        log.warning("[RSS] No shared deduplicator injected — creating local instance")
        _dedup = AlertDeduplicator(db_path=DEDUP_DB_PATH)
    return _dedup


# ==========================================================
# RSS Feed Parsing (ET Markets, Livemint, Reuters)
# ==========================================================

async def _fetch_rss(
    client: httpx.AsyncClient,
    feed: dict[str, str],
) -> list[RawHeadline]:
    """Fetch and parse a single native RSS/Atom feed."""
    headlines: list[RawHeadline] = []
    try:
        resp = await client.get(feed["url"], timeout=HTTP_TIMEOUT)
        resp.raise_for_status()
        parsed = feedparser.parse(resp.text)

        for entry in parsed.entries:
            title = entry.get("title", "").strip()
            if not title:
                continue
            if is_routine_noise(title):
                log.debug("[RSS] Dropped routine noise headline: %s", title[:50])
                continue
            if _get_dedup().is_duplicate_news(feed["name"], title):
                continue

            pub_dt = None
            if hasattr(entry, "published_parsed") and entry.published_parsed:
                try:
                    pub_dt = datetime(
                        *entry.published_parsed[:6],
                        tzinfo=timezone.utc,
                    )
                except Exception:
                    pass

            # ── Age filter: skip articles older than 60 minutes ──
            if _is_too_old(pub_dt):
                continue

            snippet = ""
            if hasattr(entry, "summary"):
                snippet = BeautifulSoup(
                    entry.summary, "html.parser"
                ).get_text(strip=True)[:300]

            headlines.append(
                RawHeadline(
                    title=title,
                    url=entry.get("link", ""),
                    source=feed["name"],
                    published=pub_dt,
                    content_snippet=snippet,
                )
            )
    except httpx.HTTPStatusError as e:
        log.warning(f"[RSS] {feed['name']} HTTP {e.response.status_code}")
    except Exception as e:
        log.warning(f"[RSS] {feed['name']} error: {e}")

    return headlines


# ==========================================================
# HTML Scraping (Moneycontrol Markets)
# ==========================================================

async def _scrape_moneycontrol(
    client: httpx.AsyncClient,
    feed: dict[str, str],
) -> list[RawHeadline]:
    """Scrape Moneycontrol markets page for headline cards."""
    headlines: list[RawHeadline] = []
    try:
        resp = await client.get(feed["url"], timeout=HTTP_TIMEOUT)
        resp.raise_for_status()
        soup = BeautifulSoup(resp.text, "html.parser")

        # Moneycontrol uses <li> items with <h2><a> for headlines
        # in their news listing section.
        selectors = [
            "li.clearfix a",          # List layout
            "h2 a",                   # H2 headline links
            "a.article_title",        # Article title class
            ".news_list a",           # News list container
        ]

        seen_urls: set[str] = set()
        for selector in selectors:
            for tag in soup.select(selector):
                title = tag.get_text(strip=True)
                href = tag.get("href", "")

                if not title or len(title) < 15:
                    continue
                if is_routine_noise(title):
                    log.debug("[MC] Dropped routine noise headline: %s", title[:50])
                    continue
                if href in seen_urls:
                    continue
                seen_urls.add(href)

                if not href.startswith("http"):
                    href = f"https://www.moneycontrol.com{href}"

                if _get_dedup().is_duplicate_news(feed["name"], title):
                    continue

                pub_dt = datetime.now(timezone.utc)
                # Scraped items are always "now", so they pass the age
                # filter by definition — no check needed here.

                headlines.append(
                    RawHeadline(
                        title=title,
                        url=href,
                        source=feed["name"],
                        published=pub_dt,
                        content_snippet="",
                    )
                )

            if headlines:
                break  # Found working selector

    except httpx.HTTPStatusError as e:
        log.warning(f"[MC] HTTP {e.response.status_code}")
    except Exception as e:
        log.warning(f"[MC] scrape error: {e}")

    return headlines


# ==========================================================
# Public API
# ==========================================================

async def poll_all_feeds() -> list[RawHeadline]:
    """Poll all configured RSS and HTML sources. Returns new, deduplicated headlines."""
    all_headlines: list[RawHeadline] = []

    async with httpx.AsyncClient(headers=HTTP_HEADERS) as client:
        tasks = []
        for feed in RSS_FEEDS:
            if feed["type"] == "rss":
                tasks.append(_fetch_rss(client, feed))
            elif feed["type"] == "html_scrape":
                tasks.append(_scrape_moneycontrol(client, feed))

        results = await asyncio.gather(*tasks, return_exceptions=True)

        for result in results:
            if isinstance(result, list):
                all_headlines.extend(result)
            elif isinstance(result, Exception):
                log.error(f"[RSS] Feed task failed: {result}")

    if all_headlines:
        log.info(f"[RSS] Fetched {len(all_headlines)} new headlines")
    return all_headlines


async def seed_dedup_cache() -> int:
    """Perform a cold-start RSS fetch to populate the dedup set.

    Fetches all feeds exactly once and lets the dedup cache absorb
    every headline hash — but returns nothing for processing.
    This ensures only *new* headlines arriving in subsequent polls
    are queued for Gemini parsing.

    Returns the number of headlines absorbed into the cache.
    """
    seeded = await poll_all_feeds()
    count = len(seeded)
    log.info(
        f"[RSS] Cold-start seed complete: {count} headlines "
        f"absorbed into dedup cache (not queued for processing)"
    )
    return count
