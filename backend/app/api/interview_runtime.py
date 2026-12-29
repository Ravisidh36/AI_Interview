from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database.dependencies import get_db
from app.schemas.interview_turn import (
    InterviewTurnResponse,
    SubmitAnswerRequest,
)
from app.services.interview_runtime import interview_runtime

router = APIRouter(
    prefix="/api/interviews",
    tags=["Interview Runtime"],
)


@router.post(
    "/{interview_id}/start",
    response_model=InterviewTurnResponse,
)
async def start_interview(
    interview_id: str,
    db: Session = Depends(get_db),
):
    return await interview_runtime.start(db, interview_id)


@router.post(
    "/{interview_id}/answer",
    response_model=InterviewTurnResponse,
)
async def submit_answer(
    interview_id: str,
    payload: SubmitAnswerRequest,
    db: Session = Depends(get_db),
):
    return await interview_runtime.submit_answer(
        db=db,
        interview_id=interview_id,
        answer_text=payload.answer_text,
        request_id=payload.request_id,
        source=payload.source,
    )


@router.post(
    "/{interview_id}/skip",
    response_model=InterviewTurnResponse,
)
async def skip_question(
    interview_id: str,
    db: Session = Depends(get_db),
):
    return await interview_runtime.skip(db, interview_id)


@router.post(
    "/{interview_id}/end",
    response_model=InterviewTurnResponse,
)
async def end_interview(
    interview_id: str,
    db: Session = Depends(get_db),
):
    return await interview_runtime.end(db, interview_id)