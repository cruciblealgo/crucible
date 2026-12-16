"""
Unit Tests for CRUD Schema Validation Functions
"""

import pytest
import sys
import os

# Add services/backtest-runner to path for imports
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'services', 'backtest-runner'))

from schemas.crud_schemas import (
    validate_deployment_id,
    validate_broker_name,
    validate_symbol,
    DeploymentStatus,
    DeploymentMode,
    BrokerStatus,
    OrderSide,
    OrderType,
    RiskLimitsCreate,
    UserSettingsCreate,
    PaginationParams,
    DeploymentFilterParams,
    TradeLogFilterParams,
    StrategyFilterParams,
    DeploymentHeartbeat,
)


class TestValidationHelpers:
    """Tests for validation helper functions."""

    def test_validate_deployment_id_valid(self):
        """Test valid deployment ID validation."""
        assert validate_deployment_id("DEP-ABC123") == "DEP-ABC123"
        assert validate_deployment_id("  dep-xyz  ") == "DEP-XYZ"
        assert validate_deployment_id("deploy-123") == "DEPLOY-123"

    def test_validate_deployment_id_invalid(self):
        """Test invalid deployment ID validation."""
        with pytest.raises(ValueError):
            validate_deployment_id("")
        with pytest.raises(ValueError):
            validate_deployment_id("ab")  # Too short
        with pytest.raises(ValueError):
            validate_deployment_id(None)

    def test_validate_broker_name_valid(self):
        """Test valid broker name validation."""
        assert validate_broker_name("kotak") == "KOTAK"
        assert validate_broker_name("  UPSTOX  ") == "UPSTOX"
        assert validate_broker_name("dhan") == "DHAN"
        assert validate_broker_name("angelone") == "ANGELONE"
        assert validate_broker_name("zerodha") == "ZERODHA"

    def test_validate_broker_name_invalid(self):
        """Test invalid broker name validation."""
        with pytest.raises(ValueError):
            validate_broker_name("INVALID_BROKER")
        with pytest.raises(ValueError):
            validate_broker_name("")

    def test_validate_symbol_valid(self):
        """Test valid symbol validation."""
        assert validate_symbol("NIFTY50") == "NIFTY50"
        assert validate_symbol("  nifty  ") == "NIFTY"
        assert validate_symbol("RELIANCE.NS") == "RELIANCE"
        assert validate_symbol("^NSEI") == "NSEI"
        assert validate_symbol("BANKNIFTY") == "BANKNIFTY"

    def test_validate_symbol_invalid(self):
        """Test invalid symbol validation."""
        with pytest.raises(ValueError):
            validate_symbol("")
        with pytest.raises(ValueError):
            validate_symbol(None)


class TestEnums:
    """Tests for enum values."""

    def test_deployment_status_enum(self):
        """Test deployment status enum values."""
        assert DeploymentStatus.PENDING.value == "PENDING"
        assert DeploymentStatus.ACTIVE.value == "ACTIVE"
        assert DeploymentStatus.PAUSED.value == "PAUSED"
        assert DeploymentStatus.STOPPED.value == "STOPPED"
        assert DeploymentStatus.ERROR.value == "ERROR"
        assert DeploymentStatus.COMPLETED.value == "COMPLETED"

    def test_deployment_mode_enum(self):
        """Test deployment mode enum values."""
        assert DeploymentMode.PAPER.value == "PAPER"
        assert DeploymentMode.LIVE.value == "LIVE"
        assert DeploymentMode.BACKTEST.value == "BACKTEST"

    def test_broker_status_enum(self):
        """Test broker status enum values."""
        assert BrokerStatus.CONNECTED.value == "CONNECTED"
        assert BrokerStatus.DISCONNECTED.value == "DISCONNECTED"
        assert BrokerStatus.AUTH_FAILED.value == "AUTH_FAILED"
        assert BrokerStatus.ERROR.value == "ERROR"

    def test_order_side_enum(self):
        """Test order side enum values."""
        assert OrderSide.BUY.value == "BUY"
        assert OrderSide.SELL.value == "SELL"

    def test_order_type_enum(self):
        """Test order type enum values."""
        assert OrderType.MARKET.value == "MARKET"
        assert OrderType.LIMIT.value == "LIMIT"
        assert OrderType.SL.value == "SL"
        assert OrderType.SL_M.value == "SL-M"


class TestSchemaCreation:
    """Tests for schema model creation with defaults."""

    def test_risk_limits_create_defaults(self):
        """Test creating risk limits with defaults."""
        limits = RiskLimitsCreate(user_id="user123")
        assert limits.max_daily_loss_pct == 3.0
        assert limits.max_position_size_pct == 10.0
        assert limits.max_open_positions == 5
        assert limits.max_trades_per_day == 10
        assert limits.cooldown_after_loss_minutes == 15
        assert limits.max_drawdown_pct == 15.0
        assert limits.kill_switch_drawdown_pct == 25.0

    def test_user_settings_create_defaults(self):
        """Test creating user settings with defaults."""
        settings = UserSettingsCreate(user_id="user123")
        assert settings.email_notifications is True
        assert settings.push_notifications is True
        assert settings.telegram_notifications is False
        assert settings.trade_alerts is True
        assert settings.pnl_alerts is True
        assert settings.risk_alerts is True
        assert settings.daily_summary is True
        assert settings.weekly_report is False
        assert settings.timezone == "Asia/Kolkata"
        assert settings.theme == "dark"
        assert settings.language == "en"

    def test_pagination_params_defaults(self):
        """Test pagination params with defaults."""
        params = PaginationParams()
        assert params.page == 1
        assert params.page_size == 20
        assert params.sort_order == "desc"
        assert params.sort_by is None

    def test_pagination_params_custom(self):
        """Test pagination params with custom values."""
        params = PaginationParams(page=2, page_size=50, sort_by="created_at", sort_order="asc")
        assert params.page == 2
        assert params.page_size == 50
        assert params.sort_by == "created_at"
        assert params.sort_order == "asc"

    def test_pagination_params_invalid_page(self):
        """Test invalid page number."""
        with pytest.raises(ValueError):
            PaginationParams(page=0)  # Must be >= 1

    def test_pagination_params_invalid_page_size(self):
        """Test invalid page size."""
        with pytest.raises(ValueError):
            PaginationParams(page_size=0)  # Must be >= 1
        with pytest.raises(ValueError):
            PaginationParams(page_size=101)  # Must be <= 100

    def test_deployment_filter_params(self):
        """Test deployment filter params."""
        filters = DeploymentFilterParams(
            status=DeploymentStatus.ACTIVE,
            mode=DeploymentMode.PAPER,
            asset="NIFTY50",
            user_id="user123",
            page=1,
            page_size=10,
        )
        assert filters.status == DeploymentStatus.ACTIVE
        assert filters.mode == DeploymentMode.PAPER
        assert filters.asset == "NIFTY50"
        assert filters.user_id == "user123"

    def test_trade_log_filter_params(self):
        """Test trade log filter params."""
        filters = TradeLogFilterParams(
            strategy_id="strat123",
            symbol="NIFTY50",
            action=OrderSide.BUY,
            status="FILLED",
            execution_type="PAPER",
        )
        assert filters.strategy_id == "strat123"
        assert filters.symbol == "NIFTY50"
        assert filters.action == OrderSide.BUY
        assert filters.status == "FILLED"
        assert filters.execution_type == "PAPER"

    def test_strategy_filter_params(self):
        """Test strategy filter params."""
        filters = StrategyFilterParams(
            strategy_type="EQUITY_INTRADAY_ORB",
            symbol="NIFTY50",
            is_public=True,
            min_sharpe=1.5,
            min_cagr=15.0,
        )
        assert filters.strategy_type == "EQUITY_INTRADAY_ORB"
        assert filters.symbol == "NIFTY50"
        assert filters.is_public is True
        assert filters.min_sharpe == 1.5
        assert filters.min_cagr == 15.0


class TestDeploymentHeartbeat:
    """Tests for deployment heartbeat schema."""

    def test_deployment_heartbeat_valid(self):
        """Test valid deployment heartbeat."""
        heartbeat = DeploymentHeartbeat(
            deployment_id="DEP-ABC123",
            status=DeploymentStatus.ACTIVE,
            live_pnl=1500.0,
            unrealized_pnl=500.0,
            open_positions=2,
            current_price=19550.0,
            last_signal="BUY",
            metadata={"indicator": "EMA_CROSSOVER"},
        )
        assert heartbeat.deployment_id == "DEP-ABC123"
        assert heartbeat.status == DeploymentStatus.ACTIVE
        assert heartbeat.live_pnl == 1500.0
        assert heartbeat.metadata == {"indicator": "EMA_CROSSOVER"}

    def test_deployment_heartbeat_defaults(self):
        """Test deployment heartbeat with defaults."""
        heartbeat = DeploymentHeartbeat(
            deployment_id="DEP-ABC123",
            status=DeploymentStatus.ACTIVE,
        )
        assert heartbeat.live_pnl == 0.0
        assert heartbeat.unrealized_pnl == 0.0
        assert heartbeat.open_positions == 0
        assert heartbeat.current_price is None
        assert heartbeat.last_signal is None
        assert heartbeat.metadata == {}


if __name__ == "__main__":
    pytest.main([__file__, "-v"])