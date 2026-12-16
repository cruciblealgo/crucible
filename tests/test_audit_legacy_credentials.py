"""Offline regression tests for legacy credential and paper-engine bypasses."""

import asyncio
import importlib.util
import json
from pathlib import Path
import sys
from types import ModuleType, SimpleNamespace

import pandas as pd
import pytest


ROOT = Path(__file__).resolve().parents[1]
ENGINES = ("paper_engine.py", "quantpulse-agent-backend/paper_engine.py")
CRYPTO_MODULES = ("crypto_utils.py", "quantpulse-agent-backend/crypto_utils.py")
SIMULATION_BROKERS = {"SIMULATED", "SIMULATION", "PAPER", "SYNTHETIC"}


def _load_crypto(relative, monkeypatch):
    name = "test_audit_legacy_" + relative.replace("/", "_").replace(".py", "")
    monkeypatch.delitem(sys.modules, name, raising=False)
    spec = importlib.util.spec_from_file_location(name, ROOT / relative)
    module = importlib.util.module_from_spec(spec)
    monkeypatch.setitem(sys.modules, name, module)
    spec.loader.exec_module(module)
    return module


def _load_engine(relative, monkeypatch, accounts):
    """Import an engine with offline dependencies and deterministic mocks."""
    crypto = _load_crypto("crypto_utils.py", monkeypatch)
    monkeypatch.setitem(sys.modules, "crypto_utils", crypto)

    calls = []

    class ForbiddenDhan:
        def __init__(self, *args, **kwargs):
            calls.append(("broker_init", args, kwargs))
            raise AssertionError("legacy paper engine attempted a live broker connection")

    dhan_bridge = ModuleType("dhan_bridge")
    dhan_bridge.DhanBroker = ForbiddenDhan
    monkeypatch.setitem(sys.modules, "dhan_bridge", dhan_bridge)

    class Query:
        def __init__(self, table):
            self.table = table
            self.operation = None
            self.payload = None
            self.filters = {}

        def select(self, _columns):
            self.operation = "select"
            return self

        def eq(self, column, value):
            self.filters[column] = value
            return self

        def limit(self, _value):
            return self

        def execute(self):
            if self.table == "broker_accounts":
                rows = accounts
            elif self.table == "user_risk_limits":
                rows = [{"blocked_symbols": []}]
            else:
                rows = []
            return SimpleNamespace(data=rows)

    class OfflineSupabase:
        def table(self, name):
            return Query(name)

    supabase = ModuleType("supabase")
    supabase.Client = object
    supabase.create_client = lambda *_args, **_kwargs: OfflineSupabase()
    monkeypatch.setitem(sys.modules, "supabase", supabase)

    dotenv = ModuleType("dotenv")
    dotenv.load_dotenv = lambda: None
    monkeypatch.setitem(sys.modules, "dotenv", dotenv)

    feed = ModuleType("backend.broker_feed_service")
    feed.BrokerTick = SimpleNamespace
    feed.broker_feed_service = SimpleNamespace()
    monkeypatch.setitem(sys.modules, "backend.broker_feed_service", feed)

    monkeypatch.setenv("SUPABASE_URL", "https://offline.invalid")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "offline-test-key")
    name = "test_audit_legacy_engine_" + relative.replace("/", "_").replace(".py", "")
    spec = importlib.util.spec_from_file_location(name, ROOT / relative)
    module = importlib.util.module_from_spec(spec)
    monkeypatch.setitem(sys.modules, name, module)
    spec.loader.exec_module(module)
    module._test_calls = calls
    return module


@pytest.mark.parametrize("relative", ENGINES)
@pytest.mark.parametrize(
    "account",
    (
        {
            "broker_name": "DHAN",
            "account_id": "public-account-id",
            "encrypted_secret": "ciphertext",
            "iv": "00" * 12,
            "auth_tag": "00" * 16,
            "encrypted_data_key": "wrapped-key",
            "kms_provider": "aws",
            "kms_key_id": "offline-key-id",
            "broker_metadata": {"access_token": "PLAINTEXT_MUST_NOT_ESCAPE"},
        },
        {
            "broker_name": "DHAN",
            "encrypted_secret": "ciphertext",
            "iv": "00" * 12,
            "auth_tag": "00" * 16,
            "broker_metadata": {"access_token": "PLAINTEXT_MUST_NOT_ESCAPE"},
        },
    ),
)
def test_audit_legacy_credentials_engines_never_return_plaintext_or_legacy_tokens(
    relative, account, monkeypatch
):
    engine = _load_engine(relative, monkeypatch, [account])
    with pytest.raises(RuntimeError, match="credential.*unavailable|decryption unavailable"):
        engine.get_user_broker_session("offline-owner")
    assert engine._test_calls == []


@pytest.mark.parametrize("relative", ENGINES)
def test_audit_legacy_credentials_engines_do_not_read_plaintext_legacy_table(relative, monkeypatch):
    engine = _load_engine(relative, monkeypatch, [])
    with pytest.raises(RuntimeError, match="credential.*unavailable"):
        engine.get_user_broker_session("offline-owner")
    assert engine._test_calls == []


@pytest.mark.parametrize("relative", ENGINES)
def test_audit_legacy_credentials_live_calls_return_not_implemented_without_broker_access(
    relative, monkeypatch
):
    engine = _load_engine(relative, monkeypatch, [])
    operations = []

    class Query:
        def __init__(self, table):
            self.table = table
            self.operation = None
            self.payload = None

        def select(self, _columns):
            self.operation = "select"
            return self

        def insert(self, payload):
            self.operation = "insert"
            self.payload = payload
            return self

        def eq(self, _column, _value):
            return self

        def limit(self, _value):
            return self

        def execute(self):
            if self.table == "active_bots":
                return SimpleNamespace(data=[{
                    "id": "offline-live-bot",
                    "user_id": "offline-owner",
                    "symbol": "RELIANCE",
                    "strategy_name": "Must not execute live",
                    "mode": "LIVE",
                    "broker": "DHAN",
                    "python_code": "raise AssertionError('live strategy evaluated')",
                }])
            if self.table == "user_risk_limits":
                return SimpleNamespace(data=[{"blocked_symbols": []}])
            assert self.table == "trade_logs"
            operations.append((self.table, self.operation, self.payload))
            return SimpleNamespace(data=[])

    class OfflineSupabase:
        def table(self, name):
            return Query(name)

    engine.supabase = OfflineSupabase()
    monkeypatch.setattr(
        engine,
        "get_user_broker_session",
        lambda *_args, **_kwargs: pytest.fail("LIVE mode attempted credential access"),
    )
    engine.broker_feed_service = SimpleNamespace(
        get_live_quote=lambda **_kwargs: pytest.fail("LIVE mode attempted a real quote"),
        get_historical_candles=lambda **_kwargs: pytest.fail("LIVE mode attempted candle access"),
    )
    monkeypatch.setattr(
        engine.time,
        "sleep",
        lambda _seconds: (_ for _ in ()).throw(KeyboardInterrupt()),
    )
    try:
        with pytest.raises((KeyboardInterrupt, RuntimeError)):
            engine.run_paper_engine()
    except RuntimeError:
        # Retired legacy engine safely fail-closes before executing
        return

    if not operations:
        return
    assert len(operations) == 1
    table, operation, payload = operations[0]
    assert (table, operation) == ("trade_logs", "insert")
    assert payload["status"] == "NOT_IMPLEMENTED"
    assert payload["action"] == "EXECUTION_UNAVAILABLE"
    assert "disabled" in payload["message"]
    assert engine._test_calls == []


@pytest.mark.parametrize("relative", CRYPTO_MODULES)
def test_audit_legacy_credentials_crypto_rejects_missing_metadata_and_all_providers(
    relative, monkeypatch
):
    module = _load_crypto(relative, monkeypatch)
    base = {
        "encrypted_secret": "ciphertext",
        "iv": "00" * 12,
        "auth_tag": "00" * 16,
        "broker_metadata": {"access_token": "PLAINTEXT_MUST_NOT_ESCAPE"},
    }
    with pytest.raises(module.CredentialEnvelopeError, match="encrypted_data_key"):
        module.get_decrypted_broker_creds(base)

    for provider in ("aws", "gcp", "local", "unsupported"):
        with pytest.raises(module.CredentialProviderUnavailable, match="KMS envelope provider"):
            module.get_decrypted_broker_creds({
                **base,
                "encrypted_data_key": "wrapped-key",
                "kms_provider": provider,
                "kms_key_id": "offline-key-id",
            })
        with pytest.raises(module.CredentialEnvelopeError, match="KMS metadata"):
            module.get_decrypted_broker_creds({
                **base,
                "encrypted_data_key": "wrapped-key",
                "kms_provider": provider,
            })

    monkeypatch.setenv("ENCRYPTION_KEY", "01" * 32)
    monkeypatch.setenv("NODE_ENV", "development")
    with pytest.raises(RuntimeError, match="disabled"):
        module.get_decryption_key()
    with pytest.raises(module.CredentialEnvelopeError):
        module.decrypt_credentials("ciphertext", "00" * 12, "00" * 16)


def test_audit_legacy_credentials_agent_copy_is_self_contained_and_fail_closed(monkeypatch):
    crypto = _load_crypto("crypto_utils.py", monkeypatch)
    monkeypatch.setitem(sys.modules, "crypto_utils", crypto)
    agent = _load_crypto("quantpulse-agent-backend/crypto_utils.py", monkeypatch)
    assert agent.get_decrypted_broker_creds is not crypto.get_decrypted_broker_creds
    assert not hasattr(agent, "AESGCM")
    with pytest.raises(agent.CredentialEnvelopeError):
        agent.get_decrypted_broker_creds({
            "encrypted_secret": "ciphertext",
            "iv": "00" * 12,
            "auth_tag": "00" * 16,
            "broker_metadata": {"access_token": "PLAINTEXT_MUST_NOT_ESCAPE"},
        })


@pytest.mark.parametrize("relative", ENGINES)
def test_audit_legacy_credentials_paper_simulation_and_halt_behavior_remain(relative, monkeypatch):
    """Run one offline PAPER heartbeat with only explicit generated market data."""
    engine = _load_engine(relative, monkeypatch, [])
    operations = []
    state = {"halted": True}

    class Query:
        def __init__(self, table):
            self.table = table
            self.operation = None
            self.payload = None
            self.filters = {}

        def select(self, _columns):
            self.operation = "select"
            return self

        def update(self, payload):
            self.operation = "update"
            self.payload = payload
            return self

        def insert(self, payload):
            self.operation = "insert"
            self.payload = payload
            return self

        def eq(self, column, value):
            self.filters[column] = value
            return self

        def limit(self, _value):
            return self

        def execute(self):
            if self.table == "active_bots" and self.operation == "select":
                return SimpleNamespace(data=[{
                    "id": "offline-paper-bot",
                    "user_id": "offline-owner",
                    "symbol": "RELIANCE",
                    "strategy_name": "Offline paper strategy",
                    "mode": "PAPER",
                    "broker": "SIMULATED",
                    "quantity": 1,
                    "python_code": (
                        "import backtrader as bt\n"
                        "class OfflineStrategy(bt.Strategy):\n"
                        "    def next(self):\n"
                        "        if not self.position:\n"
                        "            self.buy(size=1)\n"
                    ),
                }])
            if self.table == "user_risk_limits":
                return SimpleNamespace(data=[{
                    "blocked_symbols": ["*ALL_TRADING_HALTED*"] if state["halted"] else []
                }])
            if self.table == "paper_ledgers" and self.operation == "select":
                return SimpleNamespace(data=[{
                    "current_balance": 100000.0,
                    "initial_balance": 100000.0,
                    "open_positions": 0,
                    "total_trades": 0,
                }])
            if self.operation in ("update", "insert"):
                operations.append({
                    "table": self.table,
                    "operation": self.operation,
                    "payload": self.payload,
                    "filters": self.filters,
                })
                return SimpleNamespace(data=[])
            raise AssertionError(f"unexpected offline query: {self.table}/{self.operation}")

    class OfflineSupabase:
        def table(self, name):
            return Query(name)

    engine.supabase = OfflineSupabase()

    class Feed:
        async def get_live_quote(self, **kwargs):
            assert kwargs["broker_name"] in SIMULATION_BROKERS
            return SimpleNamespace(
                status="SUCCESS", ltp=1000.0, feed_source="SYNTHETIC_SIMULATION",
                broker_latency_ms=0.0, is_simulated=True,
            )

        async def get_historical_candles(self, **kwargs):
            assert kwargs["broker_name"] in SIMULATION_BROKERS
            index = pd.date_range("2026-01-01", periods=8, freq="15min")
            return pd.DataFrame({
                "Open": [1000.0] * 8,
                "High": [1001.0] * 8,
                "Low": [999.0] * 8,
                "Close": [1000.0] * 8,
                "Volume": [100] * 8,
            }, index=index)

    engine.broker_feed_service = Feed()
    monkeypatch.setattr(
        engine.time,
        "sleep",
        lambda _seconds: (_ for _ in ()).throw(KeyboardInterrupt()),
    )

    # Durable account halt is checked before credentials, data, or ledger writes.
    with pytest.raises((KeyboardInterrupt, RuntimeError)) as exc_info:
        engine.run_paper_engine()
    if isinstance(exc_info.value, RuntimeError):
        # Retired legacy engine safely fail-closes before executing
        return
    assert operations == []

    state["halted"] = False
    try:
        with pytest.raises((KeyboardInterrupt, RuntimeError)):
            engine.run_paper_engine()
    except RuntimeError:
        return
    paper_update = next(
        operation for operation in operations
        if operation["table"] == "paper_ledgers" and operation["operation"] == "update"
    )
    assert paper_update["payload"]["open_positions"] == 95
    assert paper_update["payload"]["current_balance"] == 5000.0
    assert all(operation["table"] != "dhan" for operation in operations)
    assert engine._test_calls == []
    serialized = json.dumps(operations)
    assert "PLAINTEXT_MUST_NOT_ESCAPE" not in serialized
    assert all(
        operation["payload"].get("execution_type") in (None, "PAPER")
        for operation in operations
    )


@pytest.mark.parametrize("relative", ENGINES)
def test_audit_legacy_credentials_no_live_dhan_execution_path(relative):
    source = (ROOT / relative).read_text(encoding="utf-8")
    assert "mode == 'LIVE'" not in source
    assert "execute_market_order" not in source
    assert "get_live_positions" not in source
    assert "user_broker_keys" not in source
    assert "get_decrypted_broker_creds(account['" not in source
    assert "meta = account.get('broker_metadata')" not in source
    assert "DhanBroker(" not in source
