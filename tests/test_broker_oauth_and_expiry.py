import pytest
import datetime
import sys
import os

# Add services/backtest-runner to sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'services', 'backtest-runner')))

from live_executor import is_token_expired, LiveExecutionEngine, auto_pause_strategy


def test_is_token_expired_valid_token():
    """Valid token expiring in 12 hours should not be flagged as expired."""
    future_expiry = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=12)).isoformat()
    creds = {"access_token": "valid_token_123", "token_expiry": future_expiry}
    assert is_token_expired(creds) is False


def test_is_token_expired_past_token():
    """Past token should be flagged as expired."""
    past_expiry = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(minutes=10)).isoformat()
    creds = {"access_token": "expired_token_123", "token_expiry": past_expiry}
    assert is_token_expired(creds) is True


def test_is_token_expired_near_expiry_buffer():
    """Token expiring in 2 minutes should be caught by the 5-minute safety threshold."""
    near_expiry = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(minutes=2)).isoformat()
    creds = {"access_token": "near_token_123", "token_expiry": near_expiry}
    assert is_token_expired(creds) is True


def test_is_token_expired_no_expiry():
    """No expiry field should not flag as expired (perpetual or unverified)."""
    creds = {"access_token": "perpetual_token"}
    assert is_token_expired(creds) is False


def test_live_executor_blocks_expired_order():
    """LiveExecutionEngine must block order placement and return BROKER_RECONNECT_NEEDED if token expired."""
    engine = LiveExecutionEngine()
    past_expiry = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=1)).isoformat()
    expired_creds = {
        "account_id": "TEST_USER_01",
        "access_token": "expired_jwt",
        "token_expiry": past_expiry
    }

    res = engine.execute_live_order(
        deployment_id="DEP-TEST-001",
        user_id="USER-TEST",
        broker_name="DHAN",
        credentials=expired_creds,
        symbol="RELIANCE",
        transaction_type="BUY",
        qty=10,
        order_type="MARKET",
        price=2950.0
    )

    assert res.get("success") is False
    assert res.get("blocked") is True
    assert res.get("reason") == "BROKER_RECONNECT_NEEDED"
    assert "expired" in res.get("error", "").lower()


def test_live_executor_executes_valid_token():
    """LiveExecutionEngine executes order when token is active and valid."""
    engine = LiveExecutionEngine()
    future_expiry = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=8)).isoformat()
    valid_creds = {
        "account_id": "TEST_USER_02",
        "access_token": "valid_jwt",
        "token_expiry": future_expiry
    }

    res = engine.execute_live_order(
        deployment_id="DEP-TEST-002",
        user_id="USER-TEST",
        broker_name="DHAN",
        credentials=valid_creds,
        symbol="INFY",
        transaction_type="BUY",
        qty=5,
        order_type="MARKET",
        price=1800.0
    )

    assert "compliance_tag" in res
    assert res.get("broker") == "DHAN"
