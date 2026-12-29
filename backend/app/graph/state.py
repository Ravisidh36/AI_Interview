"""Typed state passed between interview graph nodes."""

from typing import Any, NotRequired, TypedDict


class InterviewState(TypedDict, total=False):
    # Immutable interview context rebuilt by the service from the database.
    session_id: str
    role: str
    job_description: str
    resume_profile: dict[str, Any]
    required_domains: list[str]
    planned_questions: list[dict[str, Any]]

    # Per-turn input. The service sets one of: start, answer, skip, end.
    pending_action: str
    answer_text: str
    answer_source: str
    started_at: float

    # Conversation and progression state.
    conversation_history: list[dict[str, str]]
    plan_index: int
    primary_questions_asked: int
    total_questions_asked: int
    total_followups: int
    followups_for_current: int
    current_domain: str
    current_question: dict[str, Any]
    root_question: dict[str, Any]
    latest_answer: str
    latest_evaluation: dict[str, Any]
    evaluations: list[dict[str, Any]]

    # Limits are supplied by the service/configuration.
    max_primary_questions: int
    max_followups_per_question: int
    max_total_followups: int
    max_duration_seconds: int

    # Output consumed by the API/service layer.
    next_action: str
    interview_status: str
    ended_early: bool
    finish_reason: str
    final_report: dict[str, Any]
