"""Tests for multi-provider fallback cascade in catalyst.nlp_engine."""

import pytest
from unittest.mock import AsyncMock, MagicMock, patch

from catalyst.config import Settings
from catalyst.models import EventSource, RawEvent
from catalyst.nlp_engine import (
    _BaseLLMProvider,
    AzureAIProvider,
    CascadeLLMProvider,
    GeminiProvider,
    LLMAnalyzer,
    OpenAIProvider,
    OpenRouterProvider,
)


class MockFailingProvider(_BaseLLMProvider):
    name = "mock_failing"

    def __init__(self, err_msg="Rate limit 429"):
        self.err_msg = err_msg
        self.called = False

    async def generate(self, system_prompt: str, user_prompt: str) -> str:
        self.called = True
        raise RuntimeError(self.err_msg)


class MockEmptyProvider(_BaseLLMProvider):
    name = "mock_empty"

    def __init__(self):
        self.called = False

    async def generate(self, system_prompt: str, user_prompt: str) -> str:
        self.called = True
        return "   "  # Empty whitespace


class MockSuccessProvider(_BaseLLMProvider):
    name = "mock_success"

    def __init__(self, response='{"ticker": "NSE:RELIANCE", "impact_score": 8}'):
        self.response = response
        self.called = False

    async def generate(self, system_prompt: str, user_prompt: str) -> str:
        self.called = True
        return self.response


@pytest.mark.asyncio
async def test_cascade_falls_back_on_error():
    """Verify that when primary provider errors out (e.g. rate limit, 500), cascade uses next."""
    failing = MockFailingProvider("Azure 429 Too Many Requests")
    success = MockSuccessProvider()

    cascade = CascadeLLMProvider([failing, success])
    result = await cascade.generate("sys", "user")

    assert failing.called is True
    assert success.called is True
    assert "NSE:RELIANCE" in result


@pytest.mark.asyncio
async def test_cascade_falls_back_on_empty_content():
    """Verify that empty response triggers failover to next provider."""
    empty = MockEmptyProvider()
    success = MockSuccessProvider()

    cascade = CascadeLLMProvider([empty, success])
    result = await cascade.generate("sys", "user")

    assert empty.called is True
    assert success.called is True
    assert "NSE:RELIANCE" in result


@pytest.mark.asyncio
async def test_cascade_all_failed_raises():
    """Verify that if all providers in cascade fail, an informative error is raised."""
    failing1 = MockFailingProvider("Azure 503")
    failing2 = MockFailingProvider("Gemini 429")

    cascade = CascadeLLMProvider([failing1, failing2])
    with pytest.raises(RuntimeError) as exc_info:
        await cascade.generate("sys", "user")

    err = str(exc_info.value)
    assert "All LLM providers in cascade failed" in err
    assert "Azure 503" in err
    assert "Gemini 429" in err


@pytest.mark.asyncio
async def test_llm_analyzer_with_cascade():
    """Verify LLMAnalyzer successfully parses response even when primary provider fails."""
    settings = Settings(
        GEMINI_API_KEY="test_gemini",
        AZURE_OPENAI_API_KEY="test_azure",
        LLM_PROVIDER="azure",
    )

    analyzer = LLMAnalyzer(settings)
    assert isinstance(analyzer._provider, CascadeLLMProvider)
    # Providers should be azure then gemini
    assert analyzer._provider._providers[0].name == "azure"
    assert analyzer._provider._providers[1].name == "gemini"

    # Mock azure failing and gemini succeeding
    failing_azure = MockFailingProvider("Azure network timeout")
    success_gemini = MockSuccessProvider(
        '{"ticker": "NSE:INFY", "impact_score": 9, "event_category": "Contract", "trade_idea": "Bullish"}'
    )
    analyzer._provider = CascadeLLMProvider([failing_azure, success_gemini])

    event = RawEvent(
        source=EventSource.BSE,
        headline="Infosys bags massive European cloud deal worth $500M",
    )

    analysis = await analyzer.analyze(event)
    assert analysis is not None
    assert analysis.ticker == "NSE:INFY"
    assert analysis.impact_score == 9
