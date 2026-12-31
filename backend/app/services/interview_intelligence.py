from typing import Any

from app.agents.supervisor import SupervisorAgent
from app.llm.provider import LLMProvider
from app.schemas.llm import AnswerEvaluation, GeneratedQuestion
from app.services.evaluation_validator import validate_evaluation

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

Generate exactly ONE focused interview question.
Keep it conversational and suitable for spoken delivery.
Ask only ONE thing at a time: do not combine a project walkthrough with architecture, implementation details, trade-offs, challenges, and outcomes in the same question.
Avoid compound questions, multi-part lists, and questions joined by "and".
Prefer one clear question of no more than 25 words. If deeper exploration is needed, ask follow-up questions after the candidate answers.
For the opening question, begin with a brief, natural invitation rather than abruptly demanding a detailed technical explanation.
Make it relevant to the candidate's resume and job description.
"""

        generated = await agent.generate_structured(
            task=f"{agent.key}_question_generation",
            prompt=prompt,
            schema=GeneratedQuestion,
            temperature=0.3,
        )

        # Deterministic quality gate: keep the generated question on the planned
        # competency, reject duplicates and fall back to the authored plan text.
        question_text = generated.question_text.strip()
        normalized = " ".join(question_text.casefold().split())
        previous_questions = {
            " ".join(str(item.get("message", "")).casefold().split())
            for item in (history or [])
            if item.get("speaker") == "interviewer"
        }
        topic_terms = {
            token for token in planned_topic.casefold().replace("-", " ").split()
            if len(token) >= 4 and token not in {"using", "with", "from", "your", "and", "the"}
        }
        question_terms = set(normalized.replace("?", " ").replace(",", " ").split())
        topic_match = not topic_terms or bool(topic_terms & question_terms)
        duplicate = normalized in previous_questions
        invalid_shape = len(question_text) < 12 or len(question_text) > 300 or "?" not in question_text
        if duplicate or invalid_shape or not topic_match:
            question_text = planned_question.strip() or (
                f"Can you explain {planned_topic} and describe a practical example?"
            )
            generated.question_text = question_text
            generated.rationale = (
                "Used the validated interview-plan question because the generated "
                "variant did not pass relevance or duplication checks."
            )
        return generated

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

Scoring anchors (apply separately to each dimension):
- 0: no relevant attempt or wholly incorrect.
- 1: major misconceptions; cannot explain the basic idea.
- 2: partially correct, but important gaps or unsupported claims.
- 3: broadly correct fundamentals; limited depth, examples or trade-off reasoning.
- 4: accurate, clear explanation with relevant detail and a sound example or trade-off.
- 5: rigorous, precise explanation that handles assumptions, edge cases and trade-offs exceptionally well.

Calibration rules:
- Score only what the candidate actually said; never infer knowledge from the resume.
- A concise correct answer can score highly when the question asks for a concise fact.
- Do not require production-level detail for an entry-level question.
- A wrong central claim must materially lower correctness and conceptual understanding.
- Do not reward buzzwords, verbosity, grammar, accent or speaking speed.
- Use 3 as the baseline for a correct but ordinary answer; reserve 4 and 5 for demonstrated depth.
- Evidence quotes must be exact substrings of the candidate answer.
- Off-topic answers must receive scores no higher than 1 in any dimension.
- Evaluate each dimension independently and explain material deductions.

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
    return validate_evaluation(evaluation, answer_text)