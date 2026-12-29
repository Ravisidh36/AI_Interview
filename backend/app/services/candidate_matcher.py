
"""Match candidate resume information against job requirements."""

import re
from typing import Any


SKILL_ALIASES = {
    "dsa": [
        "data structures and algorithms",
        "leetcode",
        "competitive programming",
        "algorithmic problem solving",
    ],
    "programming": [
        "programming",
        "coding",
        "software development",
    ],
}


def normalize(value: str) -> str:
    return re.sub(r"[^a-z0-9+#.]", "", value.lower())


class CandidateMatcher:

    def match(
        self,
        profile: Any,
        jd_analysis: dict,
    ) -> dict:

        resume_text_parts = [
            profile.summary or "",
            *profile.skills,
            *profile.technologies,
            *profile.projects,
            *profile.achievements,
            *[
                str(item)
                for item in profile.experience
            ],
        ]

        resume_text = " ".join(resume_text_parts).lower()

        resume_terms = {
            normalize(item)
            for item in profile.skills + profile.technologies
        }

        def has_evidence(skill: str) -> bool:
            normalized_skill = normalize(skill)

            if normalized_skill in resume_terms:
                return True

            if skill.lower() in resume_text:
                return True

            aliases = SKILL_ALIASES.get(skill.lower(), [])

            return any(
                alias.lower() in resume_text
                for alias in aliases
            )

        matched = []
        missing = []
        preferred_matched = []
        preferred_missing = []

        for skill in jd_analysis["required_skills"]:
            if has_evidence(skill):
                matched.append(skill)
            else:
                missing.append(skill)

        for skill in jd_analysis["preferred_skills"]:
            if has_evidence(skill):
                preferred_matched.append(skill)
            else:
                preferred_missing.append(skill)

        project_evidence = []

        for project in profile.projects:
            project_text = str(project).lower()

            relevant_skills = [
                skill
                for skill in (
                    jd_analysis["required_skills"]
                    + jd_analysis["preferred_skills"]
                )
                if (
                    skill.lower() in project_text
                    or any(
                        alias.lower() in project_text
                        for alias in SKILL_ALIASES.get(
                            skill.lower(), []
                        )
                    )
                )
            ]

            if relevant_skills:
                project_evidence.append({
                    "project": str(project).split("\n", 1)[0],
                    "relevant_skills": relevant_skills,
                })

        return {
            "matched_skills": matched,
            "missing_skills": missing,
            "preferred_matched": preferred_matched,
            "preferred_missing": preferred_missing,
            "project_evidence": project_evidence,
        }


candidate_matcher = CandidateMatcher()
