
from app.config import Settings
from app.errors import LLMNotConfiguredError
from app.llm.gemini_provider import GeminiProvider


def build_llm_provider(settings: Settings):
    provider = settings.resolved_llm_provider

    if provider != "gemini":
        raise LLMNotConfiguredError()

    if not settings.gemini_api_key:
        raise LLMNotConfiguredError()

    return GeminiProvider(
        api_key=settings.gemini_api_key,
        model=settings.gemini_model,
        timeout_seconds=settings.gemini_timeout_seconds,
    )
