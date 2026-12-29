"""Candidate profile API schemas."""

from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field


class CandidateProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    session_id: str
    summary: str
    skills: list[str] = Field(default_factory=list)
    technologies: list[str] = Field(default_factory=list)
    projects: list[str] = Field(default_factory=list)
    experience: list[dict] = Field(default_factory=list)
    achievements: list[str] = Field(default_factory=list)
    claims_to_verify: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    extraction_method: str
    resume_text_length: int
    created_at: datetime