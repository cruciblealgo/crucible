"""Test suite for compiler.ibkr_codegen.

Run with:
    pytest tests/test_ibkr_codegen.py -v
"""

from __future__ import annotations

import ast as pyast
import re
import textwrap

import pytest

from compiler.ibkr_codegen import generate_ibkr_python_script


@pytest.fixture
def sample_ast() -> dict:
    """Return a representative VWAP mean-reversion strategy AST."""
    return {
        "strategy_name": "SPY_VWAP_MEAN_REVERSION",
        "symbol": "SPY",
        "exchange": "SMART",
        "currency": "USD",
        "timeframe": "5m",
        "entry_condition": "price < vwap - 1.5 * std_dev",
        "exit_condition": "price >= vwap or pnl <= -0.01",
        "position_size": 100,
        "account_type": "MARGIN",
    }


class TestValidation:
    """AST validation edge cases."""

    def test_missing_required_field_raises(self, sample_ast: dict) -> None:
        ast = {k: v for k, v in sample_ast.items() if k != "symbol"}
        with pytest.raises(ValueError, match="missing required fields"):
            generate_ibkr_python_script(ast)

    def test_unsupported_timeframe_raises(self, sample_ast: dict) -> None:
        ast = {**sample_ast, "timeframe": "9m"}
        with pytest.raises(ValueError, match="Unsupported timeframe"):
            generate_ibkr_python_script(ast)


class TestGeneratedStructure:
    """Structural guarantees of the emitted script."""

    def test_emitted_script_is_valid_python(self, sample_ast: dict) -> None:
        source = generate_ibkr_python_script(sample_ast)
        pyast.parse(source)

    def test_shebang_present(self, sample_ast: dict) -> None:
        source = generate_ibkr_python_script(sample_ast)
        assert source.startswith("#!/usr/bin/env python3")

    def test_required_imports_present(self, sample_ast: dict) -> None:
        source = generate_ibkr_python_script(sample_ast)
        assert "from ib_async import IB, Stock, MarketOrder, util" in source

    def test_connection_call_present(self, sample_ast: dict) -> None:
        source = generate_ibkr_python_script(sample_ast)
        assert 'ib.connect("127.0.0.1", 7497, clientId=1)' in source

    def test_req_mkt_data_present(self, sample_ast: dict) -> None:
        source = generate_ibkr_python_script(sample_ast)
        assert "ib.reqMktData" in source

    def test_historical_data_request_present(self, sample_ast: dict) -> None:
        source = generate_ibkr_python_script(sample_ast)
        assert "ib.reqHistoricalData" in source

    def test_signal_handlers_registered(self, sample_ast: dict) -> None:
        source = generate_ibkr_python_script(sample_ast)
        assert "signal.signal(signal.SIGINT, _handle_signal)" in source
        assert "signal.signal(signal.SIGTERM, _handle_signal)" in source

    def test_strategy_constants_embedded(self, sample_ast: dict) -> None:
        source = generate_ibkr_python_script(sample_ast)
        assert "STRATEGY_NAME: str = 'SPY_VWAP_MEAN_REVERSION'" in source
        assert "SYMBOL: str = 'SPY'" in source
        assert "EXCHANGE: str = 'SMART'" in source
        assert "CURRENCY: str = 'USD'" in source
        assert "TIMEFRAME: str = '5m'" in source
        assert "BAR_SIZE: str = '5 mins'" in source
        assert "DURATION: str = '2 D'" in source
        assert "POSITION_SIZE: int = 100" in source
        assert "ACCOUNT_TYPE: str = 'MARGIN'" in source


class TestConditionTranslation:
    """Ensure strategy conditions are translated to runtime expressions safely."""

    def test_entry_condition_translated(self, sample_ast: dict) -> None:
        source = generate_ibkr_python_script(sample_ast)
        expected = (
            "state['last_price'] < state['vwap'] - 1.5 * state['std_dev']"
        )
        assert expected in source

    def test_exit_condition_translated(self, sample_ast: dict) -> None:
        source = generate_ibkr_python_script(sample_ast)
        expected = (
            "state['last_price'] >= state['vwap'] or "
            "state['unrealized_pnl'] <= -0.01"
        )
        assert expected in source

    def test_whole_word_replacement_only(self) -> None:
        ast = {
            "strategy_name": "STD_TEST",
            "symbol": "SPY",
            "exchange": "SMART",
            "currency": "USD",
            "timeframe": "5m",
            "entry_condition": "std_deviation > std_dev",
            "exit_condition": "upper_price >= price",
            "position_size": 10,
            "account_type": "CASH",
        }
        source = generate_ibkr_python_script(ast)
        # ``std_deviation`` must NOT be partially replaced.
        assert "state['std_dev']iation" not in source
        # ``std_dev`` alone *must* be replaced.
        assert "state['std_dev']" in source
        # ``upper_price`` must stay untouched.
        assert "upper_price" in source
        assert "state['last_price']" in source


class TestDeterminism:
    """The generator must produce byte-identical output for identical input."""

    def test_output_is_deterministic(self, sample_ast: dict) -> None:
        first = generate_ibkr_python_script(sample_ast)
        second = generate_ibkr_python_script(sample_ast)
        assert first == second


class TestLintHygiene:
    """Basic static-hygiene checks on emitted source."""

    def test_no_trailing_whitespace(self, sample_ast: dict) -> None:
        source = generate_ibkr_python_script(sample_ast)
        for line in source.splitlines():
            assert not line.endswith(" "), f"Trailing whitespace: {line!r}"

    def test_no_tab_characters(self, sample_ast: dict) -> None:
        source = generate_ibkr_python_script(sample_ast)
        assert "\t" not in source

    def test_file_ends_with_single_newline(self, sample_ast: dict) -> None:
        source = generate_ibkr_python_script(sample_ast)
        assert source.endswith("\n")
        assert not source.endswith("\n\n")

    def test_indentation_consistent(self, sample_ast: dict) -> None:
        source = generate_ibkr_python_script(sample_ast)
        for line in source.splitlines():
            if line.strip():
                indent = len(line) - len(line.lstrip())
                assert indent % 4 == 0, f"Indent not a multiple of 4: {line!r}"


class TestTimeframeMappings:
    """Correct bar-size and duration strings are emitted per timeframe."""

    @pytest.mark.parametrize(
        "timeframe, bar_size, duration",
        [
            ("1m", "1 min", "1 D"),
            ("5m", "5 mins", "2 D"),
            ("15m", "15 mins", "5 D"),
            ("1h", "1 hour", "30 D"),
            ("1d", "1 day", "1 Y"),
        ],
    )
    def test_timeframe_mapping(
        self, sample_ast: dict, timeframe: str, bar_size: str, duration: str
    ) -> None:
        ast = {**sample_ast, "timeframe": timeframe}
        source = generate_ibkr_python_script(ast)
        assert f"BAR_SIZE: str = '{bar_size}'" in source
        assert f"DURATION: str = '{duration}'" in source


class TestSanitization:
    """Strategy names are converted into valid identifiers."""

    def test_strategy_name_sanitized_in_class(self) -> None:
        ast = {
            "strategy_name": "123-mean!reversion@v2",
            "symbol": "QQQ",
            "exchange": "SMART",
            "currency": "USD",
            "timeframe": "5m",
            "entry_condition": "price < vwap",
            "exit_condition": "price >= vwap",
            "position_size": 50,
            "account_type": "MARGIN",
        }
        source = generate_ibkr_python_script(ast)
        assert "STRATEGY_NAME: str = '123-mean!reversion@v2'" in source
        pyast.parse(source)


class TestDefaultValues:
    """Optional AST fields receive sensible defaults."""

    def test_defaults_for_missing_optional_fields(self) -> None:
        ast = {
            "strategy_name": "MINIMAL",
            "symbol": "SPY",
            "exchange": "SMART",
            "currency": "USD",
            "timeframe": "5m",
        }
        source = generate_ibkr_python_script(ast)
        assert "POSITION_SIZE: int = 1" in source
        assert "ACCOUNT_TYPE: str = 'MARGIN'" in source
        assert "def should_enter" in source
        assert "def should_exit" in source


def test_executable_skeleton_compiles_and_has_main(sample_ast: dict) -> None:
    """The generated script can be compiled and exposes the expected functions."""
    source = generate_ibkr_python_script(sample_ast)
    tree = pyast.parse(source)
    # Collect both FunctionDef and AsyncFunctionDef names.
    names: set[str] = set()
    for node in pyast.walk(tree):
        if isinstance(node, pyast.FunctionDef):
            names.add(node.name)
        if isinstance(node, pyast.AsyncFunctionDef):
            names.add(node.name)
    assert "main" in names
    assert "_handle_signal" in names
    assert "enter_long" in names
    assert "exit_position" in names
    assert "should_enter" in names
    assert "should_exit" in names