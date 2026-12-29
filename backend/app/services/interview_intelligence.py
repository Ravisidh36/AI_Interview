from typing import Any

from app.agents.supervisor import SupervisorAgent
from app.llm.provider import LLMProvider
from app.schemas.llm import AnswerEvaluation, GeneratedQuestion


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

    return "\n".join(
        f"{item.get('speaker', 'unknown')}: "
        f"{_truncate(item.get('message'), 700)}"
        for item in history[-limit:]
    )


class InterviewIntelligence:
    def __init__(self, provider: LLMProvider):
        self.provider = provider
        self.supervisor = SupervisorAgent(provider)

    def select_specialist(
        self,
        domain: str = "",
        topic: str = "",
        role: str = "",
        job_description: str = "",
    ):
        return self.supervisor.route(
            domain=domain,
            topic=topic,
            role=role,
            job_description=job_description,
        )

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

        agent = self.select_specialist(
            domain, planned_topic, role, job_description
        )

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

PLANNED QUESTION:
{planned_question}

PREVIOUS CONVERSATION:
{_format_history(history)}

Generate exactly ONE interview question.
Make it relevant to the candidate's resume and job description.
"""

        return await agent.generate_structured(
            task=f"{agent.key}_question_generation",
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

        agent = self.select_specialist(
            question.get("domain", ""),
            question.get("topic", ""),
            role,
            job_description,
        )

        prompt = f"""
ROLE:
{role}

JOB DESCRIPTION:
{_truncate(job_description, 1800)}

QUESTION:
{question.get('question_text', '')}

QUESTION DOMAIN:
{question.get('domain', '')}

PREVIOUS CONVERSATION:
{_format_history(history, limit=8)}

CANDIDATE ANSWER:
\"\"\"
{_truncate(answer_text, 8000)}
\"\"\"

Evaluate strictly using these dimensions, each scored from 0 to 5:
- correctness
- conceptual_understanding
- technical_depth
- problem_solving
- practical_application

Do not reward buzzwords without explanation.
Identify demonstrated concepts, missing concepts and misconceptions.
Evidence quotes must be exact substrings of the candidate's answer.
Mark empty answers as no_answer, irrelevant answers as off_topic,
and superficial answers as thin.
Suggest at most three useful follow-up areas.
"""

        return await agent.generate_structured(
            task=f"{agent.key}_answer_evaluation",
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

        agent = self.select_specialist(
            question.get("domain", ""),
            question.get("topic", ""),
            role,
            job_description,
        )

        areas = evaluation.followup_areas or evaluation.unclear_concepts

        prompt = f"""
ROLE:
{role}

ORIGINAL QUESTION:
{question.get('question_text', '')}

CANDIDATE ANSWER:
{_truncate(answer_text, 5000)}

EVALUATION:
Demonstrated concepts: {evaluation.demonstrated_concepts}
Unclear concepts: {evaluation.unclear_concepts}
Suggested probing areas: {areas}
Scores: {evaluation.scores.model_dump()}

PREVIOUS CONVERSATION:
{_format_history(history, limit=8)}

Generate exactly ONE specific follow-up question.
It must refer to the candidate's actual answer.
Probe reasoning, implementation, trade-offs or edge cases.
Do not repeat the original question.
"""

        return await agent.generate_structured(
            task=f"{agent.key}_followup_generation",
            prompt=prompt,
            schema=GeneratedQuestion,
            temperature=0.4,
        )


def evaluation_to_record(
    evaluation: AnswerEvaluation,
    answer_text: str,
) -> dict[str, Any]:
    """Convert AI evaluation into a record with verified evidence."""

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