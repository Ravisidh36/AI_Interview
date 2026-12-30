
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, status
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database.dependencies import get_db
from app.database.session import Interview, InterviewStatus, CandidateProfile
from app.schemas.interview import (
    InterviewCreate,
    InterviewResponse,
    ResumeUploadResponse,
)
from app.schemas.profile import CandidateProfileResponse
from app.services.resume_pipeline import resume_pipeline

from app.schemas.interview import (
    InterviewCreate,
    InterviewResponse,
    ResumeUploadResponse,
    InterviewPlanResponse,
)

from app.services.jd_analyzer import jd_analyzer
from app.services.candidate_matcher import candidate_matcher
from app.services.interview_planner import interview_planner


router = APIRouter(prefix="/api/interviews", tags=["Interviews"])

@router.get("/history")
def get_interview_history(
    limit: int = 20,
    db: Session = Depends(get_db),
):
    """Return recent completed interviews for the candidate history view."""
    from app.database.session import Answer, Evaluation, Question

    safe_limit = max(1, min(limit, 50))
    sessions = (
        db.query(Interview)
        .filter(Interview.status == InterviewStatus.COMPLETED)
        .order_by(Interview.created_at.desc())
        .limit(safe_limit)
        .all()
    )
    history = []
    for interview in sessions:
        rows = (
            db.query(Evaluation, Answer, Question)
            .join(Answer, Evaluation.answer_id == Answer.id)
            .join(Question, Answer.question_id == Question.id)
            .filter(Evaluation.session_id == interview.id, Question.question_type == "primary")
            .all()
        )
        scores = [float(evaluation.average_score or 0) for evaluation, _, _ in rows]
        primary_questions = [q for q in interview.questions if q.question_type == "primary"]
        answered = sum(1 for q in primary_questions if q.status == "answered")
        planned = min(6, max(int(interview.primary_questions_planned or 0), len(primary_questions)))
        history.append({
            "interview_id": interview.id,
            "role": interview.role,
            "created_at": interview.created_at.isoformat() if interview.created_at else None,
            "overall_score": round(sum(scores) / planned, 2) if planned else 0.0,
            "answered_primary_questions": answered,
            "planned_primary_questions": planned,
            "coverage_percent": round(answered / planned * 100, 1) if planned else 0.0,
        })
    return {"items": history}



@router.post(
    "/{interview_id}/resume",
    response_model=ResumeUploadResponse,
)
async def upload_resume(
    interview_id: str,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    interview = db.get(Interview, interview_id)

    if interview is None:
        raise HTTPException(status_code=404, detail="Interview not found")

    filename = Path(file.filename or "").name
    extension = Path(filename).suffix.lower()

    if extension not in {".pdf", ".docx"}:
        raise HTTPException(
            status_code=400,
            detail="Only PDF and DOCX files are supported",
        )

    settings = get_settings()
    content = await file.read(settings.max_resume_bytes + 1)

    if not content:
        raise HTTPException(status_code=400, detail="Empty file")

    if len(content) > settings.max_resume_bytes:
        raise HTTPException(status_code=413, detail="Resume exceeds size limit")

    upload_dir = settings.upload_dir / interview_id

    try:
        result = resume_pipeline.process(
            interview_id=interview_id,
            file_bytes=content,
            filename=filename,
            upload_dir=upload_dir,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=422,
            detail=f"Resume processing failed: {exc}",
        ) from exc

    # Save original resume
    resume_path = upload_dir / filename
    resume_path.write_bytes(content)

    interview.resume_filename = filename
    interview.resume_path = str(resume_path)
    interview.status = InterviewStatus.RESUME_UPLOADED

    # Save structured candidate profile
    profile_data = result["candidate_profile"]

    profile = (
        db.query(CandidateProfile)
        .filter(CandidateProfile.session_id == interview_id)
        .first()
    )

    if profile is None:
        profile = CandidateProfile(session_id=interview_id)

    for field, value in profile_data.items():
        setattr(profile, field, value)

    db.add(profile)
    db.commit()
    db.refresh(interview)

    return ResumeUploadResponse(
        interview_id=interview_id,
        filename=filename,
        extracted_text_length=len(result["markdown"]),
        preview=result["markdown"][:500],
        status=interview.status,
    )


@router.post("", response_model=InterviewResponse, status_code=201)
def create_interview(
    payload: InterviewCreate,
    db: Session = Depends(get_db),
):
    interview = Interview(
        role=payload.role,
        job_description=payload.job_description,
    )

    db.add(interview)
    db.commit()
    db.refresh(interview)

    return interview


@router.get("/{interview_id}", response_model=InterviewResponse)
def get_interview(
    interview_id: str,
    db: Session = Depends(get_db),
):
    interview = db.get(Interview, interview_id)

    if interview is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Interview not found",
        )

    return interview


@router.get(
    "/{interview_id}/profile",
    response_model=CandidateProfileResponse,
)
def get_candidate_profile(
    interview_id: str,
    db: Session = Depends(get_db),
):
    interview = db.get(Interview, interview_id)

    if interview is None:
        raise HTTPException(
            status_code=404,
            detail="Interview not found",
        )

    profile = (
        db.query(CandidateProfile)
        .filter(CandidateProfile.session_id == interview_id)
        .first()
    )

    if profile is None:
        raise HTTPException(
            status_code=404,
            detail="Candidate profile not found. Upload a resume first.",
        )

    return profile



@router.post(
    "/{interview_id}/plan",
    response_model=InterviewPlanResponse,
)
def generate_interview_plan(
    interview_id: str,
    db: Session = Depends(get_db),
):
    interview = db.get(Interview, interview_id)

    if interview is None:
        raise HTTPException(
            status_code=404,
            detail="Interview not found",
        )

    profile = (
        db.query(CandidateProfile)
        .filter(CandidateProfile.session_id == interview_id)
        .first()
    )

    if profile is None:
        raise HTTPException(
            status_code=400,
            detail="Upload a resume before generating the interview plan.",
        )

    # 1. Analyze job description
    jd_analysis = jd_analyzer.analyze(interview.job_description)

    if not jd_analysis["domains"]:
        raise HTTPException(
            status_code=422,
            detail="Could not identify supported technical skills in the job description.",
        )

    # 2. Match candidate against JD
    candidate_match = candidate_matcher.match(
        profile,
        jd_analysis,
    )

    # 3. Generate adaptive question plan
    plan = interview_planner.plan(
        jd_analysis,
        candidate_match,
        profile,
        total_questions=6,
    )

    # 4. Persist plan in existing Interview columns
    interview.required_domains = plan["required_domains"]
    interview.domain_focus = plan["domain_focus"]
    interview.planned_questions = plan["planned_questions"]
    interview.candidate_topics = plan["candidate_topics"]
    interview.primary_questions_planned = plan["primary_questions_planned"]

    db.commit()
    db.refresh(interview)

    return InterviewPlanResponse(
        interview_id=interview.id,
        required_domains=interview.required_domains,
        domain_focus=interview.domain_focus,
        planned_questions=interview.planned_questions,
        candidate_topics=interview.candidate_topics,
        primary_questions_planned=interview.primary_questions_planned,
        candidate_match=candidate_match,
    )
