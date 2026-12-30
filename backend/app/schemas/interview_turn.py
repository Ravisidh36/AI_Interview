from pydantic import BaseModel, Field
from typing import Literal


class SubmitAnswerRequest(BaseModel):
    answer_text: str = Field(max_length=8000)
    request_id: str = Field(min_length=8, max_length=64)
    source: Literal["text", "voice"] = "text"


class InterviewQuestionResponse(BaseModel):
    id: str
    question_text: str
    domain: str
    topic: str | None = None
    rationale: str | None = None
    question_type: str
    sequence_number: int


class EvaluationResponse(BaseModel):
    demonstrated_concepts: list[str] = []
    unclear_concepts: list[str] = []
    evidence: list[dict] = []
    feedback: str = ""
    scores: dict = {}
    average_score: float = 0.0
    followup_areas: list[str] = []
    answer_quality: str = "substantive"
    followup_useful: bool = False


class InterviewTurnResponse(BaseModel):
    interview_id: str
    status: str
    action: str
    question: InterviewQuestionResponse | None = None
    evaluation: EvaluationResponse | None = None
    finish_reason: str | None = None
    ended_early: bool = False
    

class QuestionClarificationResponse(BaseModel):
    explanation: str = Field(min_length=1, max_length=1200)
