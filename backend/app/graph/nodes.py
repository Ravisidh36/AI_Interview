
"""LLM-backed interview nodes. Database writes stay in the service layer."""

from typing import Any

from app.graph.routing import time_limit_reached
from app.services.interview_intelligence import (
    InterviewIntelligence,
    evaluation_to_record,
)


def build_nodes(
    intelligence: InterviewIntelligence,
    settings: Any,
) -> dict[str, Any]:

    async def next_question(state: dict[str, Any]) -> dict[str, Any]:
        """Generate the next primary question from the interview plan."""

        # Hard duration limit.
        if time_limit_reached(state):
            return {
                "current_question": {},
                "next_action": "finish",
                "interview_status": "completed",
                "finish_reason": "time_limit",
                "ended_early": True,
            }

        # Maximum primary question limit.
        if int(state.get("primary_questions_asked", 0)) >= int(
            state.get("max_primary_questions", 10)
        ):
            return {
                "current_question": {},
                "next_action": "finish",
                "interview_status": "completed",
                "finish_reason": "primary_question_limit",
            }

        # Get the next planned topic.
        questions = state.get("planned_questions") or []
        index = int(state.get("plan_index", 0))

        if index >= len(questions):
            return {
                "current_question": {},
                "next_action": "finish",
                "interview_status": "completed",
                "finish_reason": "question_plan_exhausted",
            }

        plan_item = questions[index]

        domain = str(plan_item.get("domain") or "general")
        topic = str(plan_item.get("topic") or domain)

        # Generate an actual interview question using the LLM.
        generated = await intelligence.generate_question(
            role=state["role"],
            job_description=state["job_description"],
            resume_profile=state.get("resume_profile") or {},
            domain=domain,
            planned_topic=topic,
            planned_question=str(plan_item.get("question") or ""),
            history=state.get("conversation_history") or [],
        )

        question = {
            "question_text": generated.question_text,
            "domain": domain,
            "topic": generated.topic or topic,
            "rationale": generated.rationale,
            "question_type": "primary",
            "sequence_number": int(
                state.get("total_questions_asked", 0)
            ) + 1,
        }

        history = list(state.get("conversation_history") or [])
        history.append({
            "speaker": "interviewer",
            "message": question["question_text"],
        })

        return {
            "current_question": question,
            "root_question": question,
            "current_domain": domain,
            "conversation_history": history,
            "plan_index": index + 1,
            "primary_questions_asked": int(
                state.get("primary_questions_asked", 0)
            ) + 1,
            "total_questions_asked": int(
                state.get("total_questions_asked", 0)
            ) + 1,
            "followups_for_current": 0,
            "next_action": "ask_question",
        }

    async def evaluate_answer(state: dict[str, Any]) -> dict[str, Any]:
        """Evaluate the candidate's answer using the LLM."""

        answer = str(state.get("answer_text") or "").strip()

        if len(answer) > int(
            getattr(settings, "max_answer_chars", 8000)
        ):
            raise ValueError(
                "Answer exceeds the configured character limit."
            )

        evaluation = await intelligence.evaluate_answer(
            role=state["role"],
            job_description=state["job_description"],
            question=state.get("current_question") or {},
            answer_text=answer,
            history=state.get("conversation_history") or [],
        )

        # Validate and normalize the evaluation.
        record = evaluation_to_record(evaluation, answer)

        history = list(state.get("conversation_history") or [])
        history.append({
            "speaker": "candidate",
            "message": answer,
        })

        evaluations = list(state.get("evaluations") or [])
        evaluations.append({
            "question": state.get("current_question") or {},
            "answer": answer,
            **record,
        })

        return {
            "latest_answer": answer,
            "latest_evaluation": record,
            "evaluations": evaluations,
            "conversation_history": history,
            "next_action": "evaluated",
        }

    async def followup_question(state: dict[str, Any]) -> dict[str, Any]:
        """Generate a contextual follow-up based on the candidate's answer."""

        from app.schemas.llm import AnswerEvaluation

        evaluation_data = state.get("latest_evaluation") or {}

        # Revalidate the evaluation before passing it to the intelligence layer.
        evaluation = AnswerEvaluation.model_validate(evaluation_data)

        generated = await intelligence.generate_followup(
            role=state["role"],
            job_description=state["job_description"],
            question=state.get("current_question") or {},
            answer_text=str(state.get("latest_answer") or ""),
            evaluation=evaluation,
            history=state.get("conversation_history") or [],
        )

        previous = state.get("current_question") or {}

        question = {
            "question_text": generated.question_text,
            "domain": previous.get(
                "domain",
                state.get("current_domain", "general"),
            ),
            "topic": generated.topic or previous.get("topic", ""),
            "rationale": generated.rationale,
            "question_type": "followup",
            "parent_question": state.get("root_question") or previous,
            "sequence_number": int(
                state.get("total_questions_asked", 0)
            ) + 1,
        }

        history = list(state.get("conversation_history") or [])
        history.append({
            "speaker": "interviewer",
            "message": question["question_text"],
        })

        return {
            "current_question": question,
            "conversation_history": history,
            "followups_for_current": int(
                state.get("followups_for_current", 0)
            ) + 1,
            "total_followups": int(
                state.get("total_followups", 0)
            ) + 1,
            "total_questions_asked": int(
                state.get("total_questions_asked", 0)
            ) + 1,
            "next_action": "ask_question",
        }

    def skip_current(state: dict[str, Any]) -> dict[str, Any]:
        """Record a skipped question in conversation history."""

        history = list(state.get("conversation_history") or [])

        history.append({
            "speaker": "system",
            "message": "Candidate skipped the question.",
        })

        return {
            "conversation_history": history,
            "next_action": "skipped",
        }

    def finish(state: dict[str, Any]) -> dict[str, Any]:
        """Terminate the interview without retaining a stale question."""

        return {
            "current_question": {},
            "interview_status": "completed",
            "next_action": "completed",
            "finish_reason": state.get(
                "finish_reason",
                "ended_by_candidate",
            ),
            "ended_early": bool(state.get("ended_early", False)),
        }

    return {
        "next_question": next_question,
        "evaluate_answer": evaluate_answer,
        "followup_question": followup_question,
        "skip_current": skip_current,
        "finish": finish,
    }
