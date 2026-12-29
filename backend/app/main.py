"""FastAPI application entry point."""
"""FastAPI application entry point."""

from pathlib import Path
from dotenv import load_dotenv

BACKEND_ROOT = Path(__file__).resolve().parents[1]
ENV_FILE = BACKEND_ROOT / ".env"

load_dotenv(ENV_FILE, override=True)

from contextlib import asynccontextmanager
from fastapi import FastAPI

from app.config import get_settings
from app.database.base import build_engine, build_session_factory
from app.database.session import Base
from app.api.interviews import router as interview_router
from app.api.interview_runtime import router as interview_runtime_router

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initialize application resources on startup and release them on shutdown."""


    # Read application configuration
    settings = get_settings()

    # Create required directories
    settings.ensure_directories()

    # Create database engine
    engine = build_engine(settings.database_url)

    try:
        # Create database tables if they do not exist
        Base.metadata.create_all(bind=engine)

        # Make the session factory available to API endpoints
        app.state.engine = engine
        app.state.session_factory = build_session_factory(engine)

        yield

    finally:
        # Release database connections when the server shuts down
        engine.dispose()


app = FastAPI(
    title="Adaptive AI Interviewer",
    version="0.1.0",
    lifespan=lifespan,
)
app.include_router(interview_router)
app.include_router(interview_runtime_router)
@app.get("/")
def home():
    return {
        "message": "Adaptive AI Interviewer API is running"
    }


@app.get("/api/health")
def health():
    return {
        "status": "ok"
    }