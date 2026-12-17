"""Offline regression checks for public-claim remediation.

These tests inspect repository text only. They do not import the Next.js app,
load model weights, read credentials, or make network/broker calls.
"""

from __future__ import annotations

import ast
import importlib.util
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def read(relative: str) -> str:
    return (ROOT / relative).read_text(encoding="utf-8")


class PublicArtifactRegressionTests(unittest.TestCase):
    def test_public_tearsheets_are_withdrawn(self) -> None:
        artifacts = sorted((ROOT / "public/exports/tearsheets").glob("*.html"))
        self.assertGreater(len(artifacts), 0)
        for artifact in artifacts:
            with self.subTest(artifact=artifact.name):
                content = artifact.read_text(encoding="utf-8")
                self.assertIn("This tearsheet has been withdrawn", content)
                self.assertIn('content="noindex,nofollow,noarchive"', content)
                self.assertNotIn("Zero Ruin Probability", content)
                self.assertNotIn("SEBI-CRU-BN-0920", content)
                self.assertNotIn("+148.6%", content)
                self.assertNotIn("50 Cr", content)

    def test_disabled_tearsheet_generators_fail_before_io(self) -> None:
        for name in (
            "generate_banknifty_straddle_tearsheet.py",
            "generate_authentic_tearsheet.py",
        ):
            with self.subTest(script=name):
                path = ROOT / "scripts" / name
                spec = importlib.util.spec_from_file_location(f"disabled_{path.stem}", path)
                self.assertIsNotNone(spec)
                self.assertIsNotNone(spec.loader)
                module = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(module)
                with self.assertRaisesRegex(RuntimeError, "source ledger"):
                    module.main()

    def test_status_page_has_no_fabricated_operational_history(self) -> None:
        content = read("src/app/status/page.tsx")
        for forbidden in (
            "Math.random",
            "PAST_INCIDENTS",
            "uptime90d",
            "baseLatency",
            "All Systems Fully Operational",
            "99.98%",
            "100% Verified",
        ):
            self.assertNotIn(forbidden, content)
        self.assertIn('fetch("/api/health"', content)
        self.assertIn("Not monitored by this page", content)

    def test_hero_contains_no_financial_performance_series(self) -> None:
        content = read("src/components/landing/StrategyStudioHeroWidget.tsx")
        for forbidden in (
            "timeSeries",
            "benchmarkReturn",
            "winRate",
            "maxDd",
            "pnlReturn",
            "Walk-Forward Passed",
            "Grade A",
            "+148.6%",
            "+162.4%",
            "+188.4%",
        ):
            self.assertNotIn(forbidden, content)
        self.assertIn("Illustrative interface", content)
        self.assertIn("no performance results", content)


class FurnaceLabelRegressionTests(unittest.TestCase):
    def test_serving_module_and_health_labels_are_experimental(self) -> None:
        content = read("furnace/serving/serve.py")
        module_docstring = ast.get_docstring(ast.parse(content))
        self.assertIsNotNone(module_docstring)
        self.assertIn("Experimental FastAPI server", module_docstring)
        self.assertNotIn("7B AWQ", module_docstring)
        self.assertIn('"mode": "experimental_shadow"', content)
        self.assertIn('"production_ready": False', content)
        self.assertIn('"adapter_provenance_verified": False', content)
        self.assertIn('"latency_slo_validated": False', content)
        self.assertIn('"configured_base_model": "Qwen/Qwen3.5-9B"', content)

    def test_compiler_does_not_call_fallback_a_7b_model(self) -> None:
        content = read("src/lib/strategyCompiler.ts")
        self.assertNotIn("Furnace-1 (7B Quant Engine)", content)
        self.assertNotIn("Sovereign Quant Engine", content)
        self.assertIn("Furnace deterministic heuristic fallback (experimental)", content)


if __name__ == "__main__":
    unittest.main()
