"""
Unit Tests for Strategy Schema Validation Functions
"""

import pytest
import sys
import os

# Add paths for imports
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'services', 'backtest-runner'))

from schemas.master_schema import (
    StrategyMasterSchema,
    StrategyMeta,
    MarketConfig,
    TimeframeConfig,
    CandleInterval,
    Exchange,
    AssetClass,
    Indicator,
    Operator,
    Condition,
    ConditionBlock,
    ExecutionLeg,
    InstrumentType,
    Action,
    StrikeMode,
    ExpiryPreference,
    OrderType,
    ValueMode,
    PositionSizing,
    TargetStopConfig,
    TrailingSLConfig,
    DailyLossLimit,
    RiskManagement,
    SupervisorLimits,
    StrategyArchetype,
)


class TestStrategyMeta:
    """Tests for StrategyMeta model."""

    def test_strategy_meta_valid(self):
        """Test creating valid strategy metadata."""
        meta = StrategyMeta(
            name="Test Strategy",
            version="1.0.0",
            author="test_user",
            description="A test strategy",
            tags=["intraday", "nifty"],
            archetype=StrategyArchetype.EQUITY_INTRADAY_ORB,
        )
        assert meta.name == "Test Strategy"
        assert meta.version == "1.0.0"
        assert meta.author == "test_user"
        assert meta.archetype == StrategyArchetype.EQUITY_INTRADAY_ORB

    def test_strategy_meta_defaults(self):
        """Test strategy metadata defaults."""
        meta = StrategyMeta(name="Test")
        assert meta.version == "1.0.0"
        assert meta.author == "anonymous"
        assert meta.description == ""
        assert meta.tags == []
        assert meta.archetype == StrategyArchetype.CUSTOM

    def test_strategy_meta_invalid_version(self):
        """Test invalid version format."""
        with pytest.raises(ValueError):
            StrategyMeta(name="Test", version="1.0")  # Must be x.y.z

    def test_strategy_meta_empty_name(self):
        """Test empty name validation."""
        with pytest.raises(ValueError):
            StrategyMeta(name="")  # min_length=1


class TestMarketConfig:
    """Tests for MarketConfig model."""

    def test_market_config_valid(self):
        """Test creating valid market config."""
        market = MarketConfig(
            exchange=Exchange.NSE,
            asset_class=AssetClass.EQUITY,
            symbols=["RELIANCE", "TCS"],
        )
        assert market.exchange == Exchange.NSE
        assert market.asset_class == AssetClass.EQUITY
        assert market.symbols == ["RELIANCE", "TCS"]

    def test_market_config_empty_symbols(self):
        """Test empty symbols validation."""
        with pytest.raises(ValueError):
            MarketConfig(
                exchange=Exchange.NSE,
                asset_class=AssetClass.EQUITY,
                symbols=[],  # min_length=1
            )


class TestTimeframeConfig:
    """Tests for TimeframeConfig model."""

    def test_timeframe_config_valid(self):
        """Test creating valid timeframe config."""
        tf = TimeframeConfig(
            candle_interval=CandleInterval.M15,
            entry_window={"start_time": "09:15", "end_time": "15:00"},
            mandatory_square_off="15:15",
        )
        assert tf.candle_interval == CandleInterval.M15
        assert tf.entry_window is not None
        assert tf.entry_window.start_time == "09:15"
        assert tf.mandatory_square_off == "15:15"

    def test_timeframe_config_no_square_off(self):
        """Test timeframe config without square-off (positional)."""
        tf = TimeframeConfig(
            candle_interval=CandleInterval.D1,
            mandatory_square_off=None,
        )
        assert tf.mandatory_square_off is None

    def test_timeframe_config_invalid_time_format(self):
        """Test invalid time format."""
        with pytest.raises(ValueError):
            TimeframeConfig(
                candle_interval=CandleInterval.M15,
                entry_window={"start_time": "9:15", "end_time": "15:00"},  # Invalid format
            )


class TestConditionModels:
    """Tests for Condition and ConditionBlock models."""

    def test_condition_valid(self):
        """Test creating valid condition."""
        cond = Condition(
            indicator=Indicator.RSI,
            params={"period": 14},
            field="value",
            operator=Operator.GREATER_THAN,
            compare_to=70,
        )
        assert cond.indicator == Indicator.RSI
        assert cond.operator == Operator.GREATER_THAN
        assert cond.compare_to == 70

    def test_condition_with_indicator_reference(self):
        """Test condition comparing to another indicator."""
        from schemas.master_schema import IndicatorReference
        
        cond = Condition(
            indicator=Indicator.EMA,
            params={"period": 20},
            field="value",
            operator=Operator.CROSSES_ABOVE,
            compare_to={
                "indicator": "EMA",
                "params": {"period": 50},
                "field": "value",
            },
        )
        # Pydantic automatically converts dict to IndicatorReference model
        assert isinstance(cond.compare_to, IndicatorReference)
        assert cond.compare_to.indicator == Indicator.EMA
        assert cond.compare_to.params == {"period": 50}

    def test_condition_block_and(self):
        """Test AND condition block."""
        block = ConditionBlock(
            logic="AND",
            conditions=[
                Condition(indicator=Indicator.RSI, params={"period": 14}, operator=Operator.GREATER_THAN, compare_to=70),
                Condition(indicator=Indicator.EMA, params={"period": 20}, operator=Operator.CROSSES_ABOVE, compare_to={"indicator": "EMA", "params": {"period": 50}}),
            ],
        )
        assert block.logic == "AND"
        assert len(block.conditions) == 2

    def test_condition_block_or(self):
        """Test OR condition block."""
        block = ConditionBlock(
            logic="OR",
            conditions=[
                Condition(indicator=Indicator.RSI, params={"period": 14}, operator=Operator.LESS_THAN, compare_to=30),
                Condition(indicator=Indicator.SUPERTREND, params={}, operator=Operator.EQUALS, compare_to="BUY"),
            ],
        )
        assert block.logic == "OR"
        assert len(block.conditions) == 2


class TestExecutionLeg:
    """Tests for ExecutionLeg model."""

    def test_execution_leg_equity(self):
        """Test creating equity execution leg."""
        leg = ExecutionLeg(
            leg_id="L1",
            instrument_type=InstrumentType.EQUITY,
            action=Action.BUY,
            margin_sequence_priority=1,
        )
        assert leg.leg_id == "L1"
        assert leg.instrument_type == InstrumentType.EQUITY
        assert leg.action == Action.BUY
        assert leg.margin_sequence_priority == 1

    def test_execution_leg_option(self):
        """Test creating option execution leg."""
        leg = ExecutionLeg(
            leg_id="L1",
            instrument_type=InstrumentType.CE,
            action=Action.SELL,
            strike_selection={"mode": StrikeMode.ATM},
            expiry_preference=ExpiryPreference.CURRENT_WEEKLY,
            lot_multiplier=1,
            margin_sequence_priority=2,
        )
        assert leg.instrument_type == InstrumentType.CE
        assert leg.strike_selection.mode == StrikeMode.ATM
        assert leg.expiry_preference == ExpiryPreference.CURRENT_WEEKLY

    def test_execution_leg_invalid_leg_id(self):
        """Test invalid leg ID format."""
        with pytest.raises(ValueError):
            ExecutionLeg(
                leg_id="1",  # Must match ^L\d+$
                instrument_type=InstrumentType.EQUITY,
                action=Action.BUY,
                margin_sequence_priority=1,
            )


class TestRiskManagement:
    """Tests for RiskManagement model."""

    def test_risk_management_valid(self):
        """Test creating valid risk management config."""
        risk = RiskManagement(
            target_profit=TargetStopConfig(mode=ValueMode.PERCENTAGE, value=2.0),
            stop_loss=TargetStopConfig(mode=ValueMode.PERCENTAGE, value=1.0),
            trailing_sl=TrailingSLConfig(mode=ValueMode.PERCENTAGE, value=0.5, activation_profit=1.0),
            max_daily_loss=DailyLossLimit(mode="PERCENTAGE", value=3.0),
            max_trades_per_day=5,
            position_sizing=PositionSizing.RISK_PERCENTAGE,
            position_size_value=2.0,
        )
        assert risk.target_profit.value == 2.0
        assert risk.stop_loss.value == 1.0
        assert risk.trailing_sl is not None
        assert risk.trailing_sl.activation_profit == 1.0
        assert risk.max_daily_loss is not None

    def test_risk_management_minimal(self):
        """Test minimal risk management config."""
        risk = RiskManagement(
            target_profit=TargetStopConfig(mode=ValueMode.PERCENTAGE, value=2.0),
            stop_loss=TargetStopConfig(mode=ValueMode.PERCENTAGE, value=1.0),
        )
        assert risk.trailing_sl is None
        assert risk.max_daily_loss is None
        assert risk.position_sizing == PositionSizing.FIXED_QTY


class TestSupervisorLimits:
    """Tests for SupervisorLimits model."""

    def test_supervisor_limits_defaults(self):
        """Test supervisor limits defaults."""
        limits = SupervisorLimits()
        assert limits.max_strategy_drawdown_pct == 15.0
        assert limits.auto_kill_switch_drawdown_pct == 25.0
        assert limits.max_open_positions == 3
        assert limits.cooldown_after_sl_minutes == 5

    def test_supervisor_limits_custom(self):
        """Test custom supervisor limits."""
        limits = SupervisorLimits(
            max_strategy_drawdown_pct=10.0,
            max_open_positions=5,
        )
        assert limits.max_strategy_drawdown_pct == 10.0
        assert limits.max_open_positions == 5

    def test_supervisor_limits_invalid_drawdown(self):
        """Test invalid drawdown percentage."""
        with pytest.raises(ValueError):
            SupervisorLimits(max_strategy_drawdown_pct=150.0)  # > 100


class TestStrategyMasterSchema:
    """Tests for StrategyMasterSchema model."""

    def test_minimal_valid_schema(self):
        """Test minimal valid strategy schema."""
        schema = StrategyMasterSchema(
            meta=StrategyMeta(name="Test Strategy"),
            market=MarketConfig(
                exchange=Exchange.NSE,
                asset_class=AssetClass.EQUITY,
                symbols=["RELIANCE"],
            ),
            timeframe=TimeframeConfig(candle_interval=CandleInterval.M15),
            entry_conditions=[
                ConditionBlock(
                    logic="AND",
                    conditions=[
                        Condition(
                            indicator=Indicator.RSI,
                            params={"period": 14},
                            operator=Operator.LESS_THAN,
                            compare_to=70,
                        ),
                    ],
                ),
            ],
            risk_management=RiskManagement(
                target_profit=TargetStopConfig(mode=ValueMode.PERCENTAGE, value=2.0),
                stop_loss=TargetStopConfig(mode=ValueMode.PERCENTAGE, value=1.0),
            ),
        )
        assert schema.meta.name == "Test Strategy"
        assert len(schema.entry_conditions) == 1
        assert len(schema.execution_legs) == 0

    def test_options_strategy_schema(self):
        """Test options strategy schema with legs."""
        schema = StrategyMasterSchema(
            meta=StrategyMeta(
                name="Nifty Straddle",
                archetype=StrategyArchetype.INDEX_OPTIONS_STRADDLE,
            ),
            market=MarketConfig(
                exchange=Exchange.NFO,
                asset_class=AssetClass.INDEX_OPTIONS,
                symbols=["NIFTY"],
            ),
            timeframe=TimeframeConfig(
                candle_interval=CandleInterval.M5,
                mandatory_square_off="15:15",
            ),
            entry_conditions=[
                ConditionBlock(
                    logic="AND",
                    conditions=[
                        Condition(
                            indicator=Indicator.PRICE,
                            params={},
                            operator=Operator.GREATER_THAN,
                            compare_to=0,  # Always true for testing
                        ),
                    ],
                ),
            ],
            execution_legs=[
                ExecutionLeg(
                    leg_id="L1",
                    instrument_type=InstrumentType.CE,
                    action=Action.BUY,
                    strike_selection={"mode": StrikeMode.ATM},
                    expiry_preference=ExpiryPreference.CURRENT_WEEKLY,
                    margin_sequence_priority=1,
                ),
                ExecutionLeg(
                    leg_id="L2",
                    instrument_type=InstrumentType.PE,
                    action=Action.BUY,
                    strike_selection={"mode": StrikeMode.ATM},
                    expiry_preference=ExpiryPreference.CURRENT_WEEKLY,
                    margin_sequence_priority=1,
                ),
            ],
            risk_management=RiskManagement(
                target_profit=TargetStopConfig(mode=ValueMode.PERCENTAGE, value=30.0),
                stop_loss=TargetStopConfig(mode=ValueMode.PERCENTAGE, value=15.0),
            ),
        )
        assert len(schema.execution_legs) == 2
        assert schema.execution_legs[0].instrument_type == InstrumentType.CE
        assert schema.execution_legs[1].instrument_type == InstrumentType.PE
        assert schema.market.asset_class == AssetClass.INDEX_OPTIONS

    def test_margin_sequencing_validation_pass(self):
        """Test margin sequencing validation passes when BUY before SELL."""
        schema = StrategyMasterSchema(
            meta=StrategyMeta(name="Test"),
            market=MarketConfig(exchange=Exchange.NFO, asset_class=AssetClass.INDEX_OPTIONS, symbols=["NIFTY"]),
            timeframe=TimeframeConfig(candle_interval=CandleInterval.M15),
            entry_conditions=[ConditionBlock(logic="AND", conditions=[Condition(indicator=Indicator.PRICE, params={}, operator=Operator.GREATER_THAN, compare_to=0)])],
            execution_legs=[
                ExecutionLeg(leg_id="L1", instrument_type=InstrumentType.CE, action=Action.BUY, margin_sequence_priority=1),
                ExecutionLeg(leg_id="L2", instrument_type=InstrumentType.PE, action=Action.BUY, margin_sequence_priority=1),
                ExecutionLeg(leg_id="L3", instrument_type=InstrumentType.CE, action=Action.SELL, margin_sequence_priority=2),
                ExecutionLeg(leg_id="L4", instrument_type=InstrumentType.PE, action=Action.SELL, margin_sequence_priority=2),
            ],
            risk_management=RiskManagement(
                target_profit=TargetStopConfig(mode=ValueMode.PERCENTAGE, value=2.0),
                stop_loss=TargetStopConfig(mode=ValueMode.PERCENTAGE, value=1.0),
            ),
        )
        assert len(schema.execution_legs) == 4

    def test_margin_sequencing_validation_fail(self):
        """Test margin sequencing validation fails when SELL before BUY."""
        with pytest.raises(ValueError, match="Margin sequencing violation"):
            StrategyMasterSchema(
                meta=StrategyMeta(name="Test"),
                market=MarketConfig(exchange=Exchange.NFO, asset_class=AssetClass.INDEX_OPTIONS, symbols=["NIFTY"]),
                timeframe=TimeframeConfig(candle_interval=CandleInterval.M15),
                entry_conditions=[ConditionBlock(logic="AND", conditions=[Condition(indicator=Indicator.PRICE, params={}, operator=Operator.GREATER_THAN, compare_to=0)])],
                execution_legs=[
                    ExecutionLeg(leg_id="L1", instrument_type=InstrumentType.CE, action=Action.SELL, margin_sequence_priority=1),  # SELL first - wrong!
                    ExecutionLeg(leg_id="L2", instrument_type=InstrumentType.CE, action=Action.BUY, margin_sequence_priority=2),
                ],
                risk_management=RiskManagement(
                    target_profit=TargetStopConfig(mode=ValueMode.PERCENTAGE, value=2.0),
                    stop_loss=TargetStopConfig(mode=ValueMode.PERCENTAGE, value=1.0),
                ),
            )

    def test_sebi_weekly_expiry_validation(self):
        """Test SEBI weekly expiry auto-correction for BankNifty."""
        schema = StrategyMasterSchema(
            meta=StrategyMeta(name="Test"),
            market=MarketConfig(exchange=Exchange.NFO, asset_class=AssetClass.INDEX_OPTIONS, symbols=["BANKNIFTY"]),
            timeframe=TimeframeConfig(candle_interval=CandleInterval.M15),
            entry_conditions=[ConditionBlock(logic="AND", conditions=[Condition(indicator=Indicator.PRICE, params={}, operator=Operator.GREATER_THAN, compare_to=0)])],
            execution_legs=[
                ExecutionLeg(
                    leg_id="L1",
                    instrument_type=InstrumentType.CE,
                    action=Action.BUY,
                    expiry_preference=ExpiryPreference.CURRENT_WEEKLY,  # Should be auto-corrected to MONTHLY
                    margin_sequence_priority=1,
                ),
            ],
            risk_management=RiskManagement(
                target_profit=TargetStopConfig(mode=ValueMode.PERCENTAGE, value=2.0),
                stop_loss=TargetStopConfig(mode=ValueMode.PERCENTAGE, value=1.0),
            ),
        )
        # BankNifty should be auto-corrected to CURRENT_MONTHLY
        assert schema.execution_legs[0].expiry_preference == ExpiryPreference.CURRENT_MONTHLY

    def test_strategy_with_extensions(self):
        """Test strategy with archetype-specific extensions."""
        schema = StrategyMasterSchema(
            meta=StrategyMeta(name="Test", archetype=StrategyArchetype.INDEX_OPTIONS_IRON_CONDOR),
            market=MarketConfig(exchange=Exchange.NFO, asset_class=AssetClass.INDEX_OPTIONS, symbols=["NIFTY"]),
            timeframe=TimeframeConfig(candle_interval=CandleInterval.M15),
            entry_conditions=[ConditionBlock(logic="AND", conditions=[Condition(indicator=Indicator.PRICE, params={}, operator=Operator.GREATER_THAN, compare_to=0)])],
            execution_legs=[
                ExecutionLeg(leg_id="L1", instrument_type=InstrumentType.CE, action=Action.BUY, margin_sequence_priority=1),
                ExecutionLeg(leg_id="L2", instrument_type=InstrumentType.CE, action=Action.SELL, margin_sequence_priority=2),
                ExecutionLeg(leg_id="L3", instrument_type=InstrumentType.PE, action=Action.SELL, margin_sequence_priority=2),
                ExecutionLeg(leg_id="L4", instrument_type=InstrumentType.PE, action=Action.BUY, margin_sequence_priority=1),
            ],
            risk_management=RiskManagement(
                target_profit=TargetStopConfig(mode=ValueMode.PERCENTAGE, value=2.0),
                stop_loss=TargetStopConfig(mode=ValueMode.PERCENTAGE, value=1.0),
            ),
            spread_structure={"type": "IRON_CONDOR", "wing_width": 100},
            wing_relief_sequencing=True,
            re_entry_rules={"enabled": True, "max_re_entries": 2},
        )
        assert schema.spread_structure["type"] == "IRON_CONDOR"
        assert schema.wing_relief_sequencing is True
        assert schema.re_entry_rules["max_re_entries"] == 2


class TestEnums:
    """Tests for enum values."""

    def test_strategy_archetypes(self):
        """Test all strategy archetypes are defined."""
        archetypes = [a.value for a in StrategyArchetype]
        assert "INDEX_OPTIONS_IRON_CONDOR" in archetypes
        assert "INDEX_OPTIONS_STRADDLE" in archetypes
        assert "EQUITY_INTRADAY_ORB" in archetypes
        assert "FUTURES_OI_LONG_BUILDUP" in archetypes
        assert "EQUITY_SWING_VCP" in archetypes

    def test_candle_intervals(self):
        """Test candle intervals."""
        intervals = [i.value for i in CandleInterval]
        assert "1m" in intervals
        assert "5m" in intervals
        assert "15m" in intervals
        assert "1d" in intervals

    def test_indicators(self):
        """Test indicators."""
        indicators = [i.value for i in Indicator]
        assert "RSI" in indicators
        assert "EMA" in indicators
        assert "MACD" in indicators
        assert "VWAP" in indicators
        assert "SUPERTREND" in indicators

    def test_operators(self):
        """Test operators."""
        operators = [o.value for o in Operator]
        assert "CROSSES_ABOVE" in operators
        assert "CROSSES_BELOW" in operators
        assert "GREATER_THAN" in operators
        assert "LESS_THAN" in operators

    def test_value_modes(self):
        """Test value modes."""
        modes = [m.value for m in ValueMode]
        assert "PERCENTAGE" in modes
        assert "POINTS" in modes
        assert "RUPEES" in modes
        assert "ATR_MULTIPLE" in modes


if __name__ == "__main__":
    pytest.main([__file__, "-v"])