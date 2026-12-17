# ==========================================================
# Catalyst Terminal — Configuration & Settings
# ==========================================================
# Loads all environment variables via pydantic-settings and
# defines system-wide constants for polling intervals, alert
# thresholds, and RSS/BSE source URLs.
# ==========================================================

from __future__ import annotations

import os
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


# Resolve .env path relative to project root
_PROJECT_ROOT = Path(__file__).resolve().parents[2]
_ENV_FILE = _PROJECT_ROOT / ".env"


class Settings(BaseSettings):
    """Central configuration — all values loaded from .env or OS env."""

    model_config = SettingsConfigDict(
        env_file=str(_ENV_FILE),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # ── Telegram ──
    TELEGRAM_BOT_TOKEN: str
    TELEGRAM_CHAT_ID: str

    # ── Gemini ──
    GOOGLE_API_KEY: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"

    # ── Kotak (preserved for archive compatibility, not used in Phase 1) ──
    KOTAK_CONSUMER_KEY: str = ""
    KOTAK_MOBILE_NUMBER: str = ""
    KOTAK_UCC: str = ""
    KOTAK_TOTP_SECRET: str = ""
    KOTAK_MPIN: str = ""

    # ── Supabase (Phase 3 — database persistence) ──
    SUPABASE_URL: str = ""
    SUPABASE_KEY: str = ""


# ── Singleton instance ──
settings = Settings()


# ==========================================================
# RSS Feed Sources
# ==========================================================
RSS_FEEDS: list[dict[str, str]] = [
    {
        "name": "ET Markets",
        "url": "https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms",
        "type": "rss",
    },
    {
        "name": "Livemint Markets",
        "url": "https://www.livemint.com/rss/markets",
        "type": "rss",
    },
    {
        "name": "Moneycontrol Markets",
        "url": "https://www.moneycontrol.com/news/business/markets/",
        "type": "html_scrape",
    },
]

# ==========================================================
# BSE Corporate Announcements
# ==========================================================
BSE_ANNOUNCEMENTS_URL = (
    "https://www.bseindia.com/corporates/ann"
)
BSE_API_URL = (
    "https://api.bseindia.com/BseIndiaAPI/api/AnnGetData/w"
)

# ==========================================================
# Polling & Throttle Intervals
# ==========================================================
RSS_POLL_INTERVAL_SEC: int = 30    # RSS is secondary/background
BSE_POLL_INTERVAL_SEC: int = 5     # BSE is PRIMARY real-time source
GEMINI_MAX_CONCURRENT: int = 5
TELEGRAM_MAX_PER_MINUTE: int = 20

# ==========================================================
# Pre-Market Watchlist (08:30–09:00 IST)
# ==========================================================
PRE_MARKET_START: str = "08:30"
PRE_MARKET_END: str = "09:00"

# ==========================================================
# Trade Setup Decision Threshold
# ==========================================================
TRADE_SETUP_MIN_IMPACT: int = 7    # Impact >= 7 → actionable Trade Setup
                                    # Impact < 7  → info-only Trade Memo

# ==========================================================
# Alert Thresholds
# ==========================================================
MIN_IMPACT_SCORE: int = 6
DEDUP_CACHE_MAX: int = 2000
AGGREGATION_WINDOW_SEC: int = 300  # 5-minute duplicate ticker window

# ==========================================================
# Deduplication Engine (SQLite persistence)
# ==========================================================
DEDUP_DB_PATH: str = str(_PROJECT_ROOT / "dedup_cache.db")

# ==========================================================
# BTST / Swing Screener
# ==========================================================
BTST_SCAN_TIME: str = "15:05"       # HH:MM IST — scan window start
BTST_SCAN_END_TIME: str = "15:15"   # HH:MM IST — scan window end
BTST_MAX_SIGNALS: int = 5           # Max signals per scan to dispatch
BTST_SCAN_CONCURRENCY: int = 10     # Concurrent yfinance fetches
BTST_MIN_STAGE2_SCORE: int = 2      # Minimum Stage 2 criteria (out of 3)
BTST_MAX_RISK_PCT: float = 4.5      # Hard risk filter: reject if risk > 4.5%

# ==========================================================
# Nifty 50 + Nifty Next 50 Tickers (for scoring boost)
# ==========================================================
NIFTY_200_TICKERS: set[str] = {
    # ── Nifty 50 ──
    'ADANIPORTS', 'APOLLOHOSP', 'ASIANPAINT', 'AXISBANK', 'BAJAJ-AUTO',
    'BAJFINANCE', 'BAJAJFINSV', 'BEL', 'BPCL', 'BHARTIARTL',
    'BRITANNIA', 'CIPLA', 'COALINDIA', 'DRREDDY', 'EICHERMOT',
    'GRASIM', 'HCLTECH', 'HDFCBANK', 'HDFCLIFE', 'HEROMOTOCO',
    'HINDALCO', 'HINDUNILVR', 'ICICIBANK', 'INDUSINDBK', 'INFY',
    'ITC', 'JSWSTEEL', 'KOTAKBANK', 'LT', 'M&M',
    'MARUTI', 'NESTLEIND', 'NTPC', 'ONGC', 'POWERGRID',
    'RELIANCE', 'SBILIFE', 'SBIN', 'SHRIRAMFIN', 'SUNPHARMA',
    'TATACONSUM', 'TATAMOTORS', 'TATASTEEL', 'TCS', 'TECHM',
    'TITAN', 'TRENT', 'ULTRACEMCO', 'WIPRO', 'ZOMATO',
    # ── Nifty Next 50 (representative) ──
    'ABB', 'ADANIENSOL', 'ADANIGREEN', 'ADANIPOWER', 'ATGL',
    'AWL', 'BANKBARODA', 'BOSCHLTD', 'CANBK', 'CHOLAFIN',
    'COLPAL', 'DLF', 'DIXON', 'GAIL', 'GODREJCP',
    'HAL', 'HAVELLS', 'ICICIGI', 'IOC', 'IRFC',
    'JIOFIN', 'JSL', 'LTIM', 'LUPIN', 'MARICO',
    'MAXHEALTH', 'NHPC', 'NMDC', 'NAUKRI', 'PFC',
    'PIDILITIND', 'PNB', 'POLYCAB', 'RECLTD', 'SAIL',
    'SIEMENS', 'SRF', 'TORNTPHARM', 'TVSMOTOR', 'UNIONBANK',
    'UNITDSPR', 'VBL', 'VEDL', 'VOLTAS', 'ZYDUSLIFE',
    # ── Additional Nifty 200 (representative sample) ──
    'AUROPHARMA', 'BANKBARODA', 'BHARATFORG', 'BIOCON', 'CANFINHOME',
    'CONCOR', 'CROMPTON', 'CUB', 'CUMMINSIND', 'DABUR',
    'DEEPAKNTR', 'ESCORTS', 'EXIDEIND', 'FEDERALBNK', 'FORTIS',
    'GMRINFRA', 'HDFCAMC', 'HINDPETRO', 'IDFCFIRSTB', 'INDHOTEL',
    'INDUSTOWER', 'JUBLFOOD', 'L&TFH', 'LALPATHLAB', 'LICHSGFIN',
    'LTTS', 'MCDOWELL-N', 'MFSL', 'MOTHERSON', 'MUTHOOTFIN',
    'NAM-INDIA', 'NYKAA', 'OBEROIRLTY', 'PAYTM', 'PERSISTENT',
    'PETRONET', 'PIIND', 'RAMCOCEM', 'SOLARINDS', 'STARHEALTH',
    'SUNTV', 'SUPREMEIND', 'SYNGENE', 'TATACHEM', 'TATAELXSI',
    'TATAPOWER', 'TORNTPOWER', 'TRENT', 'UPL', 'WHIRLPOOL',
}

NIFTY_50_TICKERS: set[str] = {
    'ADANIPORTS', 'APOLLOHOSP', 'ASIANPAINT', 'AXISBANK', 'BAJAJ-AUTO',
    'BAJFINANCE', 'BAJAJFINSV', 'BEL', 'BPCL', 'BHARTIARTL',
    'BRITANNIA', 'CIPLA', 'COALINDIA', 'DRREDDY', 'EICHERMOT',
    'GRASIM', 'HCLTECH', 'HDFCBANK', 'HDFCLIFE', 'HEROMOTOCO',
    'HINDALCO', 'HINDUNILVR', 'ICICIBANK', 'INDUSINDBK', 'INFY',
    'ITC', 'JSWSTEEL', 'KOTAKBANK', 'LT', 'M&M',
    'MARUTI', 'NESTLEIND', 'NTPC', 'ONGC', 'POWERGRID',
    'RELIANCE', 'SBILIFE', 'SBIN', 'SHRIRAMFIN', 'SUNPHARMA',
    'TATACONSUM', 'TATAMOTORS', 'TATASTEEL', 'TCS', 'TECHM',
    'TITAN', 'TRENT', 'ULTRACEMCO', 'WIPRO', 'ZOMATO',
}

# ==========================================================
# HTTP Defaults
# ==========================================================
HTTP_TIMEOUT: float = 15.0
HTTP_HEADERS: dict[str, str] = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "en-US,en;q=0.9",
    "Sec-CH-UA": '"Chromium";v="136", "Google Chrome";v="136", "Not.A/Brand";v="99"',
    "Sec-CH-UA-Mobile": "?0",
    "Sec-CH-UA-Platform": '"Windows"',
    "Sec-Fetch-Dest": "empty",
    "Sec-Fetch-Mode": "cors",
    "Sec-Fetch-Site": "same-origin",
}
