
from typing import Literal

from pydantic import BaseModel, Field


class GeneratedQuestion(BaseModel):
    question_text: str = Field(min_length=5, max_length=600)
    rationale: str = Field(default="", max_length=300)
    topic: str = Field(default="", max_length=150)


class EvaluationScores(BaseModel):
    correctness: float = Field(ge=0, le=5)
    conceptual_understanding: float = Field(ge=0, le=5)
    technical_depth: float = Field(ge=0, le=5)
    problem_solving: float = Field(ge=0, le=5)
    practical_application: float = Field(ge=0, le=5)


class EvidenceItem(BaseModel):
    quote: str
    supports: str = ""


class AnswerEvaluation(BaseModel):
    demonstrated_concepts: list[str] = Field(default_factory=list)
    unclear_concepts: list[str] = Field(default_factory=list)
    evidence: list[EvidenceItem] = Field(default_factory=list)
    feedback: str = ""
    scores: EvaluationScores
    followup_areas: list[str] = Field(default_factory=list)
    answer_quality: Literal[
        "substantive", "thin", "off_topic", "no_answer"
    ] = "substantive"
    followup_useful: bool = False
