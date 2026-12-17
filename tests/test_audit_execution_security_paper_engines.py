"""Offline halt-helper tests for both legacy paper-engine implementations."""

import ast
import importlib.util
from pathlib import Path
from types import SimpleNamespace


ROOT = Path(__file__).resolve().parents[1]
HELPERS = ("_trading_halt_active", "_paper_ledger_halt_active")


def _load_helpers(path):
    """Load only halt functions; never initialize credentials or engine loops."""
    tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
    selected = [
        node for node in tree.body
        if isinstance(node, (ast.Import, ast.ImportFrom))
        or (isinstance(node, ast.FunctionDef) and node.name in HELPERS)
    ]
    selected = [
        node for node in selected
        if not isinstance(node, ast.ImportFrom) or node.module != "supabase"
    ]
    module = ast.Module(body=selected, type_ignores=[])
    namespace = {}
    exec(compile(module, str(path), "exec"), namespace)
    return namespace


class _LimitQuery:
    def __init__(self, response):
        self.response = response

    def execute(self):
        if isinstance(self.response, Exception):
            raise self.response
        return SimpleNamespace(data=self.response)


class _EqQuery(_LimitQuery):
    def __init__(self, response, seen):
        super().__init__(response)
        self.seen = seen

    def limit(self, value):
        self.seen["limit"] = value
        return _LimitQuery(self.response)


class _SelectQuery(_EqQuery):
    def select(self, columns):
        self.seen["columns"] = columns
        return self

    def eq(self, column, value):
        self.seen["column"] = column
        self.seen["value"] = value
        return self


class _FakeSupabase:
    def __init__(self, response):
        self.response = response
        self.seen = {}

    def table(self, name):
        assert name == "user_risk_limits"
        self.seen["table"] = name
        response = self.response
        seen = self.seen
        return _SelectQuery(response, seen)

    def select(self, columns):
        assert columns == "blocked_symbols"
        self.seen["columns"] = columns
        return self

    def eq(self, column, value):
        self.seen["column"] = column
        self.seen["value"] = value
        return self


def test_audit_execution_security_paper_engines_halt_lookup_and_ledger_flags():
    for relative in ("paper_engine.py", "quantpulse-agent-backend/paper_engine.py"):
        namespace = _load_helpers(ROOT / relative)
        fake = _FakeSupabase([{"blocked_symbols": ["NIFTY", "*ALL_TRADING_HALTED*"]}])
        namespace["supabase"] = fake
        assert namespace["_trading_halt_active"]("owner-1") is True
        assert fake.seen["column"] == "user_id"
        assert fake.seen["value"] == "owner-1"
        assert fake.seen["columns"] == "blocked_symbols"

        fake.response = [{"blocked_symbols": ["NIFTY"]}]
        assert namespace["_trading_halt_active"]("owner-1") is False
        fake.response = []
        assert namespace["_trading_halt_active"]("owner-1") is False

        for response in (RuntimeError("offline DB unavailable"), [{"blocked_symbols": None}]):
            fake.response = response
            # A missing block list is not itself a lookup error; a database error is.
            result = None
            try:
                result = namespace["_trading_halt_active"]("owner-1")
            except RuntimeError as error:
                assert "orders blocked" in str(error)
            if isinstance(response, RuntimeError):
                assert result is None
            else:
                assert result is False

        try:
            namespace["_trading_halt_active"](None)
            raise AssertionError("missing owner must fail closed")
        except RuntimeError:
            pass

        halted_ledgers = (
            {"trading_halted": True}, {"is_halted": True}, {"kill_switch_active": True},
            {"status": "HALTED_KILL_SWITCH"}, {"status": "KILL_SWITCH"},
            {"blocked_symbols": ["*ALL_TRADING_HALTED*"]},
        )
        for ledger in halted_ledgers:
            assert namespace["_paper_ledger_halt_active"](ledger) is True
        for ledger in ({}, {"status": "ACTIVE"}, {"trading_halted": False}, {"blocked_symbols": ["NIFTY"]}):
            assert namespace["_paper_ledger_halt_active"](ledger) is False


def test_audit_execution_security_paper_engines_do_not_auto_liquidate_on_halt():
    for relative in ("paper_engine.py", "quantpulse-agent-backend/paper_engine.py"):
        source = (ROOT / relative).read_text(encoding="utf-8")
        tree = ast.parse(source)
        halt_function = next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == "_paper_ledger_halt_active")
        assert not any(isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr == "update" for node in ast.walk(halt_function))
        assert "and not ledger_halted" in source
        assert "if _trading_halt_active(user_id):" in source
