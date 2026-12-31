"""FastAPI application entry point."""
from pathlib import Path
from dotenv import load_dotenv

BACKEND_ROOT = Path(__file__).resolve().parents[1]
ENV_FILE = BACKEND_ROOT / ".env"
load_dotenv(ENV_FILE, override=False)

from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.database.base import build_engine, build_session_factory
from app.database.session import Base
from app.api.interviews import router as interview_router
from app.api.interview_runtime import router as interview_runtime_router
from app.api.voice import router as voice_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initialize application resources on startup and release them on shutdown."""
    settings = get_settings()
    settings.ensure_directories()
    engine = build_engine(settings.database_url)
    try:
        Base.metadata.create_all(bind=engine)
        app.state.engine = engine
        app.state.session_factory = build_session_factory(engine)
        yield
    finally:
        engine.dispose()


app = FastAPI(
    title="Adaptive AI Interviewer",
    version="0.2.0",
    lifespan=lifespan,
)

settings = get_settings()
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://frontendaiinterview.vercel.app",
        "https://frontendaiinterview-lu27txcbl-ravisidh36.vercel.app",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(interview_router)
app.include_router(interview_runtime_router)
app.include_router(voice_router)


@app.get("/")
def home():
    return {"message": "Adaptive AI Interviewer API is running"}


@app.get("/api/health")
def health():
    settings = get_settings()
    return {
        "status": "ok",
        "voice_enabled": settings.voice_enabled,
        "voice_provider": settings.resolved_voice_provider,
        "live_model": settings.gemini_live_model if settings.voice_enabled else None,
    }
