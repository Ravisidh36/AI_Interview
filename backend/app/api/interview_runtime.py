from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database.dependencies import get_db
from app.database.session import Answer, Evaluation, Question, Interview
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
 
@router.get("/{interview_id}/report")
def get_interview_report(
    interview_id: str,
    db: Session = Depends(get_db),
):
    """Return persisted per-answer evaluations and an overall score summary."""
    from fastapi import HTTPException

    interview = db.get(Interview, interview_id)
    if interview is None:
        raise HTTPException(status_code=404, detail="Interview not found")

    rows = (
        db.query(Evaluation, Answer, Question)
        .join(Answer, Evaluation.answer_id == Answer.id)
        .join(Question, Answer.question_id == Question.id)
        .filter(Evaluation.session_id == interview_id)
        .order_by(Question.sequence_number.asc())
        .all()
    )

    evaluations = []
    for evaluation, answer, question in rows:
        evaluations.append({
            "sequence_number": question.sequence_number,
            "question": question.question_text,
            "answer": answer.answer_text,
            "domain": evaluation.domain,
            "scores": evaluation.scores or {},
            "average_score": evaluation.average_score or 0.0,
            "feedback": evaluation.feedback or "",
            "demonstrated_concepts": evaluation.demonstrated_concepts or [],
            "unclear_concepts": evaluation.unclear_concepts or [],
            "answer_quality": evaluation.answer_quality,
        })

    average = (
        sum(item["average_score"] for item in evaluations) / len(evaluations)
        if evaluations else 0.0
    )
    return {
        "interview_id": interview_id,
        "status": interview.status,
        "ended_early": interview.ended_early,
        "evaluated_answers": len(evaluations),
        "overall_score": round(average, 2),
        "evaluations": evaluations,
    }
