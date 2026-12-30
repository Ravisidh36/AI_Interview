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


@router.post("/{interview_id}/clarify")
async def clarify_current_question(
    interview_id: str,
    db: Session = Depends(get_db),
):
    return await interview_runtime.explain_current_question(db, interview_id)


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
 
@router.get("/{interview_id}/state")
def get_interview_state(
    interview_id: str,
    db: Session = Depends(get_db),
):
    """Restore the persisted interview turn and transcript after a browser refresh."""
    from fastapi import HTTPException
    from app.database.session import Transcript

    interview = db.get(Interview, interview_id)
    if interview is None:
        raise HTTPException(status_code=404, detail="Interview not found")

    current = interview_runtime._get_current_question(db, interview_id)
    transcripts = (
        db.query(Transcript)
        .filter(Transcript.session_id == interview_id)
        .order_by(Transcript.sequence.asc(), Transcript.created_at.asc())
        .all()
    )
    return {
        "interview_id": interview.id,
        "status": interview.status,
        "role": interview.role,
        "question": interview_runtime._question_dict(current) if current else None,
        "transcript": [
            {"speaker": row.speaker, "text": row.message, "id": row.id}
            for row in transcripts
        ],
    }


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
            "question_type": question.question_type,
            "scores": evaluation.scores or {},
            "average_score": evaluation.average_score or 0.0,
            "feedback": evaluation.feedback or "",
            "evidence": evaluation.evidence or [],
            "demonstrated_concepts": evaluation.demonstrated_concepts or [],
            "unclear_concepts": evaluation.unclear_concepts or [],
            "answer_quality": evaluation.answer_quality,
        })

    primary_evaluations = [item for item in evaluations if item.get("question_type") == "primary"]
    domain_buckets = {}
    for item in primary_evaluations:
        bucket = domain_buckets.setdefault(item["domain"] or "general", {"total": 0.0, "count": 0})
        bucket["total"] += float(item["average_score"] or 0)
        bucket["count"] += 1
    domain_performance = [
        {"domain": name, "average_score": round(values["total"] / values["count"], 2), "evaluated_questions": values["count"]}
        for name, values in sorted(domain_buckets.items())
    ]
    improvement_roadmap = []
    for item in domain_performance:
        if item["average_score"] < 3.5:
            concepts = sorted({
                concept
                for evaluation in primary_evaluations
                if (evaluation["domain"] or "general") == item["domain"]
                for concept in (evaluation["unclear_concepts"] or [])
            })
            improvement_roadmap.append({
                "priority": "High" if item["average_score"] < 2.5 else "Medium",
                "domain": item["domain"],
                "current_score": item["average_score"],
                "focus_topics": concepts[:5],
                "suggestion": f"Review {item['domain']} fundamentals and practise explaining your approach with concrete examples.",
            })
    improvement_roadmap.sort(key=lambda item: (item["priority"] != "High", item["current_score"]))

    primary_rows = (
        db.query(Question)
        .filter(Question.session_id == interview_id, Question.question_type == "primary")
        .all()
    )
    answered_primary = sum(1 for q in primary_rows if q.status == "answered")
    skipped_primary = sum(1 for q in primary_rows if q.status == "skipped")
    planned_primary = min(6, max(int(interview.primary_questions_planned or 0), len(primary_rows)))
    primary_scores = [
        item["average_score"] for item in evaluations
        if any(q.sequence_number == item["sequence_number"] and q.question_type == "primary" for q in primary_rows)
    ]
    earned_points = sum(primary_scores)
    overall = earned_points / planned_primary if planned_primary else 0.0
    answered_average = sum(primary_scores) / len(primary_scores) if primary_scores else 0.0
    unasked_primary = max(planned_primary - answered_primary - skipped_primary, 0)
    coverage = (answered_primary / planned_primary * 100) if planned_primary else 0.0
    return {
        "interview_id": interview_id,
        "role": interview.role,
        "created_at": interview.created_at.isoformat() if interview.created_at else None,
        "resume_filename": interview.resume_filename,
        "candidate_summary": interview.profile.summary if interview.profile else "",
        "status": interview.status,
        "ended_early": interview.ended_early,
        "evaluated_answers": len(evaluations),
        "answered_primary_questions": answered_primary,
        "skipped_primary_questions": skipped_primary,
        "unasked_primary_questions": unasked_primary,
        "planned_primary_questions": planned_primary,
        "coverage_percent": round(coverage, 1),
        "assessment_reliable": coverage >= 60.0,
        "answered_average_score": round(answered_average, 2),
        "overall_score": round(overall, 2),
        "domain_performance": domain_performance,
        "improvement_roadmap": improvement_roadmap,
        "evaluations": evaluations,
    }
