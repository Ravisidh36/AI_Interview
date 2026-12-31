"""Application configuration loaded from environment variables.

All paths default to locations under the repository root and can be
overridden with environment variables (see ``.env.example``).
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]


def _env_bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _env_int(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        return int(raw)
    except ValueError:
        return default


def _env_float(name: str, default: float) -> float:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        return float(raw)
    except ValueError:
        return default


@dataclass
class Settings:
    """Runtime settings for the backend."""

    data_dir: Path = field(default_factory=lambda: PROJECT_ROOT / "data")
    database_url: str = ""
    checkpoint_db_path: Path | None = None
    upload_dir: Path | None = None

    gemini_api_key: str | None = None
    llm_provider: str = "auto"  
    gemini_model: str = "gemini-3.5-flash-lite"
    gemini_live_model: str = "gemini-live-1"
    gemini_voice_name: str = "Puck"
    gemini_timeout_seconds: float = 45.0
    gemini_max_retries: int = 1
    gemini_retry_backoff_seconds: float = 1.0

    voice_enabled: bool = True
    voice_max_audio_chunk_bytes: int = 512 * 1024

    max_resume_bytes: int = 5 * 1024 * 1024
    max_answer_chars: int = 8000

    max_followups_per_question: int = 1
    max_followups_intro: int = 1
    max_total_followups: int = 1
    max_questions_per_domain: int = 3

    cors_origins: list[str] = field(default_factory=list)
    log_level: str = "INFO"

    def __post_init__(self) -> None:
        self.data_dir = Path(self.data_dir)
        if not self.database_url:
            self.database_url = f"sqlite:///{(self.data_dir / 'interviewer.db').as_posix()}"
        if self.checkpoint_db_path is None:
            self.checkpoint_db_path = self.data_dir / "checkpoints.sqlite"
        if self.upload_dir is None:
            self.upload_dir = self.data_dir / "uploads"
        if not self.cors_origins:
            raw = os.getenv(
                "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
            )
            self.cors_origins = [o.strip() for o in raw.split(",") if o.strip()]

    def ensure_directories(self) -> None:
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.upload_dir.mkdir(parents=True, exist_ok=True)

    @property
    def resolved_llm_provider(self) -> str:
        """Return the effective LLM provider name (``gemini`` or ``mock``)."""
        mode = self.llm_provider.strip().lower() or "auto"
        if mode == "auto":
            return "gemini" if self.gemini_api_key else "mock"
        return mode

    @property
    def resolved_voice_provider(self) -> str:
        """Return the effective voice provider name (``gemini`` or ``mock``)."""
        if not self.voice_enabled:
            return "mock"
        return "gemini" if self.gemini_api_key else "mock"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Build settings from the current environment (cached)."""
    data_dir = Path(os.getenv("DATA_DIR", str(PROJECT_ROOT / "data")))
    return Settings(
        data_dir=data_dir,
        database_url=os.getenv("DATABASE_URL", ""),
        gemini_api_key=os.getenv("GEMINI_API_KEY") or None,
        llm_provider=os.getenv("LLM_PROVIDER", "auto"),
        gemini_model=os.getenv("GEMINI_MODEL", "gemini-2.5-flash"),
        gemini_live_model=os.getenv("GEMINI_LIVE_MODEL", "gemini-live-1"),
        gemini_voice_name=os.getenv("GEMINI_VOICE_NAME", "Puck"),
        gemini_timeout_seconds=_env_float("GEMINI_TIMEOUT_SECONDS", 45.0),
        gemini_max_retries=_env_int("GEMINI_MAX_RETRIES", 1),
        gemini_retry_backoff_seconds=_env_float("GEMINI_RETRY_BACKOFF_SECONDS", 1.0),
        voice_enabled=_env_bool("VOICE_ENABLED", True),
        max_resume_bytes=_env_int("MAX_RESUME_BYTES", 5 * 1024 * 1024),
        max_answer_chars=_env_int("MAX_ANSWER_CHARS", 8000),
        max_followups_per_question=min(1, _env_int("MAX_FOLLOWUPS_PER_QUESTION", 1)),
        max_followups_intro=_env_int("MAX_FOLLOWUPS_INTRO", 1),
        max_total_followups=min(1, _env_int("MAX_TOTAL_FOLLOWUPS", 1)),
        max_questions_per_domain=_env_int("MAX_QUESTIONS_PER_DOMAIN", 3),
        log_level=os.getenv("LOG_LEVEL", "INFO"),
    )


def reset_settings_cache() -> None:
    """Clear the cached settings (used by tests)."""
    get_settings.cache_clear()
