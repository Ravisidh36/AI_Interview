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
    "sql": [
        "mysql", "postgresql", "postgres", "sql server", "mssql",
        "oracle sql", "pl/sql", "t-sql",
    ],
    "excel": [
        "ms excel", "microsoft excel", "spreadsheets", "spreadsheet",
        "google sheets",
    ],
    "ms excel": [
        "excel", "microsoft excel", "spreadsheets", "spreadsheet",
        "google sheets",
    ],
    "accounting": ["accountancy", "accounts", "bookkeeping"],
    "accountancy": ["accounting", "accounts", "bookkeeping"],
    "accountings": ["accounting", "accounts", "bookkeeping"],
    "bookkeeping": ["accounting", "accounts"],
    "billing": ["invoicing", "invoices", "invoice generation", "bill generation"],
    "bills": ["billing", "invoicing", "invoices"],
    "invoicing": ["billing", "invoices", "invoice generation"],
    "invoice": ["invoicing", "billing", "invoices"],
    "invoices": ["invoicing", "billing", "invoice generation"],
    "balance sheet": ["balance sheets", "financial statements"],
    "balance sheets": ["balance sheet", "financial statements"],
    "reconciliation": ["reconcile", "reconciling"],
    "reconcile": ["reconciliation", "reconciling"],
    "record keeping": ["record management", "records management", "records"],
    "records management": ["record keeping", "record management", "records"],
    "record management": ["record keeping", "records management", "records"],
    "records": ["record keeping", "record management", "records management", "data entry"],
    "data entry": ["record management", "records management"],
    "problem solving": ["problem-solving", "logical reasoning"],
    "communication": ["communication skills"],
    "customer service": ["customer support", "customer handling", "client servicing"],
    "inventory": ["stock", "stock records"],
    "stock": ["inventory", "stock records"],
}


def normalize(value: str) -> str:
    text = str(value or "").lower()
    text = re.sub(r"[^a-z0-9+#]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def _contains(normalized_text: str, normalized_term: str) -> bool:
    if not normalized_term:
        return False
    pattern = (
        r"(?<![a-z0-9+#])"
        + re.escape(normalized_term)
        + r"(?![a-z0-9+#])"
    )
    return bool(re.search(pattern, normalized_text))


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
            *[str(item) for item in profile.projects],
            *profile.achievements,
            *[str(item) for item in profile.experience],
        ]

        resume_text = normalize(" ".join(str(part) for part in resume_text_parts))

        resume_terms = {
            normalize(item)
            for item in [*profile.skills, *profile.technologies]
            if normalize(item)
        }

        def has_evidence(skill: str) -> bool:
            key = normalize(skill)
            if not key:
                return False

            if key in resume_terms:
                return True

            # Single-character skills such as "C" must come from the skills
            # list, not from any resume word that contains the letter.
            if len(key) > 1 and _contains(resume_text, key):
                return True

            aliases = SKILL_ALIASES.get(str(skill).strip().lower(), [])
            aliases = aliases + SKILL_ALIASES.get(key, [])

            for alias in aliases:
                alias_key = normalize(alias)
                if not alias_key:
                    continue
                if alias_key in resume_terms:
                    return True
                if len(alias_key) > 1 and _contains(resume_text, alias_key):
                    return True
            return False

        matched = []
        missing = []
        preferred_matched = []
        preferred_missing = []

        for skill in jd_analysis.get("required_skills", []):
            if has_evidence(skill):
                matched.append(skill)
            else:
                missing.append(skill)

        for skill in jd_analysis.get("preferred_skills", []):
            if has_evidence(skill):
                preferred_matched.append(skill)
            else:
                preferred_missing.append(skill)

        project_evidence = []

        for project in profile.projects:
            project_text = normalize(str(project))

            relevant_skills = [
                skill
                for skill in (
                    jd_analysis.get("required_skills", [])
                    + jd_analysis.get("preferred_skills", [])
                )
                if _contains(project_text, normalize(skill))
                or any(
                    _contains(project_text, normalize(alias))
                    for alias in SKILL_ALIASES.get(str(skill).strip().lower(), [])
                    if len(normalize(alias)) > 1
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
