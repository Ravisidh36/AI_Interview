from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class InterviewCreate(BaseModel):
    role: str = Field(min_length=2, max_length=200)
    job_description: str = Field(min_length=10)


class InterviewResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    role: str
    job_description: str
    status: str
    ended_early: bool
    created_at: datetime

class ResumeUploadResponse(BaseModel):
    interview_id: str
    filename: str
    extracted_text_length: int
    preview: str
    status: str



class InterviewPlanResponse(BaseModel):
    interview_id: str
    required_domains: list[str]
    domain_focus: dict
    planned_questions: list[dict]
    candidate_topics: list[str]
    primary_questions_planned: int
    candidate_match: dict
