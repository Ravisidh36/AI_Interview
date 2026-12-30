"""Deterministic validation and normalization of AI interview evaluations."""

from typing import Any

from app.schemas.llm import AnswerEvaluation


SCORE_FIELDS = (
    "correctness",
    "conceptual_understanding",
    "technical_depth",
    "problem_solving",
    "practical_application",
)


def _unique_strings(values: list[str], limit: int = 10) -> list[str]:
    result = []
    seen = set()

    for value in values:
        cleaned = str(value).strip()
        key = cleaned.casefold()

        if cleaned and key not in seen:
            result.append(cleaned[:200])
            seen.add(key)

        if len(result) >= limit:
            break

    return result


def validate_evaluation(
    evaluation: AnswerEvaluation,
    answer_text: str,
) -> dict[str, Any]:
    """Validate evidence and normalize an LLM evaluation."""

    answer = answer_text.strip()

    # An empty answer cannot demonstrate technical ability.
    if not answer:
        return {
            "demonstrated_concepts": [],
            "unclear_concepts": [],
            "evidence": [],
            "feedback": "No answer was provided.",
            "scores": {field: 0.0 for field in SCORE_FIELDS},
            "average_score": 0.0,
            "followup_areas": [],
            "answer_quality": "no_answer",
            "followup_useful": False,
        }

    # Keep only evidence that literally exists in the candidate's answer.
    verified_evidence = []
    seen_quotes = set()

    for item in evaluation.evidence:
        quote = item.quote.strip()

        if (
            quote
            and quote in answer
            and quote.casefold() not in seen_quotes
        ):
            verified_evidence.append({
                "quote": quote[:500],
                "supports": item.supports.strip()[:200],
            })
            seen_quotes.add(quote.casefold())

        if len(verified_evidence) == 4:
            break

    scores = {
        field: round(
            min(5.0, max(0.0, float(getattr(evaluation.scores, field)))),
            2,
        )
        for field in SCORE_FIELDS
    }

    quality = evaluation.answer_quality
    if quality == "off_topic":
        scores = {field: min(value, 1.0) for field, value in scores.items()}

    average_score = round(
        sum(scores.values()) / len(SCORE_FIELDS), 2
    )

    if quality in {"off_topic", "no_answer"}:
        followup_useful = False
        followup_areas = []
    else:
        followup_useful = bool(evaluation.followup_useful)
        followup_areas = (
            _unique_strings(evaluation.followup_areas, 3)
            if followup_useful
            else []
        )

        # A follow-up without an actual probing area is not useful.
        if not followup_areas:
            followup_useful = False

    return {
        "demonstrated_concepts": _unique_strings(
            evaluation.demonstrated_concepts
        ),
        "unclear_concepts": _unique_strings(
            evaluation.unclear_concepts
        ),
        "evidence": verified_evidence,
        "feedback": evaluation.feedback.strip()[:600],
        "scores": scores,
        "average_score": average_score,
        "followup_areas": followup_areas,
        "answer_quality": quality,
        "followup_useful": followup_useful,
    }