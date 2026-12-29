
from typing import Any

from app.llm.provider import LLMProvider
from app.schemas.llm import (
    AnswerEvaluation,
    GeneratedQuestion,
)


QUESTION_SYSTEM = """
You are an experienced technical interviewer conducting a realistic,
role-specific interview.

Generate exactly ONE question for the candidate.

Rules:
- Use the job description and candidate resume as context.
- Ask about the planned technical topic.
- Prefer practical reasoning, implementation, trade-offs and real examples.
- Adjust difficulty to the candidate's demonstrated background.
- Never repeat a question already asked.
- Do not give hints or reveal the expected answer.
- Keep the question natural and concise.
- Return only data matching the requested schema.
"""

EVALUATION_SYSTEM = """
You are a strict but fair technical interview evaluator.

Evaluate only what the candidate actually said.

Score each dimension from 0 to 5:
- correctness: factual and technical accuracy
- conceptual_understanding: understanding of why and how
- technical_depth: implementation details and trade-offs
- problem_solving: reasoning, alternatives and edge cases
- practical_application: real-world application and examples

Rules:
- Do not reward unexplained buzzwords.
- Identify correctly demonstrated concepts.
- Identify missing, vague or incorrect concepts.
- Evidence quotes must be copied exactly from the candidate's answer.
- Never invent evidence or claim the candidate said something they did not.
- Mark empty answers as no_answer.
- Mark irrelevant answers as off_topic.
- Mark superficial answers as thin.
- A follow-up is useful only if it can reveal meaningful additional information.
- Suggest at most three concrete follow-up areas.
- Return only data matching the requested schema.
"""


def _truncate(value: Any, limit: int) -> str:
    return str(value or "")[:limit]


def _format_profile(profile: dict[str, Any]) -> str:
    if not profile:
        return "No resume profile available."

    return "\n".join([
        f"Summary: {_truncate(profile.get('summary'), 700)}",
        f"Skills: {', '.join(str(x) for x in (profile.get('skills') or [])[:30])}",
        f"Technologies: {', '.join(str(x) for x in (profile.get('technologies') or [])[:30])}",
        f"Projects: {str(profile.get('projects') or [])[:1800]}",
        f"Experience: {str(profile.get('experience') or [])[:1200]}",
        f"Achievements: {str(profile.get('achievements') or [])[:1000]}",
        f"Claims to verify: {str(profile.get('claims_to_verify') or [])[:1000]}",
    ])


def _format_history(
    history: list[dict[str, Any]] | None,
    limit: int = 12,
) -> str:
    if not history:
        return "No previous conversation."

    lines = []
    for item in history[-limit:]:
        speaker = item.get("speaker", "unknown")
        message = _truncate(item.get("message"), 700)
        lines.append(f"{speaker}: {message}")

    return "\n".join(lines)


class InterviewIntelligence:
    def __init__(self, provider: LLMProvider):
        self.provider = provider

    async def generate_question(
        self,
        *,
        role: str,
        job_description: str,
        resume_profile: dict[str, Any],
        domain: str,
        planned_topic: str,
        planned_question: str = "",
        history: list[dict[str, Any]] | None = None,
    ) -> GeneratedQuestion:
        prompt = f"""
ROLE:
{role}

JOB DESCRIPTION:
{_truncate(job_description, 2500)}

CANDIDATE RESUME:
{_format_profile(resume_profile)}

TARGET DOMAIN:
{domain}

PLANNED TOPIC:
{planned_topic}

PLANNED QUESTION (guidance, not necessarily exact wording):
{planned_question}

PREVIOUS CONVERSATION:
{_format_history(history)}

Generate the next appropriate interview question.
Ask exactly one question.
"""

        return await self.provider.generate_structured(
            task="interview_question_generation",
            system_instruction=QUESTION_SYSTEM,
            prompt=prompt,
            schema=GeneratedQuestion,
            temperature=0.5,
        )

    async def evaluate_answer(
        self,
        *,
        role: str,
        job_description: str,
        question: dict[str, Any],
        answer_text: str,
        history: list[dict[str, Any]] | None = None,
    ) -> AnswerEvaluation:
        prompt = f"""
ROLE:
{role}

JOB DESCRIPTION:
{_truncate(job_description, 1800)}

QUESTION:
{question.get('question_text', '')}

QUESTION DOMAIN:
{question.get('domain', 'general')}

PREVIOUS CONVERSATION:
{_format_history(history, limit=8)}

CANDIDATE ANSWER:
\"\"\"
{_truncate(answer_text, 8000)}
\"\"\"

Evaluate this answer using the scoring rubric.
"""

        return await self.provider.generate_structured(
            task="answer_evaluation",
            system_instruction=EVALUATION_SYSTEM,
            prompt=prompt,
            schema=AnswerEvaluation,
            temperature=0.1,
        )

    async def generate_followup(
        self,
        *,
        role: str,
        job_description: str,
        question: dict[str, Any],
        answer_text: str,
        evaluation: AnswerEvaluation,
        history: list[dict[str, Any]] | None = None,
    ) -> GeneratedQuestion:
        areas = evaluation.followup_areas or evaluation.unclear_concepts

        prompt = f"""
ROLE:
{role}

JOB DESCRIPTION:
{_truncate(job_description, 1500)}

ORIGINAL QUESTION:
{question.get('question_text', '')}

CANDIDATE ANSWER:
\"\"\"
{_truncate(answer_text, 5000)}
\"\"\"

EVALUATION:
Demonstrated concepts: {evaluation.demonstrated_concepts}
Unclear concepts: {evaluation.unclear_concepts}
Suggested probing areas: {areas}
Scores: {evaluation.scores.model_dump()}

PREVIOUS CONVERSATION:
{_format_history(history, limit=8)}

Generate ONE specific follow-up question.
It must refer to something in the candidate's actual answer.
Probe reasoning, implementation, trade-offs, missing details or edge cases.
Do not repeat the original question.
"""

        return await self.provider.generate_structured(
            task="contextual_followup_generation",
            system_instruction=QUESTION_SYSTEM,
            prompt=prompt,
            schema=GeneratedQuestion,
            temperature=0.4,
        )



def evaluation_to_record(
    evaluation: AnswerEvaluation,
    answer_text: str,
) -> dict[str, Any]:
    """Convert AI evaluation into a record with verified evidence."""

    # Only retain evidence that appears verbatim in the answer.
    verified_evidence = []

    for item in evaluation.evidence:
        quote = item.quote.strip()

        if quote and quote in answer_text:
            verified_evidence.append({
                "quote": quote,
                "supports": item.supports[:200],
            })

        if len(verified_evidence) == 4:
            break

    scores = evaluation.scores.model_dump()
    average_score = round(sum(scores.values()) / len(scores), 2)

    return {
        "demonstrated_concepts": evaluation.demonstrated_concepts[:10],
        "unclear_concepts": evaluation.unclear_concepts[:10],
        "evidence": verified_evidence,
        "feedback": evaluation.feedback[:600],
        "scores": scores,
        "average_score": average_score,
        "followup_areas": evaluation.followup_areas[:3],
        "answer_quality": evaluation.answer_quality,
        "followup_useful": evaluation.followup_useful,
    }

