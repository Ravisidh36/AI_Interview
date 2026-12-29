
import asyncio
import logging
from typing import TypeVar

from google import genai
from google.genai import types
from google.genai import errors as genai_errors
from pydantic import BaseModel

from app.errors import (
    LLMCredentialsError,
    LLMNotConfiguredError,
    LLMRateLimitError,
    LLMResponseError,
    LLMTimeoutError,
    LLMUnavailableError,
)
from app.llm.provider import LLMProvider, parse_structured

logger = logging.getLogger(__name__)
T = TypeVar("T", bound=BaseModel)


class GeminiProvider(LLMProvider):
    name = "gemini"

    def __init__(
        self,
        api_key: str | None,
        model: str,
        timeout_seconds: float = 45,
    ):
        if not api_key:
            raise LLMNotConfiguredError()

        self.client = genai.Client(api_key=api_key)
        self.model = model
        self.timeout_seconds = timeout_seconds

    async def generate_structured(
        self,
        *,
        task: str,
        system_instruction: str,
        prompt: str,
        schema: type[T],
        temperature: float = 0.4,
    ) -> T:
        try:
            response = await asyncio.wait_for(
                self.client.aio.models.generate_content(
                    model=self.model,
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        system_instruction=system_instruction,
                        temperature=temperature,
                        response_mime_type="application/json",
                        response_schema=schema,
                    ),
                ),
                timeout=self.timeout_seconds,
            )

        except asyncio.TimeoutError as exc:
            raise LLMTimeoutError(
                "Gemini took too long to respond. Please retry."
            ) from exc

        except genai_errors.ClientError as exc:
            status_code = getattr(exc, "code", None)

            logger.error(
                "Gemini client error: task=%s status=%s message=%s",
                task,
                status_code,
                str(exc),
            )

            if status_code in (401, 403):
                raise LLMCredentialsError() from exc

            if status_code == 429:
                raise LLMRateLimitError() from exc

            raise LLMUnavailableError(
                "Gemini rejected the request. Check the request configuration."
            ) from exc

        except Exception as exc:
            logger.exception(
                "Unexpected Gemini failure: task=%s type=%s",
                task,
                type(exc).__name__,
            )
            raise LLMUnavailableError() from exc

        raw = getattr(response, "text", None)

        if not raw:
            raise LLMResponseError(
                "Gemini returned an empty response."
            )

        return parse_structured(raw, schema)
