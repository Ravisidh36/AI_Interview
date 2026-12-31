"""Create a deterministic, role-relevant adaptive interview question plan."""

import re
from typing import Any

from app.agents.supervisor import SupervisorAgent
from app.services.jd_analyzer import ROLE_DOMAINS, SOFTWARE_DOMAINS


DOMAIN_QUESTIONS = {
    "programming": "Explain how you would solve a practical programming problem involving {topic}. Discuss your approach and its complexity.",
    "dsa": "Explain an algorithmic approach to a problem involving {topic}. What is its time and space complexity?",
    "backend": "How would you design and implement a backend feature using {topic}? Explain the architecture and important decisions.",
    "databases": "Explain how you would use {topic} in a real work task. Describe the steps you would take and how you would check the results.",
    "ai_ml": "Explain the concepts behind {topic} and describe how you would apply them in a practical system.",
    "data_engineering": "How would you build a reliable data pipeline involving {topic}? Discuss processing, failures and scalability.",
    "cloud_devops": "How would you deploy and maintain an application using {topic}? Explain the important operational considerations.",
    "systems": "Explain how {topic} works and describe a practical engineering problem where it matters.",
    "web": "How would you build a web application feature using {topic}? Explain the frontend and backend interactions.",
    "projects": "Walk me through your project '{topic}'. Explain your architecture, your individual contribution and the biggest technical challenge.",
    "finance_accounting": "How would you handle {topic} accurately in day-to-day financial work? Walk me through your process and the checks you use.",
    "billing_invoicing": "Describe how you would create and verify {topic} in a typical billing process. How do you avoid and catch errors?",
    "spreadsheets": "How do you use {topic} to organise, calculate and check work data? Give a practical example.",
    "records_admin": "How would you keep {topic} accurate and easy to find? Explain your process for checking records.",
    "operations": "How would you handle {topic} in daily operations? Explain how you prioritise and coordinate the work.",
    "customer_service": "How would you handle {topic} with a customer who is upset or in a hurry? Walk me through your approach.",
    "sales_marketing": "How would you approach {topic} to reach a sales or marketing goal? Give a practical example.",
    "human_resources": "How would you handle {topic} in a fair and organised way? Walk me through your approach.",
    "logistics_inventory": "How would you manage {topic} to keep stock and deliveries accurate? Explain your process.",
    "healthcare_support": "How would you handle {topic} while keeping patient safety and records accurate?",
    "education_training": "How would you approach {topic} to help learners make progress? Give a practical example.",
    "role_expectations": "Tell me about {topic}. Give a practical example and explain your approach.",
    "role_skills": "Tell me about your experience with {topic}. Give a practical example and explain how you use it.",
}

GENERIC_QUESTION = "Tell me about {topic}. Give a practical example and explain your approach."
RESPONSIBILITY_QUESTION = "Describe how you would handle this duty in the role: {topic}. Walk me through your approach and the checks you use."

def _norm(value: Any) -> str:
    text = str(value or "").lower()
    text = re.sub(r"[^a-z0-9+#]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def _phrase_in(normalized_text: str, normalized_phrase: str) -> bool:
    if not normalized_phrase:
        return False
    pattern = (
        r"(?<![a-z0-9+#])"
        + re.escape(normalized_phrase)
        + r"(?![a-z0-9+#])"
    )
    return bool(re.search(pattern, normalized_text))


class InterviewPlanner:

    def plan(
        self,
        jd_analysis: dict[str, Any],
        candidate_match: dict[str, Any],
        profile: Any,
        total_questions: int = 6,
        role: str = "",
    ) -> dict[str, Any]:
        """Build a plan from job-description duties and skills first.

        DSA, systems, networking or backend topics appear only when the job
        description mentions them. Resume evidence fills remaining slots, and
        role-neutral questions fill any slots still open.
        """
        domains = jd_analysis.get("domains") or {}
        matched = {_norm(skill) for skill in (candidate_match.get("matched_skills") or [])}
        missing = {_norm(skill) for skill in (candidate_match.get("missing_skills") or [])}
        project_evidence = candidate_match.get("project_evidence") or []
        limit = max(1, min(int(total_questions or 6), 6))

        responsibilities: list[str] = []
        for item in (jd_analysis.get("responsibilities") or []):
            topic = self._clean_topic(item)
            if topic and all(_norm(topic) != _norm(existing) for existing in responsibilities):
                responsibilities.append(topic)
        responsibilities = responsibilities[:3]

        domain_focus: dict[str, Any] = {}
        jd_candidates: list[dict[str, Any]] = []

        for domain, skills in domains.items():
            skills = [str(skill) for skill in (skills or []) if str(skill).strip()]
            matched_skills = [skill for skill in skills if _norm(skill) in matched]
            missing_skills = [skill for skill in skills if _norm(skill) in missing]
            domain_focus[domain] = {
                "required_skills": skills,
                "matched_skills": matched_skills,
                "missing_skills": missing_skills,
                "priority": len(missing_skills) * 2 + len(matched_skills),
            }
            for skill in skills:
                is_missing = _norm(skill) in missing
                jd_candidates.append({
                    "domain": domain,
                    "topic": skill,
                    "priority": 4 if is_missing else 3,
                    "rationale": (
                        "Required job skill not explicitly demonstrated in the resume."
                        if is_missing
                        else "Verify the candidate's claimed job-relevant knowledge."
                    ),
                    "source": "job_description",
                })

        primary_domain = next(iter(domains.keys()), "") or "role_expectations"
        software_role = bool(
            {str(key).lower() for key in domains} & set(SOFTWARE_DOMAINS)
        ) or SupervisorAgent._is_software_role(
            (role or "").lower().replace("-", " ")
        )
        for index, responsibility in enumerate(responsibilities):
            domain = self._responsibility_domain(responsibility, domains) or primary_domain
            jd_candidates.append({
                "domain": domain,
                "topic": responsibility,
                "priority": 5 if index == 0 else 4,
                "rationale": "Explore a core responsibility stated in the job description.",
                "source": "job_description",
                "kind": "responsibility",
            })

        def covered_by_responsibility(skill: str) -> bool:
            key = _norm(skill)
            return bool(key) and any(
                _phrase_in(_norm(responsibility), key)
                for responsibility in responsibilities
            )

        # A duty phrase that already names a skill covers that skill, so it
        # does not need a second, nearly identical question.
        jd_candidates = [
            item for item in jd_candidates
            if item.get("kind") == "responsibility"
            or not covered_by_responsibility(item["topic"])
        ]

        resume_candidates: list[dict[str, Any]] = []
        for evidence in project_evidence:
            project = str(evidence.get("project") or "").strip()
            if project:
                resume_candidates.append({
                    "domain": "projects",
                    "topic": project,
                    "priority": 3,
                    "rationale": "Verify project ownership and practical decisions from the resume.",
                    "source": "resume",
                })
        for project in (getattr(profile, "projects", None) or []):
            name = (
                project.get("name") or project.get("title") or project.get("project_name")
                if isinstance(project, dict)
                else project
            )
            if name and str(name).strip():
                resume_candidates.append({
                    "domain": "projects",
                    "topic": str(name).strip(),
                    "priority": 2,
                    "rationale": "Verify practical experience described in the resume.",
                    "source": "resume",
                })
        for technology in (getattr(profile, "technologies", None) or []):
            topic = str(technology).strip()
            if not topic:
                continue
            domain = self._resume_skill_domain(topic, domains, software_role)
            resume_candidates.append({
                "domain": domain,
                "topic": topic,
                "priority": 2,
                "rationale": "Verify a skill listed in the resume.",
                "source": "resume",
            })
        for skill in (getattr(profile, "skills", None) or []):
            topic = str(skill).strip()
            if not topic:
                continue
            domain = self._resume_skill_domain(topic, domains, software_role)
            resume_candidates.append({
                "domain": domain,
                "topic": topic,
                "priority": 1,
                "rationale": "Verify a skill listed in the resume.",
                "source": "resume",
            })

        selected: list[dict[str, Any]] = []
        seen: set[tuple[str, str]] = set()

        def add(item: dict[str, Any]) -> None:
            key = (_norm(item.get("domain")), _norm(item.get("topic")))
            if key[1] and key not in seen and len(selected) < limit:
                selected.append(item)
                seen.add(key)

        def diversity_order(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
            remaining = list(items)
            ordered: list[dict[str, Any]] = []
            while remaining:
                counts: dict[str, int] = {}
                for picked in ordered:
                    counts[picked["domain"]] = counts.get(picked["domain"], 0) + 1
                remaining.sort(
                    key=lambda item: (-item["priority"], counts.get(item["domain"], 0))
                )
                ordered.append(remaining.pop(0))
            return ordered

        # 1. Job-description duties and skills.
        for item in diversity_order(jd_candidates):
            add(item)

        # 2. Resume evidence and skills.
        for item in diversity_order(resume_candidates):
            add(item)

        # 3. Role-neutral questions for any remaining slots.
        for item in self._fallback_candidates(role):
            add(item)

        planned_questions = []
        for index, item in enumerate(selected, start=1):
            domain, topic = item["domain"], item["topic"]
            if item.get("kind") == "responsibility":
                template = RESPONSIBILITY_QUESTION
            else:
                template = DOMAIN_QUESTIONS.get(domain) or GENERIC_QUESTION
            planned_questions.append({
                "sequence": index,
                "domain": domain,
                "topic": topic,
                "question_type": "primary",
                "difficulty": "medium" if item["priority"] >= 3 else "easy",
                "question": template.format(topic=topic),
                "rationale": item["rationale"],
                "source": item.get("source", "job_description"),
            })

        required_domains = list(dict.fromkeys(q["domain"] for q in planned_questions))

        return {
            "required_domains": required_domains,
            "domain_focus": domain_focus,
            "planned_questions": planned_questions,
            "candidate_topics": [q["topic"] for q in planned_questions],
            "primary_questions_planned": len(planned_questions),
            "competency_coverage": [
                {"domain": q["domain"], "topic": q["topic"], "rationale": q["rationale"]}
                for q in planned_questions
            ],
        }

    @staticmethod
    def _clean_topic(value: Any) -> str:
        text = re.sub(r"\s+", " ", str(value or "")).strip(" \t\r\n.,;:-")
        return text[:90].strip()

    @staticmethod
    def _responsibility_domain(responsibility: str, domains: dict[str, list[str]]) -> str:
        text = _norm(responsibility)
        for domain, skills in domains.items():
            for skill in skills or []:
                key = _norm(skill)
                if len(key) > 1 and _phrase_in(text, key):
                    return domain
        for domain in domains:
            domain_text = _norm(domain)
            if len(domain_text) >= 4 and _phrase_in(text, domain_text):
                return domain
            for part in domain_text.split():
                if len(part) >= 4 and _phrase_in(text, part):
                    return domain
        return ""

    def _resume_skill_domain(
        self,
        skill: str,
        domains: dict[str, list[str]],
        software_role: bool = False,
    ) -> str:
        key = _norm(skill)
        if not key:
            return "role_skills"
        for domain, skills in domains.items():
            for jd_skill in skills or []:
                jd_key = _norm(jd_skill)
                if not jd_key:
                    continue
                if jd_key == key or (len(jd_key) > 2 and _phrase_in(key, jd_key)):
                    return domain
        # Resume skills keep a domain that fits their own subject. Do not tag
        # them with a software domain unless the role or JD is software work.
        groups = [ROLE_DOMAINS]
        if software_role:
            groups.append(SOFTWARE_DOMAINS)
        for group in groups:
            for domain, terms in group.items():
                for term in terms:
                    term_key = _norm(term)
                    if len(term_key) > 1 and _phrase_in(key, term_key):
                        return domain
        return "role_skills"

    @staticmethod
    def _fallback_candidates(role: str) -> list[dict[str, Any]]:
        role_text = (role or "").strip()
        target = f"a {role_text}" if role_text else "this role"
        topics = [
            f"your main responsibilities as {target}",
            "handling pressure and competing priorities",
            "working with customers, colleagues and managers",
            "checking your work for accuracy and preventing mistakes",
            "learning from feedback and improving your work",
            "the experience that makes you suitable for this role",
        ]
        return [
            {
                "domain": "role_expectations",
                "topic": topic,
                "priority": 1,
                "rationale": "Assess a core expectation for this role.",
                "source": "role",
            }
            for topic in topics
        ]


interview_planner = InterviewPlanner()
