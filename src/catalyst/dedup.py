# ==========================================================
# Catalyst Terminal — Persistent Deduplication Engine
# ==========================================================
# SQLite-backed alert deduplicator to eliminate repeat pings
# across restarts for news headlines, BSE filings, and
# technical/BTST signals.
#
# TTLs:
#   NEWS    → 48 hours (same headline won't re-alert for 2 days)
#   FILING  → 72 hours (BSE filings have longer tails)
#   SIGNAL  → 24 hours (1 signal per stock per strategy per day)
#
# Public API:
#   is_duplicate_news(symbol, headline) -> bool
#   is_duplicate_filing(company, subject) -> bool
#   is_duplicate_signal(symbol, setup_type) -> bool
#   cleanup_expired() -> int
#   stats() -> dict
# ==========================================================

from __future__ import annotations

import hashlib
import logging
import sqlite3
import threading
from datetime import datetime, timedelta

log = logging.getLogger("catalyst.dedup")


class AlertDeduplicator:
    """Persistent SQLite-backed deduplication engine.

    Stores alert keys with categories and timestamps. Uses TTL-based
    expiry to automatically purge stale entries. Thread-safe via
    ``check_same_thread=False`` for use in async event loops.

    Parameters
    ----------
    db_path
        Path to the SQLite database file.  Use ``":memory:"`` for
        ephemeral testing.
    """

    # ── Default TTLs per category ──
    _TTL_HOURS = {
        "NEWS": 48,
        "FILING": 72,
        "SIGNAL": 24,
    }

    def __init__(self, db_path: str = "dedup_cache.db") -> None:
        self.db_path = db_path
        self._lock = threading.Lock()
        self.conn = sqlite3.connect(db_path, check_same_thread=False)
        self._create_table()
        # Purge expired entries on startup
        purged = self.cleanup_expired()
        if purged:
            log.info("[DEDUP] Startup cleanup: purged %d expired entries", purged)

    # ──────────────────────────────────────────────────────────
    # Schema
    # ──────────────────────────────────────────────────────────

    def _create_table(self) -> None:
        """Create the seen_alerts table if it doesn't exist."""
        with self.conn:
            self.conn.execute("""
                CREATE TABLE IF NOT EXISTS seen_alerts (
                    alert_key   TEXT PRIMARY KEY,
                    category    TEXT NOT NULL,
                    created_at  TIMESTAMP NOT NULL
                )
            """)
            # Index for cleanup queries
            self.conn.execute("""
                CREATE INDEX IF NOT EXISTS idx_seen_alerts_created
                ON seen_alerts (created_at)
            """)
            self.conn.execute("""
                CREATE INDEX IF NOT EXISTS idx_seen_alerts_category
                ON seen_alerts (category)
            """)

    # ──────────────────────────────────────────────────────────
    # Public API: News
    # ──────────────────────────────────────────────────────────

    def is_duplicate_news(self, symbol: str, headline: str) -> bool:
        """Check if a news headline has already been seen.

        Generates an MD5 hash of ``(symbol + cleaned headline)`` and
        checks against the store with a **48-hour TTL**.

        Parameters
        ----------
        symbol
            Source identifier (e.g. feed name like "ET Markets") or
            a ticker symbol.
        headline
            The raw headline text.

        Returns
        -------
        bool
            ``True`` if this headline was already seen (duplicate).
            ``False`` if it's new (and has been recorded).
        """
        clean_text = "".join(e for e in headline.lower() if e.isalnum())
        raw_key = f"NEWS:{symbol.strip().lower()}:{clean_text}"
        alert_key = hashlib.md5(raw_key.encode()).hexdigest()

        return self._check_and_insert(alert_key, "NEWS", ttl_hours=self._TTL_HOURS["NEWS"])

    # ──────────────────────────────────────────────────────────
    # Public API: BSE Filings
    # ──────────────────────────────────────────────────────────

    def is_duplicate_filing(self, company: str, subject: str) -> bool:
        """Check if a BSE filing has already been seen.

        Generates a SHA-256 hash of ``(company + subject + date)``
        and checks against the store with a **72-hour TTL**.

        Parameters
        ----------
        company
            Company name from the BSE filing.
        subject
            Filing subject / headline.

        Returns
        -------
        bool
            ``True`` if duplicate, ``False`` if new.
        """
        today_str = datetime.now().strftime("%Y-%m-%d")
        raw_key = f"FILING:{company.strip().lower()}|{subject.strip().lower()}|{today_str}"
        alert_key = hashlib.sha256(raw_key.encode()).hexdigest()

        return self._check_and_insert(alert_key, "FILING", ttl_hours=self._TTL_HOURS["FILING"])

    # ──────────────────────────────────────────────────────────
    # Public API: Technical / BTST Signals
    # ──────────────────────────────────────────────────────────

    def is_duplicate_signal(self, symbol: str, setup_type: str) -> bool:
        """Check if a signal has already been sent for this stock today.

        Uses a composite key ``SIGNAL:{symbol}:{setup_type}:{date}``
        to ensure **max 1 signal per stock per strategy per day**.

        Parameters
        ----------
        symbol
            NSE ticker symbol (e.g. ``"RELIANCE"``).
        setup_type
            Strategy identifier (e.g. ``"VCP_BREAKOUT"``,
            ``"TRADE_MEMO"``, ``"STAGE2_PULLBACK"``).

        Returns
        -------
        bool
            ``True`` if duplicate, ``False`` if new.
        """
        today_str = datetime.now().strftime("%Y-%m-%d")
        alert_key = f"SIGNAL:{symbol.strip().upper()}:{setup_type}:{today_str}"

        return self._check_and_insert(alert_key, "SIGNAL", ttl_hours=self._TTL_HOURS["SIGNAL"])

    # ──────────────────────────────────────────────────────────
    # Core gate: check-and-insert
    # ──────────────────────────────────────────────────────────

    def _check_and_insert(
        self, alert_key: str, category: str, ttl_hours: int
    ) -> bool:
        """Check if ``alert_key`` exists and is still within TTL.

        If the key exists and is within TTL → return ``True`` (duplicate).
        If the key exists but is expired → replace it and return ``False``.
        If the key does not exist → insert it and return ``False``.

        Returns
        -------
        bool
            ``True`` if the alert is a duplicate, ``False`` if new.
        """
        with self._lock:
            cursor = self.conn.cursor()
            cursor.execute(
                "SELECT created_at FROM seen_alerts WHERE alert_key = ?",
                (alert_key,),
            )
            row = cursor.fetchone()

            if row:
                created_at = datetime.fromisoformat(row[0])
                if datetime.now() - created_at < timedelta(hours=ttl_hours):
                    return True  # Still within TTL → duplicate
                # Expired → update timestamp and treat as new
                with self.conn:
                    self.conn.execute(
                        "UPDATE seen_alerts SET created_at = ? WHERE alert_key = ?",
                        (datetime.now().isoformat(), alert_key),
                    )
                return False

            # New entry
            with self.conn:
                self.conn.execute(
                    "INSERT INTO seen_alerts (alert_key, category, created_at) "
                    "VALUES (?, ?, ?)",
                    (alert_key, category, datetime.now().isoformat()),
                )
            return False

    # ──────────────────────────────────────────────────────────
    # Maintenance
    # ──────────────────────────────────────────────────────────

    def cleanup_expired(self) -> int:
        """Purge all entries whose TTL has expired.

        Uses the maximum TTL (72 hours) as the cutoff to be safe.
        Returns the number of rows deleted.
        """
        max_ttl = max(self._TTL_HOURS.values())
        cutoff = (datetime.now() - timedelta(hours=max_ttl)).isoformat()

        with self._lock:
            with self.conn:
                cursor = self.conn.execute(
                    "DELETE FROM seen_alerts WHERE created_at < ?",
                    (cutoff,),
                )
                deleted = cursor.rowcount

        if deleted:
            log.info("[DEDUP] Cleanup: removed %d expired entries", deleted)
        return deleted

    def stats(self) -> dict[str, int]:
        """Return counts per category and total entries."""
        with self._lock:
            cursor = self.conn.cursor()
            cursor.execute(
                "SELECT category, COUNT(*) FROM seen_alerts GROUP BY category"
            )
            counts = dict(cursor.fetchall())
            counts["total"] = sum(counts.values())
        return counts

    def close(self) -> None:
        """Close the database connection."""
        with self._lock:
            if self.conn:
                self.conn.close()
                self.conn = None
                log.info("[DEDUP] Database connection closed")
