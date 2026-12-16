# ==========================================================
# Catalyst Terminal — BSE Corporate Filings Module
# ==========================================================
"""BSE Corporate Filings Ingestion & Filtering Interface."""

from src.ingestion.bse_filings import poll_bse_filings, set_shared_deduplicator
from src.catalyst.filters import is_routine_noise

__all__ = ["poll_bse_filings", "set_shared_deduplicator", "is_routine_noise"]
