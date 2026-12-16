# ==========================================================
# Catalyst Terminal — RSS & News Module
# ==========================================================
"""RSS & News Ingestion & Filtering Interface."""

from src.ingestion.rss_news import poll_all_feeds, set_shared_deduplicator
from src.catalyst.filters import is_routine_noise

__all__ = ["poll_all_feeds", "set_shared_deduplicator", "is_routine_noise"]
