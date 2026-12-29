"""FastAPI dependencies for database access."""

from collections.abc import Generator

from fastapi import Request
from sqlalchemy.orm import Session


def get_db(request: Request) -> Generator[Session, None, None]:
    """Provide one database session per request."""

    session_factory = request.app.state.session_factory
    db = session_factory()

    try:
        yield db
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()