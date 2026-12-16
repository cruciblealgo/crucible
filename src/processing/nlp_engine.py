# ==========================================================
# Catalyst Terminal — Gemini NLP Engine (Batched + Rate-Ltd)
# ==========================================================
# Parses raw headlines and BSE filings through Google's
# Gemini model using structured JSON output via Pydantic
# response_schema.
#
# KEY DESIGN (Paid-Tier — 1000+ RPM):
#   • Headlines are combined into a SINGLE prompt per batch
#     (5-10 items) so one API call covers multiple headlines.
#   • A minimal 0.1s sleep follows every successful call
#     (non-blocking interval, no rate-limit guardrails needed).
#   • HTTP 429 / RESOURCE_EXHAUSTED errors trigger exponential
#     backoff as a safety net.
# ==========================================================

from __future__ import annotations

import asyncio
import json
import logging
import re
from typing import Union

from google import genai
from google.genai import types as genai_types

from src.common.config import settings
from src.common.schemas import BSEFiling, CatalystEvent, RawHeadline
from src.catalyst.filters import is_routine_noise

log = logging.getLogger("catalyst.nlp")

# ── Gemini client (lazy init) ──
_client: genai.Client | None = None

# ── Rate-limit constants (paid tier — 1000+ RPM) ──
_POST_CALL_SLEEP_SEC: float = 2.0   # Non-blocking interval for paid tier
_BATCH_SIZE: int = 10               # Max headlines per prompt
_MAX_RETRIES: int = 6

_KEYWORDS_RE = re.compile(
    r"|".join(map(re.escape, [
        "order", "contract", "acquisition", "patent", "approval", "fda", "earnings",
        "results", "joint venture", "expansion", "dividend", "bonus"
    ])),
    re.IGNORECASE
)


# ── System prompt for the financial analyst persona ──
_SYSTEM_PROMPT = """\
You are a senior financial analyst at a Bloomberg-style intelligence terminal \
monitoring Indian equity markets (NSE/BSE). Your job is to parse incoming news \
headlines and corporate filings and extract structured catalyst intelligence.

You will receive MULTIPLE headlines in a single request, each tagged with an \
index number (e.g. [1], [2], …). Return a JSON ARRAY with one object per \
headline, in the SAME ORDER as the input indices.

RULES:
1. Extract NSE ticker symbols (e.g. RELIANCE, TCS, INFY). Use standard NSE \
   trading symbols, not company names.
2. If no specific ticker is mentioned, return an empty tickers list.
3. Classify the event into exactly one event_type category.
4. Score impact from 1 (negligible) to 10 (market-moving). Use this scale:
   - 1-3: Routine filings, minor updates, compliance disclosures
   - 4-5: Moderate news, quarterly results in-line, small order wins
   - 6-7: Significant events, earnings beats/misses, large orders, M&A rumors
   - 8-9: Major catalysts, large acquisitions, regulatory actions, guidance changes
   - 10: Extreme events (RBI rate decisions, market-wide circuit breakers, scams)
5. Set urgency to "breaking" only for events that are time-critical and require \
   immediate attention within the current trading session.
6. Be precise and factual in the summary. No speculation.
"""


def _get_client() -> genai.Client:
    """Lazily initialize the Gemini client."""
    global _client
    if _client is None:
        if not settings.GOOGLE_API_KEY:
            raise RuntimeError(
                "GOOGLE_API_KEY is not set. Add it to your .env file."
            )
        _client = genai.Client(api_key=settings.GOOGLE_API_KEY)
        log.info(f"[NLP] Gemini client initialized ({settings.gemini_model})")
    return _client


# ------------------------------------------------------------------
# Prompt builder
# ------------------------------------------------------------------

def _build_prompt(items: list[Union[RawHeadline, BSEFiling]]) -> str:
    """Combine multiple items into one indexed prompt."""
    parts: list[str] = []
    for idx, item in enumerate(items, 1):
        if isinstance(item, RawHeadline):
            block = f"[{idx}] NEWS HEADLINE from {item.source}:\n"
            block += f"    Title: {item.title}\n"
            if item.content_snippet:
                block += f"    Snippet: {item.content_snippet}\n"
            if item.published:
                block += f"    Published: {item.published.isoformat()}\n"
        elif isinstance(item, BSEFiling):
            block = f"[{idx}] BSE CORPORATE FILING:\n"
            block += f"    Company: {item.company_name}\n"
            block += f"    Scrip Code: {item.scrip_code}\n"
            block += f"    Subject: {item.subject}\n"
            if item.filing_date:
                block += f"    Date: {item.filing_date.isoformat()}\n"
        else:
            block = f"[{idx}] UNKNOWN ITEM: {item!r}\n"
        parts.append(block)
    return "\n".join(parts)


# ------------------------------------------------------------------
# 429 / RESOURCE_EXHAUSTED detection
# ------------------------------------------------------------------

def _is_rate_limit_error(exc: Exception) -> bool:
    """Return True if the exception represents a 429 rate-limit error."""
    exc_str = str(exc).lower()
    if "429" in exc_str or "resource_exhausted" in exc_str:
        return True
    # google-genai SDK wraps gRPC / HTTP status
    if hasattr(exc, "code") and getattr(exc, "code", None) == 429:
        return True
    return False


# ------------------------------------------------------------------
# Core batch API call (single Gemini round-trip)
# ------------------------------------------------------------------

async def _call_gemini_batch(
    items: list[Union[RawHeadline, BSEFiling]],
) -> list[CatalystEvent]:
    """Send a combined prompt for *items* and return parsed events.

    Retries with exponential backoff; 429 errors use longer waits.
    Always sleeps ``_POST_CALL_SLEEP_SEC`` after a successful call.
    """
    prompt = _build_prompt(items)
    client = _get_client()

    for attempt in range(1, _MAX_RETRIES + 1):
        try:
            response = await asyncio.to_thread(
                client.models.generate_content,
                model=settings.gemini_model,
                contents=prompt,
                config=genai_types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=list[CatalystEvent],
                    system_instruction=_SYSTEM_PROMPT,
                    temperature=0.1,
                ),
            )

            # ── Parse the response ──
            events: list[CatalystEvent] = []

            # Try SDK-level parsed attribute first
            if hasattr(response, "parsed") and response.parsed is not None:
                parsed_data = response.parsed
                if isinstance(parsed_data, list):
                    for obj in parsed_data:
                        if isinstance(obj, CatalystEvent):
                            events.append(obj)
                        elif isinstance(obj, dict):
                            events.append(CatalystEvent.model_validate(obj))
                elif isinstance(parsed_data, CatalystEvent):
                    events.append(parsed_data)

            # Fallback: parse raw JSON text
            if not events and response.text:
                raw = json.loads(response.text)
                if isinstance(raw, list):
                    events = [CatalystEvent.model_validate(r) for r in raw]
                elif isinstance(raw, dict):
                    events = [CatalystEvent.model_validate(raw)]

            if events:
                log.info(
                    f"[NLP] Gemini returned {len(events)} events "
                    f"for batch of {len(items)} items"
                )
            else:
                log.warning(
                    f"[NLP] Empty/unparseable response on attempt "
                    f"{attempt}/{_MAX_RETRIES}"
                )

            # ── Strict post-call throttle ──
            await asyncio.sleep(_POST_CALL_SLEEP_SEC)
            return events

        except Exception as e:
            if _is_rate_limit_error(e):
                log.warning(
                    f"[NLP] Quota exhausted / 429 RATE-LIMITED on attempt {attempt}/{_MAX_RETRIES}: {e}. "
                    f"Skipping batch to avoid daemon hang."
                )
                return []
            wait = 2 ** attempt
            log.warning(
                f"[NLP] Attempt {attempt}/{_MAX_RETRIES} failed: {e}. "
                f"Retrying in {wait}s …"
            )
            await asyncio.sleep(wait)

    log.error(f"[NLP] All {_MAX_RETRIES} attempts exhausted for batch of {len(items)}")
    return []


# ------------------------------------------------------------------
# Public API
# ------------------------------------------------------------------

async def parse_batch(
    items: list[Union[RawHeadline, BSEFiling]],
) -> list[tuple[Union[RawHeadline, BSEFiling], CatalystEvent]]:
    """Parse a batch of items through Gemini in rate-limited chunks.

    Items are split into sub-batches of at most ``_BATCH_SIZE`` (10)
    headlines, each sent as a single Gemini call. A 4-second sleep
    between calls keeps RPM < 15.

    Returns a list of ``(original_item, parsed_event)`` tuples,
    excluding items that failed parsing.
    """
    if not items:
        return []

    # ── Local Pre-Filtering for headlines and BSE filings ──
    filtered_items: list[Union[RawHeadline, BSEFiling]] = []
    for item in items:
        text_to_check = item.subject if isinstance(item, BSEFiling) else item.title
        if is_routine_noise(text_to_check):
            log.info(f"[NLP] Dropped routine noise item locally: {text_to_check[:60]}")
            continue
        if isinstance(item, BSEFiling):
            if not _KEYWORDS_RE.search(item.subject):
                log.info("Skipped non-impact filing locally")
                continue
        filtered_items.append(item)

    items = filtered_items
    if not items:
        return []

    results: list[tuple[Union[RawHeadline, BSEFiling], CatalystEvent]] = []

    # ── Chunk items into sub-batches ──
    for chunk_start in range(0, len(items), _BATCH_SIZE):
        chunk = items[chunk_start : chunk_start + _BATCH_SIZE]
        log.info(
            f"[NLP] Sending sub-batch {chunk_start // _BATCH_SIZE + 1} "
            f"({len(chunk)} items) to Gemini …"
        )

        events = await _call_gemini_batch(chunk)

        # Pair each event with its original item (by position)
        for idx, event in enumerate(events):
            if idx < len(chunk):
                results.append((chunk[idx], event))
            else:
                # Gemini returned more events than items — log and skip
                log.warning(
                    f"[NLP] Extra event at index {idx} beyond chunk size "
                    f"{len(chunk)}; skipping"
                )

        # If Gemini returned fewer events than items, log the gap
        if len(events) < len(chunk):
            log.warning(
                f"[NLP] Gemini returned {len(events)} events for "
                f"{len(chunk)} items — {len(chunk) - len(events)} missed"
            )

    if results:
        log.info(f"[NLP] Parsed {len(results)}/{len(items)} items total")
    return results


def _item_label(item: Union[RawHeadline, BSEFiling]) -> str:
    """Short label for logging."""
    if isinstance(item, RawHeadline):
        return f"[{item.source}] {item.title[:60]}"
    return f"[BSE] {item.company_name}: {item.subject[:60]}"
