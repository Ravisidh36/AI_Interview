"""SQLAlchemy ORM models for the interview domain."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return str(uuid.uuid4())


class Base(DeclarativeBase):
    pass


class InterviewStatus:
    CREATED = "created"
    RESUME_UPLOADED = "resume_uploaded"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"

    ACTIVE = {CREATED, RESUME_UPLOADED, IN_PROGRESS}
    TERMINAL = {COMPLETED}


class QuestionStatus:
    ASKED = "asked"
    ANSWERED = "answered"
    SKIPPED = "skipped"


class AnswerStatus:
    SUBMITTED = "submitted"  # stored, not yet processed by the engine
    PROCESSED = "processed"
    SKIPPED = "skipped"


class Interview(Base):
    __tablename__ = "interviews"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    role: Mapped[str] = mapped_column(String(200), nullable=False)
    job_description: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default=InterviewStatus.CREATED
    )
    ended_early: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    resume_filename: Mapped[str | None] = mapped_column(String(255), nullable=True)
    resume_path: Mapped[str | None] = mapped_column(String(500), nullable=True)

    required_domains: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    domain_focus: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    planned_questions: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    candidate_topics: Mapped[list] = mapped_column(JSON, nullable=False, default=list)

    primary_questions_planned: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0
    )
    primary_questions_asked: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0
    )
    total_followups: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_questions_asked: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0
    )

    current_domain: Mapped[str | None] = mapped_column(String(32), nullable=True)
    current_agent: Mapped[str | None] = mapped_column(String(32), nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    profile: Mapped[CandidateProfile | None] = relationship(
        back_populates="interview",
        uselist=False,
        cascade="all, delete-orphan",
        lazy="selectin",
    )
    questions: Mapped[list[Question]] = relationship(
        back_populates="interview",
        cascade="all, delete-orphan",
        order_by="Question.sequence_number",
        lazy="selectin",
    )
    report: Mapped[InterviewReport | None] = relationship(
        back_populates="interview",
        uselist=False,
        cascade="all, delete-orphan",
        lazy="selectin",
    )


class CandidateProfile(Base):
    __tablename__ = "candidate_profiles"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    session_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("interviews.id", ondelete="CASCADE"), unique=True
    )
    summary: Mapped[str] = mapped_column(Text, nullable=False, default="")
    skills: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    technologies: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    projects: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    experience: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    achievements: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    claims_to_verify: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    warnings: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    extraction_method: Mapped[str] = mapped_column(String(32), default="heuristic")
    resume_text_length: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )

    interview: Mapped[Interview] = relationship(back_populates="profile")


class Question(Base):
    __tablename__ = "questions"
    __table_args__ = (
        UniqueConstraint("session_id", "sequence_number", name="uq_question_seq"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    session_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("interviews.id", ondelete="CASCADE"), index=True
    )
    domain: Mapped[str] = mapped_column(String(32), nullable=False)
    question_text: Mapped[str] = mapped_column(Text, nullable=False)
    question_type: Mapped[str] = mapped_column(String(16), nullable=False)  # intro|primary|followup
    sequence_number: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default=QuestionStatus.ASKED
    )
    topic: Mapped[str | None] = mapped_column(String(200), nullable=True)
    rationale: Mapped[str | None] = mapped_column(Text, nullable=True)
    parent_question_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    followups_asked: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
    answered_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    interview: Mapped[Interview] = relationship(back_populates="questions")


class Answer(Base):
    __tablename__ = "answers"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    question_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("questions.id", ondelete="CASCADE"), unique=True
    )
    session_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("interviews.id", ondelete="CASCADE"), index=True
    )
    answer_text: Mapped[str] = mapped_column(Text, nullable=False, default="")
    answer_status: Mapped[str] = mapped_column(
        String(16), nullable=False, default=AnswerStatus.SUBMITTED
    )
    request_id: Mapped[str] = mapped_column(String(64), nullable=False, unique=True, index=True)
    source: Mapped[str] = mapped_column(String(16), nullable=False, default="text")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
    processed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class Evaluation(Base):
    __tablename__ = "evaluations"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    answer_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("answers.id", ondelete="CASCADE"), unique=True
    )
    session_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("interviews.id", ondelete="CASCADE"), index=True
    )
    domain: Mapped[str] = mapped_column(String(32), nullable=False, default="general")
    demonstrated_concepts: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    unclear_concepts: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    evidence: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    feedback: Mapped[str] = mapped_column(Text, nullable=False, default="")
    scores: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    average_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    followup_areas: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    technical_concepts: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    answer_quality: Mapped[str] = mapped_column(String(16), nullable=False, default="substantive")
    followup_useful: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )


class Transcript(Base):
    __tablename__ = "transcripts"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    session_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("interviews.id", ondelete="CASCADE"), index=True
    )
    speaker: Mapped[str] = mapped_column(String(16), nullable=False)  # interviewer|candidate|system
    message: Mapped[str] = mapped_column(Text, nullable=False)
    question_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    sequence: Mapped[int] = mapped_column(Integer, nullable=False, default=0, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )


class InterviewReport(Base):
    __tablename__ = "interview_reports"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    session_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("interviews.id", ondelete="CASCADE"), unique=True
    )
    summary: Mapped[str] = mapped_column(Text, nullable=False, default="")
    demonstrated_skills: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    unclear_areas: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    evidence: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    verification: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    ended_early: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )

    interview: Mapped[Interview] = relationship(back_populates="report")
