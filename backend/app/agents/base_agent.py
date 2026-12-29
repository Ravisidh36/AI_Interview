from typing import TypeVar

from pydantic import BaseModel

from app.llm.provider import LLMProvider

T = TypeVar("T", bound=BaseModel)


class BaseAgent:
    def __init__(
        self,
        provider: LLMProvider,
        key: str,
        name: str,
        instructions: str,
    ):
        self.provider = provider
        self.key = key
        self.name = name
        self.instructions = instructions

    async def generate_structured(
        self,
        *,
        task: str,
        prompt: str,
        schema: type[T],
        temperature: float = 0.4,
    ) -> T:
        return await self.provider.generate_structured(
            task=task,
            system_instruction=self.instructions,
            prompt=prompt,
            schema=schema,
            temperature=temperature,
        )