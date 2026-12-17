"""
Unit tests for Crucible Bring Your Own Broker (BYOB) Data Feed Service.
Verifies symbol normalization, quote delegation, provenance tags, and tenant isolation.
"""

import os
import shutil
import pytest
import pandas as pd
from backend.broker_feed_service import BrokerDataFeedService, BrokerTick
from crypto_utils import parse_decrypted_credentials, decrypt_credentials, get_decrypted_broker_creds


def test_symbol_normalization():
    service = BrokerDataFeedService()
    
    # Dhan numeric IDs
    assert service.normalize_symbol_for_broker("NIFTY50", "DHAN") == "13"
    assert service.normalize_symbol_for_broker("RELIANCE", "DHAN") == "2885"
    assert service.normalize_symbol_for_broker("TCS", "DHAN") == "11536"
    
    # Upstox instrument keys
    assert service.normalize_symbol_for_broker("NIFTY50", "UPSTOX") == "NSE_INDEX|Nifty 50"
    assert service.normalize_symbol_for_broker("RELIANCE", "UPSTOX") == "NSE_EQ|INE002A01018"
    assert service.normalize_symbol_for_broker("SBIN", "UPSTOX") == "NSE_EQ|INE062A01020"
    
    # Fyers formatting
    assert service.normalize_symbol_for_broker("RELIANCE", "FYERS") == "NSE:RELIANCE-EQ"
    
    # Angel One tokens
    assert service.normalize_symbol_for_broker("NIFTY50", "ANGELONE") == "99926000"


@pytest.mark.asyncio
async def test_live_quote_broker_failure_fails_closed():
    service = BrokerDataFeedService()
    creds = {"account_id": "TEST_CLIENT_101"}

    # An unavailable broker quote must never become a synthetic execution price.
    tick = await service.get_live_quote("DHAN", creds, "RELIANCE")

    assert isinstance(tick, BrokerTick)
    assert tick.symbol == "RELIANCE"
    assert tick.ltp == 0.0
    assert tick.status == "BROKER_FEED_ERROR"
    assert tick.is_simulated is False
    assert tick.broker_name == "DHAN"
    assert tick.client_id == "TEST_CLIENT_101"
    assert tick.feed_source == "DHAN_API_ERROR"
    assert tick.broker_latency_ms >= 0.0


@pytest.mark.asyncio
async def test_tenant_isolated_caching():
    service = BrokerDataFeedService()
    user_id = "test_user_tenant_99"
    creds = {"account_id": "ACC_99"}
    
    df = await service.get_historical_candles(
        broker_name="SIMULATED",
        credentials=creds,
        symbol="NIFTY50",
        user_id=user_id,
        interval="15m",
        lookback_days=5
    )
    
    assert isinstance(df, pd.DataFrame)
    assert not df.empty
    assert "Close" in df.columns
    assert "Volume" in df.columns
    
    # Verify file is stored in tenant directory
    tenant_cache_file = os.path.join("data", "users", user_id, "cache", "NIFTY50_15m_5d.parquet")
    assert os.path.exists(tenant_cache_file)
    
    # Cleanup test tenant directory
    tenant_dir = os.path.join("data", "users", user_id)
    if os.path.exists(tenant_dir):
        shutil.rmtree(tenant_dir)


def test_credential_parsing():
    raw_creds = "api_key_123|api_secret_456|totp_789|1234|access_token_abc"
    parsed = parse_decrypted_credentials(raw_creds)
    assert parsed["api_key"] == "api_key_123"
    assert parsed["api_secret"] == "api_secret_456"
    assert parsed["totp_secret"] == "totp_789"
    assert parsed["pin"] == "1234"
    assert parsed["access_token"] == "access_token_abc"
    
    # JSON formatted credentials
    json_creds = '{"client_id": "DHAN100", "access_token": "TOK999"}'
    parsed_json = parse_decrypted_credentials(json_creds)
    assert parsed_json["client_id"] == "DHAN100"
    assert parsed_json["access_token"] == "TOK999"
