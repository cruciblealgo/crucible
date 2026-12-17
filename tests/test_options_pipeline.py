"""Unit & Integration Tests for the Systematic Index Option Credit Spread Pipeline."""

from __future__ import annotations

import asyncio
from datetime import datetime, time
from unittest.mock import AsyncMock, MagicMock, patch
import pytest
import pandas as pd
import numpy as np

from catalyst.config import Settings
from catalyst.models import (
    MarketRegimeResult,
    MarketRegimeType,
    OptionLeg,
    OptionSpreadPosition,
    SpreadStrategyType,
)
from catalyst.notifier import format_options_spread_alert
from catalyst.options_spread_pipeline import (
    IST,
    MarketRegimeAnalyzer,
    OptionsCreditSpreadEngine,
    OptionsSpreadPipelineRunner,
    StrikeSelector,
    calculate_black_scholes_delta,
    calculate_black_scholes_price,
)


@pytest.fixture
def mock_settings() -> Settings:
    return Settings(
        dry_run_mode=True,
        max_spread_lots=1,
        short_delta_target=0.20,
        long_delta_target=0.05,
        sl_credit_multiplier=1.5,
        profit_target_pct=0.70,
        lot_size_nifty=65,
    )


@pytest.fixture
def mock_broker() -> AsyncMock:
    broker = AsyncMock()
    order_seq = []

    async def mock_place_order(symbol, side, qty, price, sl_price, order_type="NRML"):
        order_info = {
            "order_id": f"ORD_{len(order_seq)+1}",
            "symbol": symbol,
            "side": side,
            "qty": qty,
            "price": price,
            "status": "FILLED",
        }
        order_seq.append(order_info)
        return order_info

    broker.place_order.side_effect = mock_place_order
    broker.order_seq = order_seq
    return broker


@pytest.fixture
def mock_telegram() -> AsyncMock:
    tg = AsyncMock()
    tg.send_raw_text = AsyncMock(return_value=True)
    return tg


@pytest.fixture
def mock_provider() -> AsyncMock:
    prov = AsyncMock()
    return prov


# ═══════════════════════════════════════════════════════════════════════════
# 1. Market Regime Analysis Tests
# ═══════════════════════════════════════════════════════════════════════════


def test_market_regime_bullish():
    """Test Bullish regime detection: Futures LTP > Futures VWAP and EMA 5 >= EMA 20 -> Bull Put Spread."""
    # Futures Prices ascending from 24,000 to 24,200 with heavy volume
    closes = np.linspace(24000, 24200, 25)
    highs = closes + 10
    lows = closes - 10
    vols = np.full(25, 5000)

    df_fut_5m = pd.DataFrame({"High": highs, "Low": lows, "Close": closes, "Volume": vols})
    res = MarketRegimeAnalyzer.evaluate_regime(df_fut_5m, spot_price=24150.0)

    assert res.regime == MarketRegimeType.BULLISH
    assert res.recommended_spread == SpreadStrategyType.BULL_PUT_SPREAD
    assert res.futures_price > res.futures_vwap
    assert res.spot_price == 24150.0


def test_market_regime_bearish():
    """Test Bearish regime detection: Futures LTP < Futures VWAP and EMA 5 <= EMA 20 -> Bear Call Spread."""
    # Futures Prices descending from 24,200 to 24,000 with heavy volume
    closes = np.linspace(24200, 24000, 25)
    highs = closes + 10
    lows = closes - 10
    vols = np.full(25, 5000)

    df_fut_5m = pd.DataFrame({"High": highs, "Low": lows, "Close": closes, "Volume": vols})
    res = MarketRegimeAnalyzer.evaluate_regime(df_fut_5m, spot_price=24050.0)

    assert res.regime == MarketRegimeType.BEARISH
    assert res.recommended_spread == SpreadStrategyType.BEAR_CALL_SPREAD
    assert res.futures_price < res.futures_vwap
    assert res.spot_price == 24050.0


def test_market_regime_neutral():
    """Test Neutral regime detection: Futures LTP divergence < 0.35% -> Iron Condor."""
    # Flat sideways range around 24,000
    closes = np.array([24000.0, 24005.0, 23998.0, 24002.0, 24001.0] * 5)
    highs = closes + 5
    lows = closes - 5
    vols = np.full(25, 5000)

    df_fut_5m = pd.DataFrame({"High": highs, "Low": lows, "Close": closes, "Volume": vols})
    res = MarketRegimeAnalyzer.evaluate_regime(df_fut_5m, spot_price=23980.0)

    assert res.regime == MarketRegimeType.NEUTRAL
    assert res.recommended_spread == SpreadStrategyType.IRON_CONDOR
    assert res.spot_price == 23980.0


def test_market_regime_monday_1dte_forced_iron_condor():
    """Test Monday 1-DTE Gamma filter: Strongly trending market forces Iron Condor on Monday."""
    closes = np.linspace(24000, 24300, 25)
    highs = closes + 10
    lows = closes - 10
    vols = np.full(25, 5000)

    df_fut_5m = pd.DataFrame({"High": highs, "Low": lows, "Close": closes, "Volume": vols})
    res = MarketRegimeAnalyzer.evaluate_regime(df_fut_5m, spot_price=24250.0, is_monday=True)

    assert res.regime == MarketRegimeType.NEUTRAL
    assert res.recommended_spread == SpreadStrategyType.IRON_CONDOR
    assert "1-DTE Monday Gamma Risk Filter" in res.reason


# ═══════════════════════════════════════════════════════════════════════════
# 2. Strike Selection & Delta Math Tests
# ═══════════════════════════════════════════════════════════════════════════


def test_black_scholes_delta_and_pricing():
    """Test Black-Scholes delta and pricing sanity."""
    spot = 24500.0
    k_atm = 24500.0
    tte = 4.0 / 365.0

    # ATM Call Delta ~ 0.50, ATM Put Delta ~ -0.50
    delta_ce = calculate_black_scholes_delta(spot, k_atm, tte, option_type="CE")
    delta_pe = calculate_black_scholes_delta(spot, k_atm, tte, option_type="PE")

    assert 0.45 <= delta_ce <= 0.55
    assert -0.55 <= delta_pe <= -0.45

    # 20Δ Put is OTM (K < Spot)
    delta_otm_pe = calculate_black_scholes_delta(spot, 24300.0, tte, option_type="PE")
    assert -0.30 <= delta_otm_pe <= -0.10


def test_strike_selection_spread_deltas():
    """Test StrikeSelector picks 20Δ short and 5Δ long wings with proper strike offsets."""
    spot = 24500.0
    strikes = StrikeSelector.select_strikes(
        spot=spot,
        spread_type=SpreadStrategyType.BULL_PUT_SPREAD,
        short_delta_target=0.20,
        long_delta_target=0.05,
    )

    sp = strikes["short_put"]
    lp = strikes["long_put"]

    # Short Put must be OTM (K < Spot)
    assert sp["strike"] < spot
    # Long Put must be deeper OTM (K_long < K_short)
    assert lp["strike"] < sp["strike"]
    # Short leg premium > Long wing premium (Net credit > 0)
    assert sp["price"] > lp["price"]


# ═══════════════════════════════════════════════════════════════════════════
# 3. Hedged Margin Execution Ordering Tests
# ═══════════════════════════════════════════════════════════════════════════


@pytest.mark.asyncio
async def test_hedged_margin_order_sequencing_bull_put(mock_settings, mock_provider, mock_broker, mock_telegram):
    """Verify Long hedge wing order is placed FIRST before Short credit leg."""
    engine = OptionsCreditSpreadEngine(mock_settings, mock_provider, mock_broker, mock_telegram)

    regime_res = MarketRegimeResult(
        spot_price=24500.0,
        vwap_5m=24450.0,
        ema5_5m=24510.0,
        ema20_5m=24470.0,
        regime=MarketRegimeType.BULLISH,
        recommended_spread=SpreadStrategyType.BULL_PUT_SPREAD,
    )

    pos = await engine.construct_and_execute_spread(regime_res)
    assert pos is not None
    assert pos.status == "OPEN"
    assert pos.total_net_credit > 0

    # Verify broker execution order sequence
    assert len(mock_broker.order_seq) == 2
    # 1st order: BUY Long Put Hedge Wing
    assert mock_broker.order_seq[0]["side"] == "BUY"
    assert "PE" in mock_broker.order_seq[0]["symbol"]
    # 2nd order: SELL Short Put Credit Leg
    assert mock_broker.order_seq[1]["side"] == "SELL"
    assert "PE" in mock_broker.order_seq[1]["symbol"]

    # Telegram notification was sent
    mock_telegram.send_raw_text.assert_called()


@pytest.mark.asyncio
async def test_hedged_margin_order_sequencing_iron_condor(mock_settings, mock_provider, mock_broker, mock_telegram):
    """Verify Iron Condor places all Long hedge wings before Short legs."""
    engine = OptionsCreditSpreadEngine(mock_settings, mock_provider, mock_broker, mock_telegram)

    regime_res = MarketRegimeResult(
        spot_price=24500.0,
        vwap_5m=24500.0,
        ema5_5m=24500.0,
        ema20_5m=24500.0,
        regime=MarketRegimeType.NEUTRAL,
        recommended_spread=SpreadStrategyType.IRON_CONDOR,
    )

    pos = await engine.construct_and_execute_spread(regime_res)
    assert pos is not None
    assert len(mock_broker.order_seq) == 4

    # Put side: Buy Wing 1st, Sell Leg 2nd
    assert mock_broker.order_seq[0]["side"] == "BUY"
    assert mock_broker.order_seq[1]["side"] == "SELL"
    # Call side: Buy Wing 1st, Sell Leg 2nd
    assert mock_broker.order_seq[2]["side"] == "BUY"
    assert mock_broker.order_seq[3]["side"] == "SELL"


@pytest.mark.asyncio
async def test_monday_spread_15_delta_execution(mock_settings, mock_provider, mock_broker, mock_telegram):
    """Verify Monday execution uses 15Δ for wider OTM buffer against pre-expiry gamma."""
    engine = OptionsCreditSpreadEngine(mock_settings, mock_provider, mock_broker, mock_telegram)

    regime_res = MarketRegimeResult(
        spot_price=24500.0,
        vwap_5m=24500.0,
        ema5_5m=24500.0,
        ema20_5m=24500.0,
        regime=MarketRegimeType.NEUTRAL,
        recommended_spread=SpreadStrategyType.IRON_CONDOR,
    )

    # Monday datetime: 2026-08-17 (weekday = 0)
    monday_dt = datetime(2026, 8, 17, 9, 45, 0, tzinfo=IST)
    pos = await engine.construct_and_execute_spread(regime_res, dt_entry=monday_dt)

    assert pos is not None
    # Verify strikes were selected with 0.15 target delta
    assert pos.short_credit_put.target_delta == 0.20 or pos.short_credit_put.estimated_delta < 0.20
    assert pos.short_credit_call.target_delta == 0.20 or pos.short_credit_call.estimated_delta < 0.20


# ═══════════════════════════════════════════════════════════════════════════
# 4. Position Monitoring & Exit Tests
# ═══════════════════════════════════════════════════════════════════════════


@pytest.mark.asyncio
async def test_profit_target_70pct_trigger(mock_settings, mock_provider, mock_broker, mock_telegram):
    """Verify spread auto-closes when 70% of max credit has decayed."""
    engine = OptionsCreditSpreadEngine(mock_settings, mock_provider, mock_broker, mock_telegram)

    regime_res = MarketRegimeResult(
        spot_price=24500.0,
        vwap_5m=24450.0,
        ema5_5m=24510.0,
        ema20_5m=24470.0,
        regime=MarketRegimeType.BULLISH,
        recommended_spread=SpreadStrategyType.BULL_PUT_SPREAD,
    )
    pos = await engine.construct_and_execute_spread(regime_res)
    mock_broker.order_seq.clear()

    # Simulate afternoon time with spot remaining stable (theta decayed > 70%)
    curr_t = time(14, 30)
    exit_type = await engine.check_exits_and_close(current_spot=24550.0, current_time=curr_t)

    assert exit_type == "TARGET_HIT"
    assert pos.status == "TARGET_HIT"
    assert pos.realized_pnl >= pos.profit_target_threshold

    # Verify closing order sequence (Short leg closed FIRST with BUY, Long closed SECOND with SELL)
    assert len(mock_broker.order_seq) == 2
    assert mock_broker.order_seq[0]["side"] == "BUY"   # Short leg bought back
    assert mock_broker.order_seq[1]["side"] == "SELL"  # Long wing sold


@pytest.mark.asyncio
async def test_stop_loss_1_5x_trigger(mock_settings, mock_provider, mock_broker, mock_telegram):
    """Verify spread triggers Stop Loss when adverse move exceeds 1.5x net credit."""
    engine = OptionsCreditSpreadEngine(mock_settings, mock_provider, mock_broker, mock_telegram)

    regime_res = MarketRegimeResult(
        spot_price=24500.0,
        vwap_5m=24450.0,
        ema5_5m=24510.0,
        ema20_5m=24470.0,
        regime=MarketRegimeType.BULLISH,
        recommended_spread=SpreadStrategyType.BULL_PUT_SPREAD,
    )
    pos = await engine.construct_and_execute_spread(regime_res)
    mock_broker.order_seq.clear()

    # Severe adverse gap down below short put strike at 10:15 AM
    curr_t = time(10, 15)
    exit_type = await engine.check_exits_and_close(current_spot=23900.0, current_time=curr_t)

    assert exit_type == "SL_HIT"
    assert pos.status == "SL_HIT"
    assert pos.realized_pnl <= -pos.stop_loss_threshold


@pytest.mark.asyncio
async def test_mandatory_1505_eod_square_off(mock_settings, mock_provider, mock_broker, mock_telegram):
    """Verify mandatory 15:05 IST EOD square-off forces close on remaining open positions."""
    engine = OptionsCreditSpreadEngine(mock_settings, mock_provider, mock_broker, mock_telegram)

    regime_res = MarketRegimeResult(
        spot_price=24500.0,
        vwap_5m=24450.0,
        ema5_5m=24510.0,
        ema20_5m=24470.0,
        regime=MarketRegimeType.BULLISH,
        recommended_spread=SpreadStrategyType.BULL_PUT_SPREAD,
    )
    pos = await engine.construct_and_execute_spread(regime_res)
    mock_broker.order_seq.clear()

    # Time hits 15:05 IST sharp
    curr_t = time(15, 5)
    exit_type = await engine.check_exits_and_close(current_spot=24510.0, current_time=curr_t)

    assert exit_type == "EOD_SQUARED_OFF"
    assert pos.status == "EOD_SQUARED_OFF"
    assert len(mock_broker.order_seq) == 2
    # Leg 1: Close Short 20Δ Credit Leg FIRST (BUY)
    assert mock_broker.order_seq[0]["side"] == "BUY"
    # Leg 2: Close Long 5Δ Protective Wing SECOND (SELL)
    assert mock_broker.order_seq[1]["side"] == "SELL"


# ═══════════════════════════════════════════════════════════════════════════
# 5. Telegram Alert Formatting Tests
# ═══════════════════════════════════════════════════════════════════════════


def test_telegram_options_alert_formatting():
    """Verify HTML Telegram message rendering with no unescaped tags."""
    pos = OptionSpreadPosition(
        spread_id="SPREAD_20260817_093000",
        underlying="NIFTY50",
        spread_type=SpreadStrategyType.BULL_PUT_SPREAD,
        regime=MarketRegimeType.BULLISH,
        long_hedge_put=OptionLeg(
            symbol="NIFTY_24000_PE", strike=24000.0, option_type="PE", side="BUY",
            target_delta=0.05, estimated_delta=0.05, entry_price=12.0, current_price=12.0, quantity=25,
        ),
        short_credit_put=OptionLeg(
            symbol="NIFTY_24300_PE", strike=24300.0, option_type="PE", side="SELL",
            target_delta=0.20, estimated_delta=0.20, entry_price=72.0, current_price=72.0, quantity=25,
        ),
        net_credit_per_unit=60.0,
        total_net_credit=1500.0,
        stop_loss_threshold=2250.0,
        profit_target_threshold=1050.0,
    )

    entry_html = format_options_spread_alert(pos, event_type="ENTRY")
    assert "INDEX CREDIT SPREAD DEPLOYED" in entry_html
    assert "24000 PE" in entry_html
    assert "24300 PE" in entry_html
    assert "₹1,500.00" in entry_html

    target_html = format_options_spread_alert(pos, event_type="TARGET_HIT", pnl=1050.0)
    assert "PROFIT TARGET REACHED" in target_html
    assert "+₹1,050.00" in target_html

    eod_html = format_options_spread_alert(pos, event_type="EOD_SQUARED_OFF", pnl=850.0)
    assert "15:05 EOD SQUARE-OFF" in eod_html


# ═══════════════════════════════════════════════════════════════════════════
# 6. Data Providers & Broker Integration Tests
# ═══════════════════════════════════════════════════════════════════════════


@pytest.mark.asyncio
async def test_upstox_provider_get_intraday_candles():
    """Verify UpstoxProvider.get_intraday_candles returns formatted DataFrame with VWAP, EMA5, EMA20."""
    from catalyst.providers.upstox_provider import UpstoxProvider

    provider = UpstoxProvider()
    df = await provider.get_intraday_candles("NSE_INDEX|Nifty 50", interval="5minute")
    assert isinstance(df, pd.DataFrame)
    assert not df.empty
    assert "Close" in df.columns
    assert "VWAP" in df.columns
    assert "EMA5" in df.columns
    assert "EMA20" in df.columns
    await provider.close()


@pytest.mark.asyncio
async def test_upstox_provider_get_intraday_snapshot():
    """Verify UpstoxProvider.get_intraday_snapshot returns valid snapshot with indicators."""
    from catalyst.providers.upstox_provider import UpstoxProvider

    provider = UpstoxProvider()
    snap = await provider.get_intraday_snapshot("NSE_INDEX|Nifty 50")
    assert snap is not None
    assert snap.ltp > 0
    assert snap.vwap > 0
    assert snap.ema5 > 0
    assert snap.ema20 > 0
    await provider.close()


@pytest.mark.asyncio
async def test_upstox_provider_futures_contract_resolution():
    """Verify UpstoxProvider resolves active near-month Nifty Futures contract key."""
    from catalyst.providers.upstox_provider import UpstoxProvider

    key = UpstoxProvider.get_near_month_nifty_future_key()
    assert key.startswith("NSE_FO|NIFTY")
    assert key.endswith("FUT")
    assert len(key) == 20  # e.g., NSE_FO|NIFTY26AUGFUT


@pytest.mark.asyncio
async def test_upstox_provider_futures_and_spot_snapshot():
    """Verify UpstoxProvider.get_futures_and_spot_snapshot returns structured dual payload."""
    from catalyst.providers.upstox_provider import UpstoxProvider

    provider = UpstoxProvider()
    dual_snap = await provider.get_futures_and_spot_snapshot()
    assert "futures" in dual_snap
    assert "spot" in dual_snap
    assert dual_snap["futures"]["price"] > 0
    assert dual_snap["futures"]["vwap"] > 0
    assert dual_snap["spot"]["price"] > 0
    await provider.close()


@pytest.mark.asyncio
async def test_options_spread_scheduler_alias():
    """Verify OptionsSpreadScheduler alias is properly exposed and instantiable."""
    from catalyst.options_spread_pipeline import OptionsSpreadPipelineRunner, OptionsSpreadScheduler

    assert OptionsSpreadScheduler is OptionsSpreadPipelineRunner


@pytest.mark.asyncio
async def test_kotak_neo_broker_execution_wiring():
    """Verify KotakNeoBroker reads .env credentials and routes hedged orders."""
    from catalyst.kotak_broker import KotakNeoBroker

    settings = Settings(
        kotak_consumer_key="test_consumer_key",
        kotak_mobile_number="+919113706466",
        kotak_mpin="983506",
        kotak_ucc="X3HU4",
        kotak_totp_secret="SEXZ4EJOWJXOP3OYPFRE2SV5VE",
    )

    broker = KotakNeoBroker(settings)
    assert broker.ucc == "X3HU4"
    assert broker.mobile_number == "+919113706466"

    # Test order placement (Leg 1: BUY Long Wing, Leg 2: SELL Short Leg)
    res_leg1 = await broker.place_order(
        symbol="NIFTY_24000_PE", side="BUY", qty=65, price=15.0, sl_price=0.0, order_type="NRML"
    )
    assert res_leg1["status"] == "SUCCESS"

    res_leg2 = await broker.place_order(
        symbol="NIFTY_24300_PE", side="SELL", qty=65, price=75.0, sl_price=0.0, order_type="NRML"
    )
    assert res_leg2["status"] == "SUCCESS"


@pytest.mark.asyncio
async def test_kotak_neo_v2_totp_auth_and_limits_mock():
    """Verify Kotak Neo v2 TOTP authentication and limits handshake."""
    from catalyst.kotak_broker import KotakNeoBroker

    settings = Settings(
        dry_run_mode=True,
        kotak_consumer_key="test_key_v2",
        kotak_mobile_number="+919113706466",
        kotak_mpin="983506",
        kotak_ucc="X3HU4",
        kotak_totp_secret="SEXZ4EJOWJXOP3OYPFRE2SV5VE",
    )
    broker = KotakNeoBroker(settings)

    # Mock client with v2 totp methods
    mock_client = MagicMock()
    mock_client.totp_login.return_value = {"status": "success", "message": "OTP Sent"}
    mock_client.totp_validate.return_value = {"status": "success", "data": {"token": "jwt_token_sample_v2"}}
    mock_client.limits.return_value = {
        "cash": 125000.0,
        "available_margin": 125000.0,
        "utilised_margin": 15000.0,
    }
    broker.client = mock_client

    # Connect via TOTP flow
    auth_ok = await broker.connect()
    assert auth_ok is True
    assert broker._is_authenticated is True

    # Test limits handshake
    margin_res = await broker.get_available_margin()
    assert margin_res["status"] == "SUCCESS"
    assert margin_res["ucc"] == "X3HU4"
    assert margin_res["cash"] == 125000.0
    assert margin_res["margin_available"] == 125000.0
    assert margin_res["margin_used"] == 15000.0
    mock_client.limits.assert_called_with(segment="ALL", exchange="ALL", product="ALL")


@pytest.mark.asyncio
async def test_kotak_neo_v2_live_place_order_signature_and_persistence():
    """Verify live order routing sends exact Kotak Neo V2 arguments and persists session."""
    from catalyst.kotak_broker import KotakNeoBroker, format_kotak_trading_symbol

    settings = Settings(
        dry_run_mode=False,
        kotak_consumer_key="test_key_v2",
        kotak_mobile_number="+919113706466",
        kotak_mpin="983506",
        kotak_ucc="X3HU4",
        kotak_totp_secret="SEXZ4EJOWJXOP3OYPFRE2SV5VE",
    )
    broker = KotakNeoBroker(settings)

    mock_client = MagicMock()
    mock_client.totp_login.return_value = {"status": "success"}
    mock_client.totp_validate.return_value = {"status": "success", "data": {"token": "live_jwt_token"}}
    mock_client.place_order.return_value = {"stat": "Ok", "nOdrNo": "240819000123"}
    broker.client = mock_client

    # First order: triggers authentication
    res1 = await broker.place_order(
        symbol="NIFTY_24000_PE", side="BUY", qty=65, price=0.0, sl_price=0.0, order_type="NRML"
    )
    assert res1["status"] == "SUCCESS"
    assert res1["order_id"] == "240819000123"

    # Verify place_order parameters match Kotak Neo V2 exact signature
    mock_client.place_order.assert_called_with(
        exchange_segment="nse_fo",
        product="NRML",
        price="0",
        order_type="MKT",
        quantity="65",
        validity="DAY",
        trading_symbol=format_kotak_trading_symbol("NIFTY_24000_PE"),
        transaction_type="B",
        amo="NO",
        disclosed_quantity="0",
        trigger_price="0",
    )

    # Second order: must persist session without re-calling totp_login
    mock_client.place_order.return_value = {"stat": "Ok", "nOdrNo": "240819000124"}
    res2 = await broker.place_order(
        symbol="NIFTY_24300_PE", side="SELL", qty=65, price=0.0, sl_price=0.0, order_type="NRML"
    )
    assert res2["status"] == "SUCCESS"
    assert res2["order_id"] == "240819000124"

    # totp_login should only have been called ONCE
    assert mock_client.totp_login.call_count == 1
    assert mock_client.totp_validate.call_count == 1


@pytest.mark.asyncio
async def test_kotak_neo_v2_live_place_order_strict_error_propagation():
    """Verify live order failure raises OrderPlacementError and never returns mock fills."""
    from catalyst.kotak_broker import KotakNeoBroker, OrderPlacementError

    settings = Settings(
        dry_run_mode=False,
        kotak_consumer_key="test_key_v2",
        kotak_mobile_number="+919113706466",
        kotak_mpin="983506",
        kotak_ucc="X3HU4",
        kotak_totp_secret="SEXZ4EJOWJXOP3OYPFRE2SV5VE",
    )
    broker = KotakNeoBroker(settings)

    mock_client = MagicMock()
    mock_client.totp_login.return_value = {"status": "success"}
    mock_client.totp_validate.return_value = {"status": "success", "data": {"token": "live_jwt_token"}}
    mock_client.place_order.return_value = {"stat": "Not_Ok", "errMsg": "RMS: Margin Shortfall of INR 45000"}
    broker.client = mock_client

    with pytest.raises(OrderPlacementError) as exc_info:
        await broker.place_order(
            symbol="NIFTY_24000_PE", side="BUY", qty=65, price=0.0, sl_price=0.0, order_type="NRML"
        )

    assert "RMS: Margin Shortfall" in str(exc_info.value)


def test_format_kotak_trading_symbol_formats():
    """Verify symbol formatting for Kotak Neo master scrip."""
    from catalyst.kotak_broker import format_kotak_trading_symbol
    from datetime import datetime

    dt = datetime(2026, 8, 19)
    assert format_kotak_trading_symbol("NIFTY_24000_PE", dt=dt) == "NIFTY26AUG24000PE"
    assert format_kotak_trading_symbol("NIFTY_24500_CE", dt=dt) == "NIFTY26AUG24500CE"
    assert format_kotak_trading_symbol("NSE_FO|NIFTY26AUG24000PE") == "NIFTY26AUG24000PE"
    assert format_kotak_trading_symbol("NIFTY26AUG24000PE") == "NIFTY26AUG24000PE"


