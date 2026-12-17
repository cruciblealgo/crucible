import pytest

from brokers.instrument_registry import (
    InstrumentResolutionError,
    normalize_symbol_for_broker,
)


def test_shared_dhan_resolution_for_data_and_execution():
    assert normalize_symbol_for_broker("RELIANCE.NS", "DHAN") == "2885"
    assert normalize_symbol_for_broker("2885", "DHAN", strict=True) == "2885"


def test_unknown_dhan_symbol_fails_closed_for_execution():
    with pytest.raises(InstrumentResolutionError, match="instrument master"):
        normalize_symbol_for_broker("UNMAPPED_STOCK", "DHAN", strict=True)


def test_existing_feed_mappings_are_preserved():
    assert normalize_symbol_for_broker("RELIANCE", "UPSTOX") == "NSE_EQ|INE002A01018"
    assert normalize_symbol_for_broker("RELIANCE", "FYERS") == "NSE:RELIANCE-EQ"
    assert normalize_symbol_for_broker("NIFTY50", "ANGELONE") == "99926000"
