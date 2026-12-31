"""Database-backed runtime for the adaptive interview."""

from __future__ import annotations

import time
import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database.session import (
    Answer,
    AnswerStatus,
    CandidateProfile,
    Evaluation,
    Interview,
    InterviewStatus,
    Question,
    QuestionStatus,
    Transcript,
)
from app.errors import LLMNotConfiguredError
from app.graph.workflow import build_interview_graph
from app.llm.factory import build_llm_provider
from app.services.interview_intelligence import InterviewIntelligence


def welcome_message(role: str) -> str:
    """Return the opening interviewer message for any role."""
    role_text = (role or "").strip()
    target = f"the {role_text} role" if role_text else "this role"
    return (
        f"Welcome to your interview for {target}. I will ask about your experience, "
        "your skills and how you would handle real situations from this job. "
        "Please answer in your own words, and let me know if you would like a "
        "question repeated."
    )


class InterviewRuntime:
    """Coordinates database persistence and one-turn LangGraph execution."""

    def __init__(self, settings: Settings | None = None):
        self.settings = settings or get_settings()

    def _get_interview(self, db: Session, interview_id: str) -> Interview:
        interview = db.get(Interview, interview_id)
        if interview is None:
            raise HTTPException(status_code=404, detail="Interview not found")
        return interview

    def _get_profile(self, db: Session, interview_id: str) -> CandidateProfile:
        profile = (
            db.query(CandidateProfile)
            .filter(CandidateProfile.session_id == interview_id)
            .first()
        )
        if profile is None:
            raise HTTPException(
                status_code=400,
                detail="Upload a resume before starting the interview.",
            )
        return profile

    def _get_current_question(
        self, db: Session, interview_id: str
    ) -> Question | None:
        return (
            db.query(Question)
            .filter(
                Question.session_id == interview_id,
                Question.status == QuestionStatus.ASKED,
            )
            .order_by(Question.sequence_number.desc())
            .first()
        )

    @staticmethod
    def _profile_dict(profile: CandidateProfile) -> dict[str, Any]:
        return {
            "summary": profile.summary,
            "skills": profile.skills or [],
            "technologies": profile.technologies or [],
            "projects": profile.projects or [],
            "experience": profile.experience or [],
            "achievements": profile.achievements or [],
            "claims_to_verify": profile.claims_to_verify or [],
            "warnings": profile.warnings or [],
        }

    @staticmethod
    def _question_dict(question: Question) -> dict[str, Any]:
        return {
            "id": question.id,
            "question_text": question.question_text,
            "domain": question.domain,
            "topic": question.topic or "",
            "rationale": question.rationale or "",
            "question_type": question.question_type,
            "specialist": question.domain,
            "sequence_number": question.sequence_number,
        }

    def _build_state(
        self,
        db: Session,
        interview: Interview,
        profile: CandidateProfile,
        action: str,
        answer_text: str = "",
        answer_source: str = "text",
    ) -> dict[str, Any]:
        questions = (
            db.query(Question)
            .filter(Question.session_id == interview.id)
            .order_by(Question.sequence_number.asc())
            .all()
        )

        transcripts = (
            db.query(Transcript)
            .filter(Transcript.session_id == interview.id)
            .order_by(Transcript.sequence.asc(), Transcript.created_at.asc())
            .all()
        )

        current = self._get_current_question(db, interview.id)
        root = None

        if current:
            if current.question_type == "followup" and current.parent_question_id:
                root_row = db.get(Question, current.parent_question_id)
                root = self._question_dict(root_row) if root_row else None
            else:
                root = self._question_dict(current)

        primary_questions = [
            q for q in questions if q.question_type == "primary"
        ]
        followups = [q for q in questions if q.question_type == "followup"]

        followups_for_current = 0
        if root and root.get("id"):
            followups_for_current = sum(
                1 for q in followups if q.parent_question_id == root["id"]
            )

        # The first persisted question is our durable interview start marker.
        # The ORM currently has no separate started_at column.
        first_question = questions[0] if questions else None
        if first_question and first_question.created_at:
            created_at = first_question.created_at
            # SQLite commonly returns naive datetimes even when the value was
            # stored as UTC. Treat naive values as UTC rather than local time;
            # otherwise Windows/IST shifts the timer by 5h30m and ends interviews
            # immediately after the first answer.
            if created_at.tzinfo is None:
                created_at = created_at.replace(tzinfo=timezone.utc)
            started_at = created_at.timestamp()
        else:
            started_at = time.time()

        history = [
            {"speaker": row.speaker, "message": row.message}
            for row in transcripts
        ]

        return {
            "session_id": interview.id,
            "role": interview.role,
            "job_description": interview.job_description,
            "resume_profile": self._profile_dict(profile),
            "required_domains": interview.required_domains or [],
            "planned_questions": interview.planned_questions or [],
            "pending_action": action,
            "answer_text": answer_text,
            "answer_source": answer_source,
            "started_at": started_at,
            "conversation_history": history,
            "plan_index": len(primary_questions),
            "primary_questions_asked": len(primary_questions),
            "total_questions_asked": len(questions),
            "total_followups": len(followups),
            "followups_for_current": followups_for_current,
            "current_domain": current.domain if current else "",
            "current_question": self._question_dict(current) if current else {},
            "root_question": root or {},
            "evaluations": [],
            "max_primary_questions": min(6, max(1, int(interview.primary_questions_planned or len(interview.planned_questions or [])))),
            "max_followups_per_question": min(1, self.settings.max_followups_per_question),
            "max_total_followups": min(1, self.settings.max_total_followups),
            "max_duration_seconds": 900,
        }

    def _run_graph(self, state: dict[str, Any]) -> dict[str, Any]:
        try:
            provider = build_llm_provider(self.settings)
            intelligence = InterviewIntelligence(provider)
            graph = build_interview_graph(intelligence, self.settings)
            return self._run_graph_async(graph, state)
        except LLMNotConfiguredError as exc:
            raise HTTPException(
                status_code=503,
                detail="Gemini is not configured. Check GEMINI_API_KEY and LLM_PROVIDER.",
            ) from exc

    @staticmethod
    def _run_graph_async(graph: Any, state: dict[str, Any]) -> dict[str, Any]:
        import asyncio

        try:
            asyncio.get_running_loop()
        except RuntimeError:
            return asyncio.run(graph.ainvoke(state))

        # FastAPI endpoints call this runtime from an async endpoint.
        # Use a dedicated thread so asyncio.run does not conflict with
        # the endpoint's already-running event loop.
        import concurrent.futures

        with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
            future = pool.submit(asyncio.run, graph.ainvoke(state))
            return future.result()

    @staticmethod
    def _add_transcript(
        db: Session,
        interview_id: str,
        speaker: str,
        message: str,
        question_id: str | None = None,
    ) -> None:
        current_max = (
            db.query(Transcript.sequence)
            .filter(Transcript.session_id == interview_id)
            .order_by(Transcript.sequence.desc())
            .first()
        )
        sequence = (current_max[0] if current_max else 0) + 1

        db.add(
            Transcript(
                session_id=interview_id,
                speaker=speaker,
                message=message,
                question_id=question_id,
                sequence=sequence,
            )
        )

    def _persist_question(
        self,
        db: Session,
        interview: Interview,
        data: dict[str, Any],
    ) -> Question:
        parent_data = data.get("parent_question") or {}
        parent_id = parent_data.get("id")

        question = Question(
            session_id=interview.id,
            domain=data.get("domain") or "general",
            question_text=data["question_text"],
            question_type=data.get("question_type") or "primary",
            sequence_number=int(data["sequence_number"]),
            status=QuestionStatus.ASKED,
            topic=data.get("topic") or "",
            rationale=data.get("rationale") or "",
            parent_question_id=parent_id,
        )
        db.add(question)
        db.flush()

        self._add_transcript(
            db,
            interview.id,
            "interviewer",
            question.question_text,
            question.id,
        )

        interview.total_questions_asked = question.sequence_number
        interview.current_domain = question.domain
        interview.current_agent = data.get("specialist") or "general"

        if question.question_type == "primary":
            interview.primary_questions_asked += 1
        elif question.question_type == "followup":
            interview.total_followups += 1
            if parent_id:
                parent = db.get(Question, parent_id)
                if parent:
                    parent.followups_asked += 1

        return question

    @staticmethod
    def _evaluation_dict(evaluation: Evaluation) -> dict[str, Any]:
        return {
            "demonstrated_concepts": evaluation.demonstrated_concepts or [],
            "unclear_concepts": evaluation.unclear_concepts or [],
            "evidence": evaluation.evidence or [],
            "feedback": evaluation.feedback,
            "scores": evaluation.scores or {},
            "average_score": evaluation.average_score,
            "followup_areas": evaluation.followup_areas or [],
            "answer_quality": evaluation.answer_quality,
            "followup_useful": evaluation.followup_useful,
        }

    def _persist_evaluation(
        self,
        db: Session,
        interview: Interview,
        answer: Answer,
        question: Question,
        record: dict[str, Any],
    ) -> Evaluation:
        evaluation = Evaluation(
            answer_id=answer.id,
            session_id=interview.id,
            domain=question.domain,
            demonstrated_concepts=record.get("demonstrated_concepts", []),
            unclear_concepts=record.get("unclear_concepts", []),
            evidence=record.get("evidence", []),
            feedback=record.get("feedback", ""),
            scores=record.get("scores", {}),
            average_score=record.get("average_score", 0.0),
            followup_areas=record.get("followup_areas", []),
            technical_concepts=record.get("demonstrated_concepts", []),
            answer_quality=record.get("answer_quality", "substantive"),
            followup_useful=record.get("followup_useful", False),
        )
        db.add(evaluation)
        answer.answer_status = AnswerStatus.PROCESSED
        answer.processed_at = datetime.now(timezone.utc)
        return evaluation

    def _response(
        self,
        interview: Interview,
        action: str,
        question: Question | None = None,
        evaluation: Evaluation | None = None,
        finish_reason: str | None = None,
    ) -> dict[str, Any]:
        return {
            "interview_id": interview.id,
            "status": interview.status,
            "action": action,
            "question": (
                {
                    "id": question.id,
                    "question_text": question.question_text,
                    "domain": question.domain,
                    "topic": question.topic,
                    "rationale": question.rationale,
                    "question_type": question.question_type,
                    "sequence_number": question.sequence_number,
                }
                if question
                else None
            ),
            "evaluation": self._evaluation_dict(evaluation) if evaluation else None,
            "finish_reason": finish_reason,
            "ended_early": interview.ended_early,
        }

    @staticmethod
    def _ensure_minimum_question_plan(interview: Interview, minimum: int = 6) -> None:
        """Repair short persisted plans so a session cannot end after one question."""
        planned = list(interview.planned_questions or [])
        role_text = (interview.role or "").strip()
        target = f"a {role_text}" if role_text else "this role"
        fallback = [
            ("role_expectations", f"Your main responsibilities as {target}",
             f"What are your main responsibilities as {target}, and how do you handle them in a typical week?"),
            ("role_expectations", "Handling pressure and competing priorities",
             "Describe a time when you had several urgent tasks at once. How did you decide what to do first?"),
            ("role_expectations", "Checking work for accuracy and preventing mistakes",
             "What steps do you take to check your own work and prevent mistakes?"),
            ("role_expectations", "Working with customers, colleagues and managers",
             "Tell me about a time you had to resolve a difficult request from a customer or colleague. What did you do?"),
            ("role_expectations", "Learning from feedback and improving your work",
             "Tell me about a time you received feedback about your work. What did you change?"),
            ("role_expectations", "Your most relevant experience for this role",
             "Which parts of your experience are most relevant to this role, and why?"),
        ]
        existing = {
            str(item.get("topic", "")).strip().casefold()
            for item in planned
            if isinstance(item, dict)
        }
        for domain, topic, question in fallback:
            if len(planned) >= minimum:
                break
            if topic.casefold() in existing:
                continue
            planned.append({
                "sequence": len(planned) + 1,
                "domain": domain,
                "topic": topic,
                "question_type": "primary",
                "difficulty": "medium",
                "question": question,
                "rationale": "Fallback question added to preserve a complete interview when the saved plan is too short.",
            })
            existing.add(topic.casefold())
        if len(planned) != len(interview.planned_questions or []):
            interview.planned_questions = planned
            interview.primary_questions_planned = len(planned)

    async def start(self, db: Session, interview_id: str) -> dict[str, Any]:
        interview = self._get_interview(db, interview_id)

        if interview.status == InterviewStatus.IN_PROGRESS:
            current = self._get_current_question(db, interview_id)
            if current:
                return self._response(interview, "ask_question", current)

        if interview.status == InterviewStatus.COMPLETED:
            raise HTTPException(status_code=409, detail="Interview is already completed")

        profile = self._get_profile(db, interview_id)

        if not interview.planned_questions:
            raise HTTPException(
                status_code=400,
                detail="Generate the interview plan before starting.",
            )

        # Older or unexpectedly short saved plans caused sessions to finish
        # after their first answer. Repair the persisted plan before graph entry.
        self._ensure_minimum_question_plan(interview, minimum=6)
        db.commit()

        state = self._build_state(
            db, interview, profile, action="start"
        )
        result = await self._invoke_graph(state)

        question_data = result.get("current_question")
        if not question_data:
            interview.status = InterviewStatus.COMPLETED
            interview.ended_early = bool(result.get("ended_early", False))
            self._add_transcript(db, interview_id, "interviewer", "That brings us to the end of the interview. Thank you for your time and for sharing your experience. Your assessment report is ready. Have a great day!")
            db.commit()
            return self._response(
                interview,
                "completed",
                finish_reason=result.get("finish_reason"),
            )

        intro = welcome_message(interview.role)
        existing_intro = (
            db.query(Transcript)
            .filter(Transcript.session_id == interview_id, Transcript.speaker == "interviewer", Transcript.message == intro)
            .first()
        )
        if not existing_intro:
            self._add_transcript(db, interview_id, "interviewer", intro)
        question = self._persist_question(db, interview, question_data)
        interview.status = InterviewStatus.IN_PROGRESS
        db.commit()
        db.refresh(question)

        return self._response(interview, "ask_question", question)

    async def explain_current_question(self, db: Session, interview_id: str) -> dict[str, str]:
        interview = self._get_interview(db, interview_id)
        if interview.status != InterviewStatus.IN_PROGRESS:
            raise HTTPException(status_code=409, detail="Interview is not in progress")
        question = self._get_current_question(db, interview_id)
        if question is None:
            raise HTTPException(status_code=409, detail="There is no pending question")

        from app.schemas.interview_turn import QuestionClarificationResponse

        provider = build_llm_provider(self.settings)
        clarification = await provider.generate_structured(
            task="clarify_interview_question",
            system_instruction=(
                "You are a technical interviewer. Explain the meaning of the current question "
                "in simpler, neutral language. Do not answer it, provide hints, reveal expected "
                "solutions, or add new requirements. Preserve the original scope."
            ),
            prompt=f"Original interview question:\n{question.question_text}\n\nRephrase what the interviewer is asking in plain, concise language.",
            schema=QuestionClarificationResponse,
            temperature=0.2,
        )
        return {"explanation": clarification.explanation}

    async def submit_answer(
        self,
        db: Session,
        interview_id: str,
        answer_text: str,
        request_id: str,
        source: str = "text",
    ) -> dict[str, Any]:
        interview = self._get_interview(db, interview_id)

        if interview.status != InterviewStatus.IN_PROGRESS:
            raise HTTPException(status_code=409, detail="Interview is not in progress")

        # Idempotency: a retried client request must not create a second answer.
        existing = (
            db.query(Answer)
            .filter(Answer.request_id == request_id)
            .first()
        )
        if existing:
            question = db.get(Question, existing.question_id)
            evaluation = (
                db.query(Evaluation)
                .filter(Evaluation.answer_id == existing.id)
                .first()
            )
            current = self._get_current_question(db, interview_id)
            return self._response(
                interview,
                "ask_question" if current else "completed",
                current,
                evaluation,
            )

        if len(answer_text) > self.settings.max_answer_chars:
            raise HTTPException(status_code=413, detail="Answer exceeds size limit")

        question = self._get_current_question(db, interview_id)
        if question is None:
            raise HTTPException(status_code=409, detail="There is no pending question")

        profile = self._get_profile(db, interview_id)

        answer = Answer(
            question_id=question.id,
            session_id=interview_id,
            answer_text=answer_text,
            answer_status=AnswerStatus.SUBMITTED,
            request_id=request_id,
            source=source,
        )
        db.add(answer)

        question.status = QuestionStatus.ANSWERED
        question.answered_at = datetime.now(timezone.utc)

        self._add_transcript(
            db, interview_id, "candidate", answer_text, question.id
        )
        db.flush()

        state = self._build_state(
            db,
            interview,
            profile,
            action="answer",
            answer_text=answer_text,
            answer_source=source,
        )
        # The answered question is no longer ASKED in the DB. Restore its
        # context explicitly for the evaluation node.
        state["current_question"] = self._question_dict(question)

        if question.question_type == "followup" and question.parent_question_id:
            root = db.get(Question, question.parent_question_id)
            state["root_question"] = self._question_dict(root) if root else {}
            state["followups_for_current"] = root.followups_asked if root else 0
        else:
            state["root_question"] = self._question_dict(question)
            state["followups_for_current"] = question.followups_asked

        result = await self._invoke_graph(state)

        evaluation_data = result.get("latest_evaluation") or {}
        evaluation = self._persist_evaluation(
            db, interview, answer, question, evaluation_data
        )

        next_data = result.get("current_question")
        next_question = None

        if next_data and next_data.get("question_text"):
            next_question = self._persist_question(db, interview, next_data)

        if result.get("interview_status") == "completed" or not next_question:
            interview.status = InterviewStatus.COMPLETED
            interview.ended_early = bool(result.get("ended_early", False))

        db.commit()
        if next_question:
            db.refresh(next_question)

        return self._response(
            interview,
            "ask_question" if next_question else "completed",
            next_question,
            evaluation,
            result.get("finish_reason"),
        )

    async def skip(
        self, db: Session, interview_id: str
    ) -> dict[str, Any]:
        interview = self._get_interview(db, interview_id)

        if interview.status != InterviewStatus.IN_PROGRESS:
            raise HTTPException(status_code=409, detail="Interview is not in progress")

        question = self._get_current_question(db, interview_id)
        if question is None:
            raise HTTPException(status_code=409, detail="There is no pending question")

        profile = self._get_profile(db, interview_id)

        question.status = QuestionStatus.SKIPPED
        self._add_transcript(
            db, interview_id, "system", "Candidate skipped the question.", question.id
        )
        db.flush()

        state = self._build_state(db, interview, profile, action="skip")
        result = await self._invoke_graph(state)

        next_data = result.get("current_question")
        next_question = (
            self._persist_question(db, interview, next_data)
            if next_data and next_data.get("question_text")
            else None
        )

        if not next_question:
            interview.status = InterviewStatus.COMPLETED
            interview.ended_early = bool(result.get("ended_early", False))
            self._add_transcript(db, interview_id, "interviewer", "That brings us to the end of the interview. Thank you for your time and for sharing your experience. Your assessment report is ready. Have a great day!")

        db.commit()

        return self._response(
            interview,
            "ask_question" if next_question else "completed",
            next_question,
            finish_reason=result.get("finish_reason"),
        )

    async def end(
        self, db: Session, interview_id: str
    ) -> dict[str, Any]:
        interview = self._get_interview(db, interview_id)

        if interview.status == InterviewStatus.COMPLETED:
            return self._response(interview, "completed")

        profile = self._get_profile(db, interview_id)
        state = self._build_state(db, interview, profile, action="end")
        result = await self._invoke_graph(state)

        interview.status = InterviewStatus.COMPLETED
        interview.ended_early = True
        self._add_transcript(
            db, interview_id, "system", "Interview ended by candidate."
        )
        self._add_transcript(db, interview_id, "interviewer", "That brings us to the end of the interview. Thank you for your time and for sharing your experience. Your assessment report is ready. Have a great day!")
        db.commit()

        return self._response(
            interview,
            "completed",
            finish_reason=result.get("finish_reason", "ended_by_candidate"),
        )

    async def _invoke_graph(self, state: dict[str, Any]) -> dict[str, Any]:
        try:
            provider = build_llm_provider(self.settings)
            intelligence = InterviewIntelligence(provider)
            graph = build_interview_graph(intelligence, self.settings)
            return await graph.ainvoke(state)
        except LLMNotConfiguredError as exc:
            raise HTTPException(
                status_code=503,
                detail="Gemini is not configured. Check GEMINI_API_KEY and LLM_PROVIDER.",
            ) from exc


interview_runtime = InterviewRuntime()