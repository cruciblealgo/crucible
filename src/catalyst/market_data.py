# ==========================================================
# Catalyst Terminal — Market Microstructure Data
# ==========================================================
# Async module to fetch real-time market microstructure data
# for NSE/BSE listed tickers.
#
# Primary source : NSE India public quote API
# Fallback       : yfinance (Yahoo Finance)
#
# Returns: LTP, pChange, delivery %, relative volume (rvol)
# ==========================================================

from __future__ import annotations

import logging
from typing import Any

import httpx

from src.common.config import HTTP_HEADERS, HTTP_TIMEOUT

log = logging.getLogger("catalyst.market_data")

# ── NSE Endpoints ──
_NSE_BASE = "https://www.nseindia.com"
_NSE_QUOTE_URL = f"{_NSE_BASE}/api/quote-equity?symbol={{ticker}}"

# ── Timeout for the primary NSE fetch (seconds) ──
_NSE_TIMEOUT = 5.0

# ── Default browser headers — NSE blocks bare requests ──
_NSE_HEADERS: dict[str, str] = {
    **HTTP_HEADERS,
    "Accept": "application/json, text/plain, */*",
    "Referer": f"{_NSE_BASE}/get-quotes/equity?symbol=RELIANCE",
}


# ==========================================================
# Primary: NSE India Quote API
# ==========================================================

async def _fetch_nse(ticker: str) -> dict[str, Any] | None:
    """Fetch quote data from NSE India's public API.

    NSE requires a valid session cookie before the API responds.
    We hit the main page first to acquire cookies, then request
    the actual quote endpoint.

    Returns the parsed JSON dict on success, or None on any failure.
    """
    timeout = httpx.Timeout(_NSE_TIMEOUT, connect=_NSE_TIMEOUT)

    try:
        async with httpx.AsyncClient(
            headers=_NSE_HEADERS,
            timeout=timeout,
            follow_redirects=True,
        ) as client:
            # Step 1 — warm the session (acquire cookies)
            warmup = await client.get(_NSE_BASE)
            if warmup.status_code != 200:
                log.warning(
                    "[NSE] Home-page warmup returned %s", warmup.status_code
                )
                return None

            # Step 2 — fetch the actual quote
            url = _NSE_QUOTE_URL.format(ticker=ticker)
            resp = await client.get(url)

            if resp.status_code != 200:
                log.warning(
                    "[NSE] Quote API returned %s for %s", resp.status_code, ticker
                )
                return None

            return resp.json()

    except httpx.TimeoutException:
        log.warning("[NSE] Timeout fetching %s", ticker)
        return None
    except Exception as exc:
        log.warning("[NSE] Unexpected error for %s: %s", ticker, exc)
        return None


def _extract_nse(data: dict[str, Any], ticker: str) -> dict[str, Any]:
    """Extract microstructure fields from the NSE JSON response.

    NSE quote JSON structure (relevant subset):
        {
          "priceInfo": { "lastPrice": ..., "pChange": ... },
          "securityWiseDP": { "deliveryQuantity": ..., "tradedQuantity": ... },
          "preOpenMarket": { ... },
          "marketDeptOrderBook": {
              "tradeInfo": {
                  "totalTradedVolume": ...,
                  ...
              }
          }
        }
    """
    price_info = data.get("priceInfo", {})
    security_dp = data.get("securityWiseDP", {})
    trade_info = (
        data.get("marketDeptOrderBook", {})
        .get("tradeInfo", {})
    )

    ltp = float(price_info.get("lastPrice", 0.0))
    p_change = float(price_info.get("pChange", 0.0))

    # ── Delivery percentage ──
    delivery_qty = float(security_dp.get("deliveryQuantity", 0))
    traded_qty = float(security_dp.get("tradedQuantity", 0))
    delivery_pct = (
        round((delivery_qty / traded_qty) * 100, 2)
        if traded_qty > 0
        else 0.0
    )

    # ── Relative Volume ──
    total_volume = float(trade_info.get("totalTradedVolume", 0))

    # NSE doesn't expose a direct 20-day ADV field; some endpoints
    # provide it under different keys.  We look for common variants.
    avg_volume = 0.0
    for key in ("cm_adj_high_dt", "cm_adj_low_dt", "avgVolume20",
                "averageTradedVolume", "avgDailyVolume"):
        candidate = trade_info.get(key)
        if candidate and float(candidate) > 0:
            avg_volume = float(candidate)
            break

    # Fall back: check if the data blob itself has an avg volume field
    if avg_volume == 0.0:
        for key in ("avgVolume20", "averageDailyVolume"):
            candidate = data.get(key)
            if candidate and float(candidate) > 0:
                avg_volume = float(candidate)
                break

    rvol = (
        round(total_volume / avg_volume, 2)
        if avg_volume > 0
        else 1.0
    )

    return {
        "ticker": ticker,
        "ltp": ltp,
        "pChange": round(p_change, 2),
        "delivery_pct": delivery_pct,
        "rvol": rvol,
        "status": "success",
    }


# ==========================================================
# Fallback: yfinance
# ==========================================================

async def _fetch_yfinance(ticker: str) -> dict[str, Any]:
    """Fallback fetch via yfinance (Yahoo Finance).

    yfinance is synchronous, so we run it in a thread-pool executor
    to keep the event loop non-blocking.

    Returns a result dict with status="fallback" or status="failed".
    """
    import asyncio

    def _sync_fetch() -> dict[str, Any]:
        try:
            import yfinance as yf  # type: ignore[import-untyped]
        except ImportError:
            log.error(
                "[FALLBACK] yfinance is not installed — "
                "run `pip install yfinance` to enable the fallback"
            )
            return _failed(ticker)

        try:
            # NSE tickers on Yahoo need the .NS suffix
            yf_ticker = f"{ticker}.NS"
            stock = yf.Ticker(yf_ticker)
            info = stock.info or {}

            ltp = float(
                info.get("currentPrice")
                or info.get("regularMarketPrice")
                or 0.0
            )
            prev_close = float(
                info.get("previousClose")
                or info.get("regularMarketPreviousClose")
                or 0.0
            )
            p_change = (
                round(((ltp - prev_close) / prev_close) * 100, 2)
                if prev_close > 0
                else 0.0
            )

            # Volume & average volume for rvol
            volume = float(info.get("volume", 0))
            avg_vol = float(info.get("averageDailyVolume10Day", 0))
            rvol = (
                round(volume / avg_vol, 2) if avg_vol > 0 else 1.0
            )

            # yfinance doesn't provide delivery data
            return {
                "ticker": ticker,
                "ltp": ltp,
                "pChange": p_change,
                "delivery_pct": 0.0,  # unavailable via yfinance
                "rvol": rvol,
                "status": "fallback",
            }
        except Exception as exc:
            log.warning("[FALLBACK] yfinance error for %s: %s", ticker, exc)
            return _failed(ticker)

    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(None, _sync_fetch)


# ==========================================================
# Helpers
# ==========================================================

def _failed(ticker: str) -> dict[str, Any]:
    """Return a zeroed-out result dict with status='failed'."""
    return {
        "ticker": ticker,
        "ltp": 0.0,
        "pChange": 0.0,
        "delivery_pct": 0.0,
        "rvol": 1.0,
        "status": "failed",
    }


# ==========================================================
# Public API
# ==========================================================

async def get_market_microstructure(ticker: str) -> dict[str, Any]:
    """Fetch market microstructure data for an NSE/BSE listed ticker.

    Tries the NSE India public API first (5-second timeout).
    Falls back to yfinance on failure.

    Returns
    -------
    dict with keys:
        ticker        – the original ticker symbol
        ltp           – last traded price (float)
        pChange       – day's percentage change (float)
        delivery_pct  – delivery qty / traded qty × 100 (float)
        rvol          – relative volume vs 20-day ADV (float, default 1.0)
        status        – "success" | "fallback" | "failed"
    """
    ticker = ticker.upper().strip()

    # ── Primary: NSE ──
    nse_data = await _fetch_nse(ticker)
    if nse_data is not None:
        try:
            result = _extract_nse(nse_data, ticker)
            log.info(
                "[MKT] %s  LTP=%.2f  Chg=%.2f%%  Del=%.1f%%  RVol=%.2f",
                ticker, result["ltp"], result["pChange"],
                result["delivery_pct"], result["rvol"],
            )
            return result
        except Exception as exc:
            log.warning(
                "[MKT] NSE data extraction failed for %s: %s", ticker, exc
            )

    # ── Fallback: yfinance ──
    log.info("[MKT] NSE unavailable for %s — trying yfinance fallback", ticker)
    result = await _fetch_yfinance(ticker)

    if result["status"] == "fallback":
        log.info(
            "[MKT] %s (fallback)  LTP=%.2f  Chg=%.2f%%  RVol=%.2f",
            ticker, result["ltp"], result["pChange"], result["rvol"],
        )
    else:
        log.warning("[MKT] All sources failed for %s", ticker)

    return result
