"""Application error types and the structured error envelope.

Every expected failure maps to an :class:`AppError` subclass with a stable
``code``. API handlers turn these into structured responses. Internal details
(stack traces, credentials, file contents) are never sent to the client.
"""

from __future__ import annotations

from typing import Any


class AppError(Exception):
    """Base class for expected application failures."""

    status_code: int = 500
    code: str = "internal_error"
    default_message: str = "An unexpected error occurred."

    def __init__(
        self,
        message: str | None = None,
        *,
        status_code: int | None = None,
        code: str | None = None,
        details: Any = None,
    ) -> None:
        self.message = message or self.default_message
        if status_code is not None:
            self.status_code = status_code
        if code is not None:
            self.code = code
        self.details = details
        super().__init__(self.message)

    def to_dict(self) -> dict[str, Any]:
        payload: dict[str, Any] = {"code": self.code, "message": self.message}
        if self.details is not None:
            payload["details"] = self.details
        return {"error": payload}


class ValidationAppError(AppError):
    status_code = 422
    code = "validation_error"
    default_message = "The request contains invalid data."


class NotFoundError(AppError):
    status_code = 404
    code = "not_found"
    default_message = "The requested resource was not found."


class ConflictError(AppError):
    status_code = 409
    code = "conflict"
    default_message = "The request conflicts with the current state."


class ResumeProcessingError(ValidationAppError):
    code = "invalid_resume"
    default_message = "The resume file could not be processed."


class DatabaseError(AppError):
    status_code = 503
    code = "database_error"
    default_message = "The database is temporarily unavailable. Please retry."


class LLMError(AppError):
    status_code = 502
    code = "llm_error"
    default_message = "The AI service returned an error."


class LLMTimeoutError(LLMError):
    status_code = 504
    code = "llm_timeout"
    default_message = "The AI service did not respond in time. Please retry."


class LLMRateLimitError(LLMError):
    status_code = 503
    code = "llm_rate_limited"
    default_message = "The AI service is rate limited. Please retry shortly."


class LLMUnavailableError(LLMError):
    status_code = 503
    code = "llm_unavailable"
    default_message = "The AI service is currently unavailable. Please retry."


class LLMNotConfiguredError(LLMUnavailableError):
    code = "llm_not_configured"
    default_message = (
        "The AI provider is not configured. Set GEMINI_API_KEY on the backend."
    )


class LLMCredentialsError(LLMUnavailableError):
    """The provider rejected the configured API key (not retryable)."""

    code = "llm_auth_error"
    default_message = (
        "The AI provider rejected the configured credentials. Check GEMINI_API_KEY on the backend."
    )


class LLMResponseError(LLMError):
    status_code = 502
    code = "llm_invalid_response"
    default_message = "The AI service returned an unusable response. Please retry."


class VoiceUnavailableError(AppError):
    status_code = 503
    code = "voice_unavailable"
    default_message = (
        "Voice is not available. Continue the interview with text answers."
    )
