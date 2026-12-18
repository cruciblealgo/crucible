"""Unit tests for the real-time push webhook listener server (catalyst/webhook_listener.py)."""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import pytest
from fastapi.testclient import TestClient

from catalyst.config import Settings
from catalyst.models import EventSource, RawEvent
from catalyst.webhook_listener import create_webhook_app, verify_authentication


@pytest.fixture
def event_queue() -> asyncio.Queue[RawEvent]:
    return asyncio.Queue()


@pytest.fixture
def settings_with_secret() -> Settings:
    return Settings(
        webhook_secret="test_secret_key_12345",
        enable_webhook_server=True,
        webhook_host="127.0.0.1",
        webhook_port=8000,
    )


@pytest.fixture
def client_with_secret(settings_with_secret: Settings, event_queue: asyncio.Queue[RawEvent]) -> TestClient:
    app = create_webhook_app(settings=settings_with_secret, queue=event_queue)
    return TestClient(app)


@pytest.fixture
def client_no_secret(event_queue: asyncio.Queue[RawEvent]) -> TestClient:
    settings = Settings(webhook_secret="", enable_webhook_server=True)
    app = create_webhook_app(settings=settings, queue=event_queue)
    return TestClient(app)


# ── 1. Authentication Verification Unit Tests ───────────────────────────────


def test_verify_authentication_no_secret() -> None:
    """If no secret is configured, authentication should always pass."""
    assert verify_authentication(b"{}", secret="") is True


def test_verify_authentication_valid_secret_header() -> None:
    secret = "mysecret"
    assert verify_authentication(b"{}", secret=secret, x_webhook_secret="mysecret") is True
    assert verify_authentication(b"{}", secret=secret, x_webhook_token="mysecret") is True
    assert verify_authentication(b"{}", secret=secret, x_webhook_secret="wrongsecret") is False


def test_verify_authentication_bearer_token() -> None:
    secret = "mysecret"
    assert verify_authentication(b"{}", secret=secret, authorization="Bearer mysecret") is True
    assert verify_authentication(b"{}", secret=secret, authorization="Bearer wrong") is False


def test_verify_authentication_hmac_signature() -> None:
    secret = "mysecret"
    raw_body = b'{"headline": "Test Announcement"}'
    valid_sig = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()

    assert verify_authentication(raw_body, secret=secret, x_signature=valid_sig) is True
    assert verify_authentication(raw_body, secret=secret, x_webhook_signature=f"sha256={valid_sig}") is True
    assert verify_authentication(raw_body, secret=secret, x_signature="invalidsig") is False


# ── 2. Endpoint Unit Tests ──────────────────────────────────────────────────


def test_healthz_endpoint(client_no_secret: TestClient) -> None:
    response = client_no_secret.get("/healthz")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "catalyst-webhook-listener"}


def test_webhook_unauthenticated_rejection(client_with_secret: TestClient) -> None:
    payload = {
        "headline": "Reliance Industries Q3 PAT up 18%",
        "ticker": "NSE:RELIANCE",
    }
    response = client_with_secret.post("/api/v1/announcements", json=payload)
    assert response.status_code == 401
    assert "Unauthorized" in response.json()["detail"]


def test_webhook_invalid_secret_rejection(client_with_secret: TestClient) -> None:
    payload = {"headline": "TCS Bags $500M Deal"}
    headers = {"X-Webhook-Secret": "wrong_secret"}
    response = client_with_secret.post("/api/v1/announcements", json=payload, headers=headers)
    assert response.status_code == 401


def test_webhook_valid_header_authentication(
    client_with_secret: TestClient,
    event_queue: asyncio.Queue[RawEvent],
) -> None:
    payload = {
        "ticker": "NSE:INFY",
        "headline": "Infosys Signs Strategic Cloud Deal with Global Bank",
        "disclosure_text": "Infosys has secured a 5-year cloud transformation contract.",
        "scrip_code": "500209",
        "company_name": "Infosys Limited",
        "url": "https://bseindia.com/corp/infosys.pdf",
    }
    headers = {"X-Webhook-Secret": "test_secret_key_12345"}
    response = client_with_secret.post("/api/v1/announcements", json=payload, headers=headers)

    assert response.status_code == 202
    res_data = response.json()
    assert res_data["status"] == "accepted"
    assert res_data["headline"] == "Infosys Signs Strategic Cloud Deal with Global Bank"
    assert res_data["source"] == "webhook"

    # Verify event was enqueued onto event_queue
    assert not event_queue.empty()
    event = event_queue.get_nowait()
    assert isinstance(event, RawEvent)
    assert event.source == EventSource.WEBHOOK
    assert event.headline == "Infosys Signs Strategic Cloud Deal with Global Bank"
    assert event.raw_text == "Infosys has secured a 5-year cloud transformation contract."
    assert event.scrip_code == "500209"
    assert event.company_name == "Infosys Limited"
    assert event.url == "https://bseindia.com/corp/infosys.pdf"


def test_webhook_hmac_signature_authentication(
    client_with_secret: TestClient,
    event_queue: asyncio.Queue[RawEvent],
) -> None:
    raw_body = b'{"headline":"Tata Motors EV Sales Jump 45%","company_name":"Tata Motors Ltd"}'
    secret = "test_secret_key_12345"
    sig = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()

    response = client_with_secret.post(
        "/api/v1/announcements",
        content=raw_body,
        headers={"Content-Type": "application/json", "X-Signature": sig},
    )
    assert response.status_code == 202
    assert not event_queue.empty()
    event = event_queue.get_nowait()
    assert event.headline == "Tata Motors EV Sales Jump 45%"
    assert event.company_name == "Tata Motors Ltd"


def test_webhook_validation_missing_headline(client_no_secret: TestClient) -> None:
    """Missing required 'headline' field should return 422 Unprocessable Entity."""
    payload = {"company_name": "Test Co"}
    response = client_no_secret.post("/api/v1/announcements", json=payload)
    assert response.status_code == 422


def test_webhook_ticker_alias_mapping(
    client_no_secret: TestClient,
    event_queue: asyncio.Queue[RawEvent],
) -> None:
    """Payload with 'ticker' alias automatically maps ticker to scrip_code and company_name."""
    payload = {
        "ticker": "TATAMOTORS",
        "headline": "Tata Motors Quarterly Commercial Vehicle Sales Up 12%",
        "source": "push_provider",
    }
    response = client_no_secret.post("/api/v1/announcements", json=payload)
    assert response.status_code == 202

    assert not event_queue.empty()
    event = event_queue.get_nowait()
    assert event.scrip_code == "TATAMOTORS"
    assert event.company_name == "TATAMOTORS"
    assert event.headline == "Tata Motors Quarterly Commercial Vehicle Sales Up 12%"


@pytest.mark.asyncio
async def test_webhook_signal_client_dispatch(
    event_queue: asyncio.Queue[RawEvent],
) -> None:
    """Test WebhookSignalClient sending breakout payload to webhook server."""
    from catalyst.webhook_client import WebhookSignalClient

    client = WebhookSignalClient(
        Settings(webhook_secret="", enable_webhook_server=True),
        base_url="http://127.0.0.1:8000/api/v1/announcements",
    )
    # Mock AsyncClient post call to avoid requiring running server thread
    class MockResponse:
        status_code = 202
        text = '{"status":"accepted"}'

    class MockAsyncClient:
        is_closed = False
        async def post(self, url: str, json: dict) -> MockResponse:
            # Simulate endpoint ingestion onto event_queue directly
            event = RawEvent(
                source=EventSource.WEBHOOK,
                headline=json["headline"],
                scrip_code=json["ticker"],
                company_name=json["ticker"],
            )
            await event_queue.put(event)
            return MockResponse()
        async def aclose(self) -> None:
            self.is_closed = True

    client._client = MockAsyncClient()

    success = await client.send_signal(
        ticker="TATAMOTORS",
        headline="VCP Breakout confirmed above 20-day EMA with 2x volume expansion",
        source="antigravity_webhook",
    )

    assert success is True
    assert not event_queue.empty()
    event = event_queue.get_nowait()
    assert event.scrip_code == "TATAMOTORS"
    assert event.headline == "VCP Breakout confirmed above 20-day EMA with 2x volume expansion"
    await client.close()

