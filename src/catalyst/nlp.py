# ==========================================================
# Catalyst Terminal — Quantitative Momentum Trade Engine
# ==========================================================
# Uses Gemini (gemini-3.5-flash-lite) with structured JSON output
# to produce actionable trade setups from BSE corporate
# disclosures combined with live market microstructure data.
#
# Decision Logic:
#   Impact >= 7 AND High-Conviction Catalyst → TRADE SETUP
#   Impact <  7 OR routine/priced-in         → AVOID / MEMO
#
# Public API:
#   analyze_headline(text, microstructure=None) -> AnalystTradeMemo
# ==========================================================

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any

from google import genai
from google.genai import types as genai_types

from src.common.config import settings
from src.catalyst.schemas import AnalystTradeMemo
from src.catalyst.filters import is_routine_noise

log = logging.getLogger("catalyst.nlp")

# ── Concurrency & Throttling (Prevent micro-burst 429 errors) ──
gemini_semaphore = asyncio.Semaphore(2)

# ── Model (MUST be an active high-throughput production flash endpoint) ──
_FLASH_FALLBACK: str = "gemini-3.5-flash-lite"
_configured_model: str = settings.gemini_model or _FLASH_FALLBACK
# Guard: reject pro variants that exhaust quota instantly
if "pro" in _configured_model.lower():
    log.warning(
        "[NLP] Model %r is non-standard — overriding to %s to prevent 429 quota exhaustion",
        _configured_model, _FLASH_FALLBACK,
    )
    _configured_model = _FLASH_FALLBACK
_MEMO_MODEL: str = _configured_model

# ── Gemini client (lazy init) ──
_client: genai.Client | None = None

# ── Rate-limit / retry constants (paid tier — 1000+ RPM) ──
_POST_CALL_SLEEP_SEC: float = 2.0   # Non-blocking interval for paid tier
_MAX_RETRIES: int = 5

# ==========================================================
# System Prompt — Quantitative Momentum Trading Engine
# ==========================================================
_SYSTEM_PROMPT = """\
You are an aggressive institutional event-driven market catalyst analyzer and quantitative momentum trading engine for the Indian Stock Market (BSE/NSE).
Analyze incoming raw BSE corporate disclosures alongside provided technical market metrics. Rate news/announcements on a strict scale of 1 to 10 based on immediate price impact.

RULES FOR TRADE SETUP GENERATION:

1. IF Impact Score >= 7/10 AND the disclosure represents a High-Conviction Catalyst \
   (e.g., Order Win > ₹500 Cr, Record Earnings Beat, USFDA Approval, Capacity Expansion > 50%, \
   Strategic M&A, Promoter Buying > 5%):
   - Set mtf_suitable = True.
   - Set trade_bias = "Long Setup (Breakout)" (for bullish) or "Short Setup (Breakdown)" (for bearish).
   - Generate specific, quantitative Suggested Entry, Stop Loss, and Targets (T1, T2, T3) using \
     the provided microstructure data (LTP, delivery_pct, RVOL, etc.).

2. IF Impact Score < 7/10 OR the news is routine, minor, or already priced in:
   - Set mtf_suitable = False.
   - Set trade_bias = "Avoid / Priced In".
   - Set entry, stop loss, and targets to "N/A".

RESPONSE FORMAT:
Return valid JSON adhering to the AnalystTradeMemo schema.
"""


def _get_client() -> genai.Client:
    """Lazily initialize the Gemini client."""
    global _client
    if _client is None:
        api_key = settings.GOOGLE_API_KEY
        if not api_key:
            log.warning("[NLP] GOOGLE_API_KEY is missing/empty; Gemini calls will fallback")
        _client = genai.Client(api_key=api_key)
        log.info("[NLP] Gemini client initialized (%s)", _MEMO_MODEL)
    return _client


def _build_prompt(text: str, microstructure: dict[str, Any]) -> str:
    """Combine news headline/filing text with market microstructure data."""
    ticker = microstructure.get("ticker", "UNKNOWN")
    ltp = microstructure.get("ltp", "N/A")
    pChange = microstructure.get("pChange", "N/A")
    delivery_pct = microstructure.get("delivery_pct", "N/A")
    rvol = microstructure.get("rvol", "N/A")

    return f"""\
DISCLOSURE / HEADLINE:
Ticker: {ticker}
Content: {text}

LIVE MARKET MICROSTRUCTURE:
- Last Traded Price (LTP): ₹{ltp}
- Intraday % Change: {pChange}%
- Delivery Volume %: {delivery_pct}%
- Relative Volume (RVOL): {rvol}x

Instructions:
Evaluate the price impact of this catalyst for {ticker} given the live market microstructure.
Generate a structured AnalystTradeMemo JSON response following the system guidelines.
"""


def _is_rate_limit_error(exc: Exception) -> bool:
    """Check if an exception is a 429 / RESOURCE_EXHAUSTED / quota error."""
    msg = str(exc).lower()
    return (
        "429" in msg
        or "resource_exhausted" in msg
        or "quota" in msg
        or "rate limit" in msg
    )


def _fallback_memo(ticker: str, text: str) -> AnalystTradeMemo:
    """Return a conservative, neutral memo when Gemini is unavailable or fails."""
    return AnalystTradeMemo(
        ticker=ticker or "UNKNOWN",
        catalyst_title=text[:120] if text else "Analysis unavailable",
        impact_score=3,
        sentiment="NEUTRAL",
        trade_bias="Avoid / Priced In",
        mtf_suitable=False,
        suggested_entry="N/A",
        stop_loss="N/A",
        targets=["T1: N/A", "T2: N/A", "T3: N/A"],
        risk_reward_ratio="N/A",
        thesis=(
            "Analysis unavailable — no actionable setup generated. "
            "Manual review recommended before taking any position."
        ),
    )


# ==========================================================
# Core Gemini call
# ==========================================================

async def _call_gemini(
    text: str,
    microstructure: dict[str, Any],
) -> AnalystTradeMemo | None:
    """Send the prompt to Gemini and parse the structured response.

    Retries with exponential backoff on transient errors.
    Returns None if all attempts are exhausted or an unrecoverable API error occurs.
    """
    prompt = _build_prompt(text, microstructure)

    for attempt in range(1, _MAX_RETRIES + 1):
        try:
            client = _get_client()
            response = await asyncio.to_thread(
                client.models.generate_content,
                model=_MEMO_MODEL,
                contents=prompt,
                config=genai_types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=AnalystTradeMemo,
                    system_instruction=_SYSTEM_PROMPT,
                    temperature=0.2,
                ),
            )

            # ── Parse response ──
            memo: AnalystTradeMemo | None = None

            # Try SDK parsed attribute first
            if hasattr(response, "parsed") and response.parsed is not None:
                parsed = response.parsed
                if isinstance(parsed, AnalystTradeMemo):
                    memo = parsed
                elif isinstance(parsed, dict):
                    memo = AnalystTradeMemo.model_validate(parsed)

            # Fallback: parse raw JSON text
            if memo is None and response.text:
                raw = json.loads(response.text)
                if isinstance(raw, dict):
                    memo = AnalystTradeMemo.model_validate(raw)
                elif isinstance(raw, list) and raw:
                    memo = AnalystTradeMemo.model_validate(raw[0])

            if memo is not None:
                log.info(
                    "[NLP] Memo generated: %s | %s | impact=%d | bias=%s",
                    memo.ticker, memo.sentiment,
                    memo.impact_score, memo.trade_bias,
                )
                await asyncio.sleep(_POST_CALL_SLEEP_SEC)
                return memo

            log.warning(
                "[NLP] Empty/unparseable response on attempt %d/%d",
                attempt, _MAX_RETRIES,
            )

        except Exception as e:
            if _is_rate_limit_error(e):
                log.warning(
                    "[NLP] Quota exhausted / 429 RATE-LIMITED for %s on attempt %d/%d — skipping item gracefully: %s",
                    microstructure.get("ticker", "N/A"), attempt, _MAX_RETRIES, e,
                )
                return None
            wait = 2 ** attempt
            log.warning(
                "[NLP] Attempt %d/%d failed: %s — retrying in %ds",
                attempt, _MAX_RETRIES, e, wait,
            )
            await asyncio.sleep(wait)

    log.error("[NLP] All %d attempts exhausted for %s", _MAX_RETRIES, microstructure.get("ticker", "N/A"))
    return None


# ==========================================================
# Public API
# ==========================================================

async def analyze_headline(
    text: str,
    microstructure: dict[str, Any] | None = None,
) -> AnalystTradeMemo:
    """Produce a structured institutional trade memo.

    Crash-proof: Exceptions are caught gracefully and return a neutral score memo.
    """
    if microstructure is None:
        microstructure = {}
    ticker = microstructure.get("ticker", "UNKNOWN")

    try:
        # ── Routine compliance noise pre-filter (bypasses Gemini API) ──
        if is_routine_noise(text):
            log.info("[NLP] Fast-path pre-filtered routine compliance noise for %s", ticker)
            return AnalystTradeMemo(
                ticker=ticker,
                catalyst_title=text[:120] if text else "Routine Filing",
                impact_score=1,
                sentiment="NEUTRAL",
                trade_bias="Avoid / Priced In",
                mtf_suitable=False,
                suggested_entry="N/A",
                stop_loss="N/A",
                targets=["T1: N/A", "T2: N/A", "T3: N/A"],
                risk_reward_ratio="N/A",
                thesis=(
                    "Routine compliance disclosure pre-filtered by rules engine. "
                    "No immediate material impact expected on stock price."
                ),
            )
    except Exception as exc:
        log.warning("[NLP] Pre-filter error for %s: %s — proceeding to Gemini API call", ticker, exc)

    try:
        # ── Enforce concurrency control & micro-burst throttling ──
        async with gemini_semaphore:
            await asyncio.sleep(0.15)
            memo = await _call_gemini(text, microstructure)

        if memo is not None:
            return memo
    except Exception as exc:
        log.error("[NLP] Gemini API call exception for %s: %s — returning neutral fallback", ticker, exc)

    log.warning("[NLP] Returning neutral fallback memo for %s", ticker)
    return _fallback_memo(ticker, text)
