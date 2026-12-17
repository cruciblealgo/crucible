"""US market microstructure: session calendar, statutory fees, FINRA PDT shield."""

from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal

import pytest

from backend.us_market_microstructure import (
    EARLY_CLOSE_TIME,
    ET,
    FINRA_TAF_CAP,
    FINRA_TAF_PER_SHARE,
    LARGE_CAP_SLIPPAGE,
    MID_CAP_SLIPPAGE,
    PDT_MINIMUM_EQUITY,
    PDT_SHIELD_DAY_TRADES,
    SEC_SECTION_31_RATE_PER_MILLION_CURRENT,
    SEC_SECTION_31_RATE_PER_MILLION_QUOTED,
    PatternDayTraderShield,
    apply_slippage,
    compute_friction,
    compute_round_trip_friction,
    early_close_name,
    finra_taf,
    is_early_close,
    is_nyse_holiday,
    is_regular_session,
    is_trading_day,
    iter_trading_days,
    next_trading_day,
    nyse_holiday_name,
    nyse_holidays,
    previous_trading_day,
    sec_section_31_fee,
    sec_section_31_rate_per_million,
    session_status,
    slippage_rate,
    to_eastern,
    trading_window_start,
    tz_abbrev,
)


# ═════════════════════════════════════════════════════════════════════════
# Calendar — published NYSE/NASDAQ holidays 2024-2028
# ═════════════════════════════════════════════════════════════════════════


OFFICIAL_FULL_CLOSURES = {
    2024: {
        date(2024, 1, 1): "New Year's Day",
        date(2024, 1, 15): "Martin Luther King Jr. Day",
        date(2024, 2, 19): "Presidents' Day",
        date(2024, 3, 29): "Good Friday",
        date(2024, 5, 27): "Memorial Day",
        date(2024, 6, 19): "Juneteenth",
        date(2024, 7, 4): "Independence Day",
        date(2024, 9, 2): "Labor Day",
        date(2024, 11, 28): "Thanksgiving",
        date(2024, 12, 25): "Christmas",
    },
    2025: {
        date(2025, 1, 1): "New Year's Day",
        date(2025, 1, 9): "National Day of Mourning for President Jimmy Carter",
        date(2025, 1, 20): "Martin Luther King Jr. Day",
        date(2025, 2, 17): "Presidents' Day",
        date(2025, 4, 18): "Good Friday",
        date(2025, 5, 26): "Memorial Day",
        date(2025, 6, 19): "Juneteenth",
        date(2025, 7, 4): "Independence Day",
        date(2025, 9, 1): "Labor Day",
        date(2025, 11, 27): "Thanksgiving",
        date(2025, 12, 25): "Christmas",
    },
    2026: {
        date(2026, 1, 1): "New Year's Day",
        date(2026, 1, 19): "Martin Luther King Jr. Day",
        date(2026, 2, 16): "Presidents' Day",
        date(2026, 4, 3): "Good Friday",
        date(2026, 5, 25): "Memorial Day",
        date(2026, 6, 19): "Juneteenth",
        date(2026, 7, 3): "Independence Day",  # July 4 is Saturday → Friday observed
        date(2026, 9, 7): "Labor Day",
        date(2026, 11, 26): "Thanksgiving",
        date(2026, 12, 25): "Christmas",
    },
    2027: {
        date(2027, 1, 1): "New Year's Day",
        date(2027, 1, 18): "Martin Luther King Jr. Day",
        date(2027, 2, 15): "Presidents' Day",
        date(2027, 3, 26): "Good Friday",
        date(2027, 5, 31): "Memorial Day",
        date(2027, 6, 18): "Juneteenth",  # June 19 is Saturday → Friday observed
        date(2027, 7, 5): "Independence Day",  # July 4 is Sunday → Monday observed
        date(2027, 9, 6): "Labor Day",
        date(2027, 11, 25): "Thanksgiving",
        date(2027, 12, 24): "Christmas",  # Dec 25 is Saturday → Friday observed
    },
}


class TestNyseCalendar:
    @pytest.mark.parametrize("year, expected", list(OFFICIAL_FULL_CLOSURES.items()))
    def test_matches_published_nyse_calendar(self, year, expected):
        holidays = nyse_holidays(year)
        assert expected.keys() <= holidays
        for day, name in expected.items():
            assert is_nyse_holiday(day)
            assert not is_trading_day(day)
            assert nyse_holiday_name(day) == name

    def test_new_years_saturday_2028_is_not_observed(self):
        # NYSE: Jan 1 2028 is Saturday — no Friday observance.
        assert date(2028, 1, 1).weekday() == 5
        assert not is_nyse_holiday(date(2027, 12, 31))
        assert is_trading_day(date(2027, 12, 31))
        assert date(2027, 12, 31) not in nyse_holidays(2027)
        assert date(2027, 12, 31) not in nyse_holidays(2028)

    def test_independence_day_2026_observed_friday(self):
        assert date(2026, 7, 4).weekday() == 5
        assert is_nyse_holiday(date(2026, 7, 3))
        assert nyse_holiday_name(date(2026, 7, 3)) == "Independence Day"
        assert not is_early_close(date(2026, 7, 3))

    def test_good_friday_computed_not_hardcoded_only(self):
        assert nyse_holiday_name(date(2028, 4, 14)) == "Good Friday"
        assert nyse_holiday_name(date(2029, 3, 30)) == "Good Friday"

    def test_ordinary_weekday_is_open(self):
        assert is_trading_day(date(2026, 10, 14))  # Wednesday
        assert not is_nyse_holiday(date(2026, 10, 14))

    def test_weekend_is_not_a_trading_day(self):
        assert not is_trading_day(date(2026, 10, 17))  # Saturday
        assert not is_trading_day(date(2026, 10, 18))  # Sunday

    def test_early_closes(self):
        assert is_early_close(date(2025, 7, 3))
        assert early_close_name(date(2025, 7, 3)) == "Day before Independence Day"
        assert is_early_close(date(2025, 11, 28))
        assert is_early_close(date(2026, 11, 27))
        assert is_early_close(date(2026, 12, 24))
        # 2027 Christmas observed on Dec 24 — full holiday, not early close
        assert is_nyse_holiday(date(2027, 12, 24))
        assert not is_early_close(date(2027, 12, 24))

    def test_trading_day_iteration_skips_holiday_weekend(self):
        days = list(iter_trading_days(date(2026, 7, 2), date(2026, 7, 7)))
        # Thu Jul 2, Fri Jul 3 is Independence Day observed, Sat/Sun weekend
        assert days == [date(2026, 7, 2), date(2026, 7, 6), date(2026, 7, 7)]

    def test_previous_next_trading_day_around_holiday(self):
        assert previous_trading_day(date(2026, 7, 6)) == date(2026, 7, 2)
        assert next_trading_day(date(2026, 7, 2)) == date(2026, 7, 6)

    def test_five_day_window_crosses_weekend(self):
        # Wednesday 2026-03-04 window: Thu 02-26, Fri 02-27, Mon 03-02, Tue 03-03, Wed 03-04
        assert trading_window_start(date(2026, 3, 4), 5) == date(2026, 2, 26)


# ═════════════════════════════════════════════════════════════════════════
# DST-safe 09:30–16:00 ET session
# ═════════════════════════════════════════════════════════════════════════


def _utc(year, month, day, hour, minute=0) -> datetime:
    return datetime(year, month, day, hour, minute, tzinfo=timezone.utc)


class TestSessionAndDST:
    def test_spring_forward_2026_session_is_edt(self):
        # 2026-03-08 02:00 EST → 03:00 EDT. Monday 03-09 09:30 ET = 13:30 UTC.
        open_utc = _utc(2026, 3, 9, 13, 30)
        et = to_eastern(open_utc)
        assert et.hour == 9 and et.minute == 30
        assert tz_abbrev(open_utc) == "EDT"
        assert is_regular_session(open_utc) is True
        assert is_regular_session(_utc(2026, 3, 9, 13, 29)) is False

    def test_before_spring_forward_session_is_est(self):
        # Friday 2026-03-06 still EST: 09:30 ET = 14:30 UTC.
        open_utc = _utc(2026, 3, 6, 14, 30)
        et = to_eastern(open_utc)
        assert et.hour == 9 and et.minute == 30
        assert tz_abbrev(open_utc) == "EST"
        assert is_regular_session(open_utc) is True
        assert is_regular_session(_utc(2026, 3, 6, 21, 0)) is True   # 16:00 EST
        assert is_regular_session(_utc(2026, 3, 6, 21, 1)) is False  # 16:01 EST

    def test_fall_back_2026_session_is_est(self):
        # 2026-11-01 02:00 EDT → 01:00 EST. Monday 11-02 09:30 ET = 14:30 UTC.
        open_utc = _utc(2026, 11, 2, 14, 30)
        assert tz_abbrev(open_utc) == "EST"
        assert is_regular_session(open_utc) is True
        close_utc = _utc(2026, 11, 2, 21, 0)  # 16:00 EST
        assert is_regular_session(close_utc) is True
        assert is_regular_session(_utc(2026, 11, 2, 21, 1)) is False

    def test_naive_datetime_is_treated_as_et(self):
        naive_open = datetime(2026, 6, 15, 9, 30)   # Jun 15 2026 is a Monday, EDT
        naive_pre = datetime(2026, 6, 15, 9, 29)
        naive_close = datetime(2026, 6, 15, 16, 0)
        naive_after = datetime(2026, 6, 15, 16, 1)
        assert is_regular_session(naive_open) is True
        assert is_regular_session(naive_pre) is False
        assert is_regular_session(naive_close) is True
        assert is_regular_session(naive_after) is False
        assert session_status(naive_open).timezone_name == "EDT"

    def test_holiday_session_is_closed_even_at_noon(self):
        good_friday_noon = datetime(2026, 4, 3, 12, 0, tzinfo=ET)
        status = session_status(good_friday_noon)
        assert status.is_open is False
        assert status.is_holiday is True
        assert "Good Friday" in status.reason

    def test_weekend_session_is_closed(self):
        saturday = datetime(2026, 10, 17, 12, 0, tzinfo=ET)
        status = session_status(saturday)
        assert status.is_open is False
        assert status.is_weekend is True

    def test_early_close_ends_at_1300(self):
        # Friday after Thanksgiving 2026-11-27
        before = datetime(2026, 11, 27, 12, 59, tzinfo=ET)
        bell = datetime(2026, 11, 27, 13, 0, tzinfo=ET)
        after = datetime(2026, 11, 27, 13, 1, tzinfo=ET)
        assert is_regular_session(before) is True
        assert is_regular_session(bell) is True
        assert is_regular_session(after) is False
        status = session_status(after)
        assert status.state.value == "EARLY_CLOSED"
        assert status.session_close == EARLY_CLOSE_TIME

    def test_extended_hours_window(self):
        pre = datetime(2026, 6, 15, 4, 0, tzinfo=ET)
        overnight = datetime(2026, 6, 15, 3, 59, tzinfo=ET)
        post = datetime(2026, 6, 15, 20, 0, tzinfo=ET)
        too_late = datetime(2026, 6, 15, 20, 1, tzinfo=ET)
        assert is_regular_session(pre, extended_hours=True) is True
        assert is_regular_session(overnight, extended_hours=True) is False
        assert is_regular_session(post, extended_hours=True) is True
        assert is_regular_session(too_late, extended_hours=True) is False
        # Holidays stay shut even with extended hours
        assert is_regular_session(datetime(2026, 4, 3, 10, 0, tzinfo=ET), extended_hours=True) is False


# ═════════════════════════════════════════════════════════════════════════
# FINRA TAF / SEC Section 31 / slippage
# ═════════════════════════════════════════════════════════════════════════


class TestFinraTaf:
    def test_per_share_sell(self):
        # 1_000 shares * 0.000166 = 0.166 → $0.17
        assert finra_taf(1_000, side="SELL") == 0.17

    def test_cap_at_eight_thirty(self):
        assert finra_taf(50_000, side="SELL") == 8.30
        assert finra_taf(50_001, side="SELL") == 8.30
        assert finra_taf(1_000_000, side="SELL") == float(FINRA_TAF_CAP)

    def test_buy_is_zero(self):
        assert finra_taf(50_000, side="BUY") == 0.0
        assert finra_taf(50_000, side="B") == 0.0

    def test_sub_rate_price_is_exempt(self):
        # FINRA: no TAF when execution price < per-share rate
        assert finra_taf(10_000, price=0.0001, side="SELL") == 0.0
        assert finra_taf(10_000, price=float(FINRA_TAF_PER_SHARE), side="SELL") == 1.66

    def test_zero_or_negative_qty(self):
        assert finra_taf(0, side="SELL") == 0.0
        assert finra_taf(-10, side="SELL") == 0.0


class TestSecSection31:
    def test_quoted_historical_rate_through_may_2025(self):
        assert sec_section_31_rate_per_million(date(2025, 5, 13)) == float(
            SEC_SECTION_31_RATE_PER_MILLION_QUOTED
        )
        # $1,000,000 sell @ $27.80 / million = $27.80
        assert sec_section_31_fee(1_000_000, trade_date=date(2025, 5, 13), side="SELL") == 27.80

    def test_zero_rate_window(self):
        assert sec_section_31_rate_per_million(date(2025, 5, 14)) == 0.0
        assert sec_section_31_rate_per_million(date(2026, 4, 3)) == 0.0
        assert sec_section_31_fee(5_000_000, trade_date=date(2026, 1, 15), side="SELL") == 0.0

    def test_current_fy2026_rate(self):
        assert sec_section_31_rate_per_million(date(2026, 4, 4)) == float(
            SEC_SECTION_31_RATE_PER_MILLION_CURRENT
        )
        # $50,000 principal * 20.60 / 1e6 = $1.03
        assert sec_section_31_fee(50_000, trade_date=date(2026, 10, 14), side="SELL") == 1.03

    def test_buy_is_zero(self):
        assert sec_section_31_fee(1_000_000, trade_date=date(2026, 10, 14), side="BUY") == 0.0

    def test_override_rate_matches_user_spec(self):
        # Explicit ~$27.80 / $1,000,000 formula
        assert sec_section_31_fee(
            1_000_000, side="SELL", rate_per_million=27.80
        ) == 27.80


class TestSlippageAndFriction:
    def test_large_cap_spy_nvda(self):
        assert slippage_rate("SPY") == float(LARGE_CAP_SLIPPAGE)
        assert slippage_rate("NVDA") == float(LARGE_CAP_SLIPPAGE)
        assert slippage_rate("spy") == float(LARGE_CAP_SLIPPAGE)

    def test_mid_cap_default(self):
        assert slippage_rate("XYZ") == float(MID_CAP_SLIPPAGE)
        assert slippage_rate("SOFI") == float(MID_CAP_SLIPPAGE)

    def test_market_cap_override(self):
        assert slippage_rate("XYZ", market_cap_usd=50_000_000_000) == float(LARGE_CAP_SLIPPAGE)
        assert slippage_rate("NVDA", market_cap_usd=2_000_000_000) == float(MID_CAP_SLIPPAGE)

    def test_adverse_fill(self):
        assert apply_slippage(100.0, "BUY", "SPY") == 100.01
        assert apply_slippage(100.0, "SELL", "SPY") == 99.99
        assert apply_slippage(100.0, "BUY", "MIDC") == 100.05

    def test_sell_friction_large_cap(self):
        # 100 SPY @ $500 on 2026-10-14
        # TAF = 100 * 0.000166 = 0.0166 → $0.02
        # SEC  = 50_000 * 20.60 / 1e6 = $1.03
        # slip = 50_000 * 0.0001 = $5.00
        fx = compute_friction("SPY", 100, 500.0, "SELL", trade_date=date(2026, 10, 14))
        assert fx.taf == 0.02
        assert fx.sec_section_31 == 1.03
        assert fx.slippage == 5.00
        assert fx.liquidity_tier == "large"
        assert fx.statutory_total == 1.05
        assert fx.total == 6.05
        assert fx.fill_price == pytest.approx(499.95, rel=0, abs=1e-6)

    def test_buy_friction_has_no_statutory_fees(self):
        fx = compute_friction("NVDA", 50, 200.0, "BUY", trade_date=date(2026, 10, 14))
        assert fx.taf == 0.0
        assert fx.sec_section_31 == 0.0
        assert fx.slippage == 1.00  # 10_000 * 0.0001
        assert fx.total == 1.00

    def test_mid_cap_slippage_in_breakdown(self):
        fx = compute_friction("ABCD", 100, 50.0, "SELL", trade_date=date(2024, 6, 3))
        assert fx.liquidity_tier == "mid"
        assert fx.slippage_rate == float(MID_CAP_SLIPPAGE)
        # historical $27.80 / million on $5,000 principal = $0.14
        assert fx.sec_rate_per_million == 27.80
        assert fx.sec_section_31 == 0.14

    def test_round_trip_combines_both_legs(self):
        rt = compute_round_trip_friction(
            "SPY", 100, 500.0, 510.0, trade_date=date(2026, 10, 14)
        )
        assert rt.side == "ROUND_TRIP"
        assert rt.taf == 0.02
        # sell principal 51_000 * 20.60 / 1e6 = 1.0506 → $1.05
        assert rt.sec_section_31 == 1.05
        # buy slip 50_000 * 0.0001 = 5.00; sell slip 51_000 * 0.0001 = 5.10
        assert rt.slippage == 10.10
        assert rt.total == pytest.approx(11.17, rel=0, abs=0.01)


# ═════════════════════════════════════════════════════════════════════════
# FINRA Rule 2520 / 4210 PDT shield
# ═════════════════════════════════════════════════════════════════════════


def _et(year, month, day, hour=10, minute=0) -> datetime:
    return datetime(year, month, day, hour, minute, tzinfo=ET)


class TestPatternDayTraderShield:
    def test_three_day_trades_block_the_fourth(self):
        shield = PatternDayTraderShield(account_equity=12_450.0, account_id="acct-1")
        # Week of 2026-03-02 (no holidays)
        shield.record_fill("AAPL", "BUY", 100, _et(2026, 3, 2))
        shield.record_fill("AAPL", "SELL", 100, _et(2026, 3, 2, 11))
        shield.record_fill("MSFT", "BUY", 50, _et(2026, 3, 3))
        shield.record_fill("MSFT", "SELL", 50, _et(2026, 3, 3, 14))
        shield.record_fill("NVDA", "BUY", 10, _et(2026, 3, 4))
        shield.record_fill("NVDA", "SELL", 10, _et(2026, 3, 4, 15))

        assert shield.day_trade_count(_et(2026, 3, 4)) == PDT_SHIELD_DAY_TRADES
        decision = shield.can_execute_day_trade(timestamp=_et(2026, 3, 4))
        assert decision.allowed is False
        assert not decision
        assert "25,000" in decision.warning
        assert "acct-1" in decision.warning
        assert "Rule 4210" in decision.warning
        assert "Rule 2520" in decision.warning
        assert decision.remaining == 0

    def test_equity_at_minimum_is_not_blocked(self):
        shield = PatternDayTraderShield(account_equity=PDT_MINIMUM_EQUITY)
        for offset, sym in enumerate(("AAPL", "MSFT", "NVDA", "AMZN")):
            day = date(2026, 3, 2) + timedelta(days=offset)
            ts = datetime(day.year, day.month, day.day, 10, tzinfo=ET)
            shield.record_fill(sym, "BUY", 10, ts)
            shield.record_fill(sym, "SELL", 10, ts.replace(hour=11))
        decision = shield.can_execute_day_trade(timestamp=_et(2026, 3, 5))
        assert decision.allowed is True
        assert decision.day_trade_count == 4

    def test_opening_overnight_still_allowed_at_shield(self):
        shield = PatternDayTraderShield(account_equity=10_000.0)
        for i, sym in enumerate(("AAPL", "MSFT", "NVDA")):
            ts = _et(2026, 3, 2 + i)
            shield.record_fill(sym, "BUY", 10, ts)
            shield.record_fill(sym, "SELL", 10, ts.replace(hour=15))
        # A same-day close of a fresh open would be a 4th day trade — blocked
        shield.record_fill("TSLA", "BUY", 5, _et(2026, 3, 5))
        close = shield.can_execute_day_trade("TSLA", "SELL", _et(2026, 3, 5, 14))
        assert close.allowed is False
        assert close.would_be_day_trade is True
        # Opening a *new* name is not a day trade
        open_new = shield.can_execute_day_trade("AMD", "BUY", _et(2026, 3, 5, 14))
        assert open_new.allowed is True
        assert open_new.would_be_day_trade is False

    def test_overnight_hold_is_not_a_day_trade(self):
        shield = PatternDayTraderShield(account_equity=8_000.0)
        shield.record_fill("SPY", "BUY", 100, _et(2026, 3, 2))
        shield.record_fill("SPY", "SELL", 100, _et(2026, 3, 3))
        assert shield.day_trade_count(_et(2026, 3, 3)) == 0
        assert shield.can_execute_day_trade(timestamp=_et(2026, 3, 3))

    def test_partial_close_counts_once(self):
        shield = PatternDayTraderShield(account_equity=8_000.0)
        shield.record_fill("SPY", "BUY", 200, _et(2026, 3, 2))
        first = shield.record_fill("SPY", "SELL", 50, _et(2026, 3, 2, 11))
        second = shield.record_fill("SPY", "SELL", 50, _et(2026, 3, 2, 12))
        assert first is not None
        assert second is None  # already counted on this lot
        assert shield.day_trade_count(_et(2026, 3, 2)) == 1
        assert shield.open_quantity("SPY") == 100

    def test_flatten_and_reenter_counts_two(self):
        shield = PatternDayTraderShield(account_equity=8_000.0)
        ts = _et(2026, 3, 2)
        shield.record_fill("AAPL", "BUY", 100, ts)
        shield.record_fill("AAPL", "SELL", 100, ts.replace(hour=11))
        shield.record_fill("AAPL", "BUY", 100, ts.replace(hour=12))
        shield.record_fill("AAPL", "SELL", 100, ts.replace(hour=13))
        assert shield.day_trade_count(ts) == 2

    def test_short_round_trip(self):
        shield = PatternDayTraderShield(account_equity=8_000.0)
        ts = _et(2026, 3, 2)
        shield.record_fill("TSLA", "SELL", 20, ts)       # short open
        event = shield.record_fill("TSLA", "BUY", 20, ts.replace(hour=15))  # cover
        assert event is not None
        assert shield.day_trade_count(ts) == 1
        assert shield.open_quantity("TSLA") == 0

    def test_rolling_five_business_day_expiry(self):
        shield = PatternDayTraderShield(account_equity=8_000.0)
        # Three day trades Mon/Tue/Wed
        for i, sym in enumerate(("AAPL", "MSFT", "NVDA")):
            ts = _et(2026, 3, 2 + i)
            shield.record_fill(sym, "BUY", 10, ts)
            shield.record_fill(sym, "SELL", 10, ts.replace(hour=15))
        # Still in window on Friday
        assert shield.can_execute_day_trade(timestamp=_et(2026, 3, 6)).allowed is False
        # Monday 03-09: Mon 03-02 rolls off (window = Tue 03-03 … Mon 03-09)
        assert shield.day_trade_count(_et(2026, 3, 9)) == 2
        assert shield.can_execute_day_trade(timestamp=_et(2026, 3, 9)).allowed is True

    def test_window_skips_good_friday(self):
        # Good Friday 2026-04-03. Window ending Monday 2026-04-06:
        # Mon 04-06, Thu 04-02, Wed 04-01, Tue 03-31, Mon 03-30 (skips Fri holiday + weekend)
        assert trading_window_start(date(2026, 4, 6), 5) == date(2026, 3, 30)

    def test_snapshot_roundtrip(self):
        shield = PatternDayTraderShield(account_equity=9_000.0, account_id="p1")
        shield.record_fill("NVDA", "BUY", 8, _et(2026, 3, 2))
        shield.record_fill("NVDA", "SELL", 8, _et(2026, 3, 2, 11))
        restored = PatternDayTraderShield.restore(shield.snapshot())
        assert restored.account_id == "p1"
        assert restored.equity == 9_000.0
        assert restored.day_trade_count(_et(2026, 3, 2)) == 1

    def test_set_equity_lifts_the_shield(self):
        shield = PatternDayTraderShield(account_equity=5_000.0)
        for i, sym in enumerate(("A", "B", "C")):
            ts = _et(2026, 3, 2 + i)
            shield.record_day_trade(sym, ts, 1)
        assert shield.can_execute_day_trade(timestamp=_et(2026, 3, 4)).allowed is False
        shield.set_equity(25_000.0)
        assert shield.can_execute_day_trade(timestamp=_et(2026, 3, 4)).allowed is True

    def test_utc_fill_uses_eastern_date(self):
        shield = PatternDayTraderShield(account_equity=8_000.0)
        # 2026-03-02 is EST (UTC-5): 19:00 UTC = 14:00 ET Monday.
        buy = datetime(2026, 3, 2, 19, 0, tzinfo=timezone.utc)
        sell = datetime(2026, 3, 2, 20, 0, tzinfo=timezone.utc)
        shield.record_fill("SPY", "BUY", 10, buy)
        shield.record_fill("SPY", "SELL", 10, sell)
        assert shield.day_trade_count(date(2026, 3, 2)) == 1
        # 03:30 UTC Tuesday = 22:30 ET Monday — still Monday's session date.
        late = datetime(2026, 3, 3, 3, 30, tzinfo=timezone.utc)
        assert to_eastern(late).date() == date(2026, 3, 2)
