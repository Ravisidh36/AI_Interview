
import json
import re
from abc import ABC, abstractmethod
from typing import TypeVar

from pydantic import BaseModel, ValidationError

from app.errors import LLMResponseError

T = TypeVar("T", bound=BaseModel)


class LLMProvider(ABC):
    name = "base"

    @abstractmethod
    async def generate_structured(
        self,
        *,
        task: str,
        system_instruction: str,
        prompt: str,
        schema: type[T],
        temperature: float = 0.4,
    ) -> T:
        pass


def parse_structured(raw: str, schema: type[T]) -> T:
    if not raw or not raw.strip():
        raise LLMResponseError("Gemini returned an empty response.")

    text = raw.strip()
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text).strip()

    if not (text.startswith("{") and text.endswith("}")):
        start = text.find("{")
        end = text.rfind("}")
        if start == -1 or end <= start:
            raise LLMResponseError("Gemini did not return valid JSON.")
        text = text[start:end + 1]

    try:
        data = json.loads(text)
        return schema.model_validate(data)
    except (json.JSONDecodeError, ValidationError) as exc:
        raise LLMResponseError(
            f"Gemini returned data that does not match the required schema: {exc}"
        ) from exc
