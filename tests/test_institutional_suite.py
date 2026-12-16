"""
tests/test_institutional_suite.py
==================================
Unit tests for Crucible Institutional Operating System:
1. Almgren-Chriss (2000) non-linear market impact modeling
2. Level-3 FIFO order book queue simulation
3. Autonomous HMM 4-regime market state classifier & Convexity Shield
4. Three-tier Maker-Checker governance state transitions
5. WORM cryptographic hash-chain audit ledger & SEBI Form B dossier
6. Synthetic Order Router (SOR) internal crossing & fractional Kelly
"""

import sys
import os
import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))

from institutional import (
    AlmgrenChrissSimulator,
    MarketImpactConfig,
    FIFOQueueSimulator,
    OrderStatus,
    HMMRegimeClassifier,
    MarketRegime,
    MakerCheckerGovernanceDesk,
    StrategyLifecycleState,
    WORMAuditLedger,
    generate_sebi_form_b_dossier,
    SyntheticOrderRouter,
    OrderCandidate,
    compute_fractional_kelly,
    slice_omnibus_mam_order,
)


class TestAlmgrenChrissMicrostructure:
    def test_market_impact_calculation(self):
        cfg = MarketImpactConfig(
            half_spread_bps=2.0,
            order_size_shares=5000,
            adv_shares_20d=2000000.0,
            annual_volatility=0.20,
            price=2000.0,
        )
        sim = AlmgrenChrissSimulator(cfg)
        res = sim.calculate_expected_slippage(order_duration_minutes=15.0)

        assert res["half_spread_bps"] == 2.0
        assert res["temporary_impact_bps"] > 0
        assert res["permanent_impact_bps"] > 0
        assert res["total_expected_slippage_bps"] > 2.0
        assert res["effective_buy_price"] > 2000.0
        assert res["effective_sell_price"] < 2000.0

    def test_optimal_trajectory_generation(self):
        cfg = MarketImpactConfig(order_size_shares=10000, price=100.0)
        sim = AlmgrenChrissSimulator(cfg)
        traj = sim.generate_optimal_trajectory(total_duration_minutes=30.0, num_intervals=6)

        assert len(traj) == 7
        assert traj[0]["twap_shares_remaining"] == 10000.0
        assert traj[-1]["twap_shares_remaining"] == 0.0


class TestFIFOQueueSimulation:
    def test_queue_priority_and_fill(self):
        sim = FIFOQueueSimulator()
        pos = sim.insert_limit_order(
            order_id="ORD-101",
            symbol="NIFTY50",
            side="BUY",
            limit_price=22000.0,
            quantity=100,
            current_depth_at_price=500,
        )
        assert pos.queue_ahead_remaining == 500

        # Print trade of 300: queue ahead reduces from 500 to 200, our order not yet filled
        res1 = sim.on_trade_print("ORD-101", 22000.0, 300)
        assert res1["filled_this_print"] == 0
        assert res1["queue_ahead_remaining"] == 200

        # Print trade of 400: exhausts remaining 200 queue ahead, fills our 100 shares!
        res2 = sim.on_trade_print("ORD-101", 22000.0, 400)
        assert res2["filled_this_print"] == 100
        assert res2["status"] == OrderStatus.FILLED.value
        assert res2["remaining"] == 0

    def test_order_amendment_penalty(self):
        sim = FIFOQueueSimulator()
        sim.insert_limit_order("ORD-102", "SPY", "BUY", 580.0, 100, 200)

        # Increasing size drops to back of queue
        amend_res = sim.amend_order_quantity("ORD-102", 200, current_market_depth_at_price=1000)
        assert amend_res["penalty_applied"] is True
        assert amend_res["new_queue_ahead"] == 1000


class TestHMMRegimeClassifier:
    def test_low_vol_classification(self):
        clf = HMMRegimeClassifier()
        res = clf.classify(vix_level=10.5, term_structure_slope=1.2)
        assert res.current_regime == MarketRegime.REGIME_1_LOW_VOL
        assert res.convexity_shield_active is False

    def test_tail_risk_spike_triggers_convexity_shield(self):
        clf = HMMRegimeClassifier()
        res = clf.classify(vix_level=26.0, term_structure_slope=-0.8)
        assert res.current_regime == MarketRegime.REGIME_4_TAIL_RISK
        assert res.convexity_shield_active is True


class TestMakerCheckerGovernance:
    def test_full_governance_lifecycle(self):
        desk = MakerCheckerGovernanceDesk()

        # Step 1: Maker stages strategy
        staged = desk.stage_strategy_as_maker(
            strategy_id="strat-01",
            strategy_name="Alpha Momentum",
            asset="NIFTY50",
            market_regime="IN_NSE_BSE",
            maker_user_id="maker-1",
            maker_user_email="maker@fund.com",
            raw_ast={"indicators": ["SMA_20", "RSI_14"]},
        )
        assert staged.state == StrategyLifecycleState.STAGED_FOR_AUDIT

        # Unauthorized live deployment attempt must fail
        with pytest.raises(PermissionError):
            desk.authorize_deployment_as_checker(
                strategy_id="strat-01",
                checker_user_id="checker-1",
                authorized_broker="DHAN",
                broker_mode="LIVE",
                allocated_capital=1000000.0,
                capital_ceiling=5000000.0,
                signature_hash="SIG-123",
            )

        # Step 2: Validator certifies risk
        certified = desk.certify_risk_as_validator(
            strategy_id="strat-01",
            validator_user_id="risk-1",
            simulated_max_dd_pct=-3.1,
            var_99_1day_pct=1.5,
            cvar_99_pct=2.1,
            max_drawdown_limit_pct=4.5,
        )
        assert certified.state == StrategyLifecycleState.RISK_CERTIFIED

        # Step 3: Checker authorizes live execution
        authorized = desk.authorize_deployment_as_checker(
            strategy_id="strat-01",
            checker_user_id="checker-1",
            authorized_broker="DHAN",
            broker_mode="LIVE",
            allocated_capital=1000000.0,
            capital_ceiling=5000000.0,
            signature_hash="SIG-123",
        )
        assert authorized.state == StrategyLifecycleState.AUTHORIZED_FOR_LIVE


class TestWORMAuditAndDossier:
    def test_worm_hash_chain_integrity(self):
        ledger = WORMAuditLedger()
        ledger.record_event("STRATEGY_COMPILED", "maker_1", "MAKER", {"code": "x=1"})
        ledger.record_event("ORDER_FILLED", "system", "SYSTEM", {"fill_price": 22000.0})

        res = ledger.verify_integrity()
        assert res["valid"] is True
        assert res["total_blocks"] == 3

    def test_sebi_form_b_dossier_generation(self):
        dossier = generate_sebi_form_b_dossier("strat-test", "Theta Engine", "BANKNIFTY")
        assert dossier["form_type"] == "SEBI_FORM_B_ALGORITHM_APPROVAL_APPLICATION"
        assert "filing_id" in dossier
        assert "2_pre_trade_risk_controls" in dossier["sections"]


class TestSyntheticOrderRouter:
    def test_internal_order_crossing(self):
        router = SyntheticOrderRouter()
        orders = [
            OrderCandidate("BOT-A", "NIFTY50", "BUY", 1000, 22000.0, "ACC1"),
            OrderCandidate("BOT-B", "NIFTY50", "SELL", 600, 22000.0, "ACC1"),
        ]
        res = router.net_strategy_orders(orders)
        rep = res["symbol_reports"][0]

        assert rep["internally_crossed_quantity"] == 600
        assert rep["net_order_dispatched_quantity"] == 400
        assert rep["net_order_dispatched_side"] == "BUY"
        assert res["aggregate_statutory_savings_inr"] > 0

    def test_fractional_kelly(self):
        kelly = compute_fractional_kelly(win_rate_p=0.60, win_loss_ratio_b=1.8, safety_fraction_c=0.35)
        assert kelly["fractional_kelly_recommended_pct"] > 0
