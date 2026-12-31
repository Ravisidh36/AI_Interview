"""Deterministic interview routing and hard-limit checks."""

import time
from typing import Any


def elapsed_seconds(state: dict[str, Any]) -> float:
    started_at = state.get("started_at")
    if not started_at:
        return 0.0
    return max(0.0, time.time() - float(started_at))


def time_limit_reached(state: dict[str, Any]) -> bool:
    return elapsed_seconds(state) >= int(state.get("max_duration_seconds", 900))


def route_entry(state: dict[str, Any]) -> str:
    action = state.get("pending_action", "start")
    if action in {"start", "answer", "skip", "end"}:
        return action
    raise ValueError(f"Unsupported interview action: {action}")


def route_after_evaluation(state: dict[str, Any]) -> str:
    # The primary-question cap must not suppress follow-ups on the final
    # permitted primary question. It is checked when selecting the next primary.
    if time_limit_reached(state):
        state["finish_reason"] = "time_limit"
        state["ended_early"] = True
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
