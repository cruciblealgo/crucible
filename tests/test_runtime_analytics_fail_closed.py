"""Focused regression tests for analytics that must not invent observations."""

import asyncio
import importlib.util
import sys
from pathlib import Path
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException

ROOT = Path(__file__).resolve().parents[1]


def load(name, relative, path=None):
    spec = importlib.util.spec_from_file_location(name, ROOT / relative)
    module = importlib.util.module_from_spec(spec)
    previous = dict(sys.modules)
    if path:
        sys.path.insert(0, str(path))
    try:
        spec.loader.exec_module(module)
    finally:
        if path:
            sys.path.remove(str(path))
        # Keep imports isolated; do not overwrite modules used by other suites.
        for module_name in list(sys.modules):
            if module_name not in previous:
                del sys.modules[module_name]
        sys.modules.update(previous)
        sys.modules[name] = module
    return module


def test_allocator_correlation_rejects_missing_histories():
    allocator = load("analytics_allocator", "backend/routers/allocator.py")
    slots = [{"strategy_id": "one", "annualized_return_pct": 20, "volatility_pct": 10}]
    try:
        allocator._observed_returns_frame(slots)
        assert False, "Missing observations must not be replaced by random returns"
    except HTTPException as error:
        assert error.status_code == 503


def test_allocator_rebalance_does_not_mutate_portfolio():
    allocator = load("analytics_allocator_rebalance", "backend/routers/allocator.py")
    original = {"portfolios": [{"id": "portfolio", "total_capital": 1000, "slots": []}], "rebalance_logs": []}
    with patch.object(allocator, "load_data", return_value=original), patch.object(allocator, "save_data") as save:
        try:
            asyncio.run(allocator.execute_rebalance("portfolio", {}))
            assert False, "Allocator cannot report execution without a broker action"
        except HTTPException as error:
            assert error.status_code == 501
        else:
            raise AssertionError("Allocator cannot report execution without a broker action")
        save.assert_not_called()


def test_factor_endpoint_requires_observed_series():
    factors = load("analytics_factors", "backend/routers/factors.py")
    try:
        asyncio.run(factors.decompose_factors({"strategy_id": "one"}))
        assert False, "A strategy ID alone is not factor-analysis evidence"
    except HTTPException as error:
        assert error.status_code == 422


def test_factor_endpoint_computes_from_supplied_series():
    factors = load("analytics_factors_real", "backend/routers/factors.py")
    market = [-0.02, -0.01, 0.005, 0.01, 0.02, -0.005, 0.015, 0.0, 0.008, -0.012, 0.011, 0.004]
    response = asyncio.run(factors.decompose_factors({
        "strategy_id": "one",
        "returns": [value * 1.5 for value in market],
        "factors": {"market": market},
    }))
    decomposition = response["decomposition"]
    assert abs(decomposition["betas"]["market"] - 1.5) < 1e-9
    assert abs(decomposition["r_squared"] - 1) < 1e-9
    assert decomposition["observations"] == len(market)


def test_factor_what_if_requires_actual_betas():
    factors = load("analytics_factors_what_if", "backend/routers/factors.py")
    try:
        asyncio.run(factors.run_sensitivity_what_if({"strategy_id": "one", "scenario": {"market": -0.05}}))
        assert False, "Catalog betas must not be fabricated"
    except HTTPException as error:
        assert error.status_code == 422


def test_marketplace_verification_needs_evidence():
    marketplace = load("analytics_marketplace", "services/backtest-runner/marketplace_router.py")
    listing = {"verification_status": "VERIFIED", "verification_hash": "supplied", "verified_since": "2026-01-01"}
    unverified = marketplace._public_listing(listing, False)
    assert unverified["verification_status"] == "UNVERIFIED"
    assert unverified["verified_since"] is None
    assert marketplace._public_listing(listing, True)["verification_status"] == "VERIFIED"


def test_team_without_persisted_org_returns_no_demo_org():
    team = load("analytics_team", "services/backtest-runner/team_router.py")
    team.SERVICE_SECRET = "offline-test-secret"
    with patch.object(team, "_request", new=AsyncMock(return_value=[])):
        assert asyncio.run(team.get_org("user", "offline-test-secret"))["org"] is None


def test_team_invitation_fails_instead_of_faking_delivery():
    team = load("analytics_team_invite", "services/backtest-runner/team_router.py")
    team.SERVICE_SECRET = "offline-test-secret"
    with patch.object(team, "_membership", new=AsyncMock(return_value={"role": "OWNER"})):
        try:
            asyncio.run(team.invite_member(
                team.InviteMember(org_id="org", email="person@example.test", invited_by="user"),
                "user", "offline-test-secret",
            ))
        except HTTPException as error:
            assert error.status_code == 501
        else:
            raise AssertionError("An invitation ID is not proof of delivery")
