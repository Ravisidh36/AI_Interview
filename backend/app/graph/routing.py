"""Deterministic interview routing and hard-limit checks."""

import time
from typing import Any


def elapsed_seconds(state: dict[str, Any]) -> float:
    started_at = state.get("started_at")
    if not started_at:
        return 0.0
    return max(0.0, time.time() - float(started_at))


def limit_reached(state: dict[str, Any]) -> str | None:
    if elapsed_seconds(state) >= int(state.get("max_duration_seconds", 900)):
        return "time_limit"
    if int(state.get("primary_questions_asked", 0)) >= int(
        state.get("max_primary_questions", 10)
    ) and int(state.get("followups_for_current", 0)) == 0:
        return "primary_question_limit"
    return None


def route_entry(state: dict[str, Any]) -> str:
    action = state.get("pending_action", "start")
    if action in {"start", "answer", "skip", "end"}:
        return action
    raise ValueError(f"Unsupported interview action: {action}")


def route_after_evaluation(state: dict[str, Any]) -> str:
    reason = limit_reached(state)
    if reason:
        return "finish"

    evaluation = state.get("latest_evaluation") or {}
    can_follow_up = (
        bool(evaluation.get("followup_useful"))
        and evaluation.get("answer_quality") not in {"off_topic", "no_answer"}
        and int(state.get("followups_for_current", 0))
            < int(state.get("max_followups_per_question", 2))
        and int(state.get("total_followups", 0))
            < int(state.get("max_total_followups", 6))
    )
    return "followup" if can_follow_up else "next_question"
