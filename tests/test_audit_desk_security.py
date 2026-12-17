"""Offline desk-boundary regression tests; no network or environment files."""

import asyncio
from pathlib import Path
import sys

import pytest

ROOT = Path(__file__).resolve().parents[1]
RUNNER = ROOT / "services" / "backtest-runner"
sys.path.insert(0, str(RUNNER))

import factor_router
import marketplace_router
import tca_router
import team_router
from fastapi import FastAPI
from fastapi.testclient import TestClient
from types import SimpleNamespace


def auth_headers():
    return {"X-User-ID": "verified-user", "X-Service-Auth": "audit-test-secret"}


@pytest.fixture(autouse=True)
def service_secret(monkeypatch):
    for module in (factor_router, marketplace_router, tca_router, team_router):
        monkeypatch.setattr(module, "SERVICE_SECRET", "audit-test-secret")


def test_desk_identities_require_service_auth_and_verified_user():
    for module in (factor_router, marketplace_router, tca_router, team_router):
        with pytest.raises(Exception) as missing:
            module._identity("verified-user", None)
        assert missing.value.status_code == 401
        with pytest.raises(Exception) as wrong:
            module._identity("verified-user", "wrong-secret")
        assert wrong.value.status_code == 401
        assert module._identity("verified-user", "audit-test-secret") == "verified-user"
    with pytest.raises(Exception) as missing_user:
        factor_router._identity(None, "audit-test-secret")
    assert missing_user.value.status_code == 401
    assert factor_router._identity(None, "audit-test-secret", user_required=False) is None


def test_team_read_denies_non_member_before_data_access(monkeypatch):
    calls = []

    async def request(method, table, **kwargs):
        calls.append((method, table, kwargs))
        return []

    monkeypatch.setattr(team_router, "_request", request)
    with pytest.raises(Exception) as denied:
        asyncio.run(team_router.list_members(
            "other-org", x_user_id="attacker", x_service_auth="audit-test-secret",
        ))
    assert denied.value.status_code == 403
    assert len(calls) == 1
    assert calls[0][2]["params"] == {
        "org_id": "eq.other-org", "user_id": "eq.attacker",
        "select": "id,org_id,user_id,role", "limit": 1,
    }


def test_team_role_update_is_org_scoped_and_actor_logged(monkeypatch):
    calls = []

    async def request(method, table, **kwargs):
        calls.append((method, table, kwargs))
        if method == "GET":
            return [{"org_id": "owned-org", "user_id": "owner", "role": "OWNER"}]
        if method == "PATCH":
            return [{"id": "member-1", "org_id": "owned-org", "user_id": "member-user"}]
        return []

    monkeypatch.setattr(team_router, "_request", request)
    result = asyncio.run(team_router.update_role(
        "member-1", team_router.RoleUpdate(org_id="owned-org", role="TRADER"),
        x_user_id="owner", x_service_auth="audit-test-secret",
    ))
    assert result["member"]["org_id"] == "owned-org"
    mutation = next(call for call in calls if call[0] == "PATCH")
    assert mutation[2]["params"] == {"id": "eq.member-1", "org_id": "eq.owned-org"}
    activity = next(call for call in calls if call[1] == "team_activity_log")
    assert activity[2]["payload"]["user_id"] == "owner"
    assert activity[2]["payload"]["org_id"] == "owned-org"


def test_team_role_update_rejects_trader_and_never_mutates(monkeypatch):
    calls = []

    async def request(method, table, **kwargs):
        calls.append((method, table, kwargs))
        return [{"role": "TRADER"}]

    monkeypatch.setattr(team_router, "_request", request)
    with pytest.raises(Exception) as denied:
        asyncio.run(team_router.update_role(
            "member-in-other-org", team_router.RoleUpdate(org_id="victim-org", role="OWNER"),
            x_user_id="trader", x_service_auth="audit-test-secret",
        ))
    assert denied.value.status_code == 403
    assert not any(method == "PATCH" for method, _table, _kwargs in calls)


def test_org_create_uses_header_owner_and_checks_membership(monkeypatch):
    calls = []

    async def request(method, table, **kwargs):
        calls.append((method, table, kwargs))
        if table == "organizations" and method == "POST":
            return [{"id": "new-org", **kwargs["payload"]}]
        if table == "organization_members":
            return [{"id": "owner-membership"}]
        return []

    monkeypatch.setattr(team_router, "_request", request)
    asyncio.run(team_router.create_org(
        team_router.OrgCreate(name="Desk", slug="desk", owner_id="attacker-selected-owner"),
        x_user_id="verified-owner", x_service_auth="audit-test-secret",
    ))
    organization = next(call for call in calls if call[1] == "organizations")
    membership = next(call for call in calls if call[1] == "organization_members")
    assert organization[2]["payload"]["owner_id"] == "verified-owner"
    assert membership[2]["payload"]["user_id"] == "verified-owner"


def test_org_create_compensates_when_membership_fails(monkeypatch):
    calls = []

    async def request(method, table, **kwargs):
        calls.append((method, table, kwargs))
        if table == "organizations" and method == "POST":
            return [{"id": "orphan-org"}]
        if table == "organization_members":
            from fastapi import HTTPException
            raise HTTPException(status_code=503, detail="unavailable")
        return []

    monkeypatch.setattr(team_router, "_request", request)
    with pytest.raises(Exception) as failed:
        asyncio.run(team_router.create_org(
            team_router.OrgCreate(name="Desk", slug="desk"),
            x_user_id="verified-owner", x_service_auth="audit-test-secret",
        ))
    assert failed.value.status_code == 503
    assert any(method == "DELETE" and table == "organizations" for method, table, _kwargs in calls)


def test_review_action_requires_org_membership_and_scopes_update(monkeypatch):
    calls = []

    async def request(method, table, **kwargs):
        calls.append((method, table, kwargs))
        if table == "strategy_reviews" and method == "GET":
            return [{"id": "review-1", "org_id": "victim-org", "strategy_id": "strategy-1"}]
        return []

    monkeypatch.setattr(team_router, "_request", request)
    with pytest.raises(Exception) as denied:
        asyncio.run(team_router.approve_review(
            "review-1", team_router.ReviewAction(reviewer_id="spoofed-reviewer"),
            x_user_id="attacker", x_service_auth="audit-test-secret",
        ))
    assert denied.value.status_code == 403
    assert not any(method == "PATCH" for method, _table, _kwargs in calls)


def test_factor_body_and_query_identity_cannot_override_header(monkeypatch):
    calls = []

    async def get(table, params):
        calls.append((table, params))
        return [{
            "strategy_id": "strategy-1", "user_id": "verified-user",
            "market_beta": 1.0, "momentum_loading": 0.5,
            "mean_reversion_loading": 0.2, "volatility_loading": -0.1,
        }]

    monkeypatch.setattr(factor_router, "_get", get)
    asyncio.run(factor_router.decompose_returns(
        factor_router.DecomposeRequest(strategy_id="strategy-1", user_id="victim"),
        x_user_id="verified-user", x_service_auth="audit-test-secret",
    ))
    asyncio.run(factor_router.get_exposures(
        "strategy-1", x_user_id="verified-user", x_service_auth="audit-test-secret",
    ))
    for _table, params in calls:
        assert params["user_id"] == "eq.verified-user"
        assert "victim" not in str(params)


def test_tca_ingest_overrides_identity_and_requires_persisted_row(monkeypatch):
    calls = []

    async def request(method, **kwargs):
        calls.append((method, kwargs))
        return [{"id": "persisted-fill", **kwargs["payload"]}]

    monkeypatch.setattr(tca_router, "_request", request)
    result = asyncio.run(tca_router.ingest_fill(
        tca_router.TCAFillIngest(
            user_id="victim", strategy_id="strategy-1", broker_name="ZERODHA",
            order_id="order-1", symbol="NIFTY", transaction_type="BUY", quantity=1,
            arrival_price=100.0, fill_price=100.1,
        ),
        x_user_id="verified-user", x_service_auth="audit-test-secret",
    ))
    assert result["success"] is True
    assert calls[0][1]["payload"]["user_id"] == "verified-user"
    assert result["data"]["slippage_bps"] == 10.0

    async def not_persisted(_method, **_kwargs):
        return []

    monkeypatch.setattr(tca_router, "_request", not_persisted)
    with pytest.raises(Exception) as failed:
        asyncio.run(tca_router.ingest_fill(
            tca_router.TCAFillIngest(
                strategy_id="strategy-1", broker_name="ZERODHA", order_id="order-2",
                symbol="NIFTY", transaction_type="SELL", quantity=1,
                arrival_price=100.0, fill_price=99.9,
            ),
            x_user_id="verified-user", x_service_auth="audit-test-secret",
        ))
    assert failed.value.status_code == 503


def test_tca_all_reads_scope_owner_and_fail_closed(monkeypatch):
    calls = []

    async def request(_method, **kwargs):
        calls.append(kwargs["params"])
        if kwargs.get("return_response"):
            return [], SimpleNamespace(headers={"content-range": "0-0/0"})
        return []

    monkeypatch.setattr(tca_router, "_request", request)
    app = FastAPI()
    app.include_router(tca_router.router)
    client = TestClient(app)
    client.get("/api/v1/tca/fills?user_id=victim", headers=auth_headers())
    client.get("/api/v1/tca/summary?user_id=victim", headers=auth_headers())
    client.get("/api/v1/tca/broker-ranking?user_id=victim", headers=auth_headers())
    client.get("/api/v1/tca/cost-breakdown?user_id=victim", headers=auth_headers())
    client.get("/api/v1/tca/comparison?strategy_id=strategy-1&user_id=victim", headers=auth_headers())
    assert len(calls) == 5
    for params in calls:
        assert params["user_id"] == "eq.verified-user"
        assert "victim" not in str(params)

    async def query_failure(_method, **_kwargs):
        from fastapi import HTTPException
        raise HTTPException(status_code=503, detail="query failed")

    monkeypatch.setattr(tca_router, "_request", query_failure)
    with pytest.raises(Exception) as failed:
        asyncio.run(tca_router.get_summary(x_user_id="verified-user", x_service_auth="audit-test-secret"))
    assert failed.value.status_code == 503


def test_marketplace_mutations_override_ids_and_clear_verification(monkeypatch):
    calls = []

    async def request(method, table, **kwargs):
        calls.append((method, table, kwargs))
        if table == "marketplace_listings" and method == "GET":
            return [{"id": "listing-1"}]
        return [{"id": "persisted-record", **(kwargs.get("payload") or {})}]

    monkeypatch.setattr(marketplace_router, "_request", request)
    published = asyncio.run(marketplace_router.publish_strategy(
        marketplace_router.PublishRequest(
            publisher_id="victim", strategy_id="strategy-1", strategy_name="Persisted strategy",
        ),
        x_user_id="verified-user", x_service_auth="audit-test-secret",
    ))
    asyncio.run(marketplace_router.subscribe_to_listing(
        marketplace_router.SubscribeRequest(subscriber_id="victim", listing_id="listing-1"),
        x_user_id="verified-user", x_service_auth="audit-test-secret",
    ))
    publish = next(call for call in calls if call[1] == "marketplace_listings" and call[0] == "POST")
    subscribe = next(call for call in calls if call[1] == "marketplace_subscriptions")
    assert publish[2]["payload"]["publisher_id"] == "verified-user"
    assert publish[2]["payload"]["verification_status"] == "PENDING"
    assert publish[2]["payload"]["verification_hash"] is None
    assert publish[2]["payload"]["verification_broker"] is None
    assert subscribe[2]["payload"]["subscriber_id"] == "verified-user"
    assert published["listing"]["verification_status"] == "UNVERIFIED"


def test_marketplace_subscription_list_uses_header_owner(monkeypatch):
    params_seen = []

    async def request(_method, _table, **kwargs):
        params_seen.append(kwargs["params"])
        return []

    monkeypatch.setattr(marketplace_router, "_request", request)
    app = FastAPI()
    app.include_router(marketplace_router.router)
    response = TestClient(app).get("/api/v1/marketplace/subscriptions?user_id=victim", headers=auth_headers())
    assert response.status_code == 200
    assert params_seen[0]["subscriber_id"] == "eq.verified-user"
    assert "victim" not in str(params_seen[0])
