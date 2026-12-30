
"""Create a deterministic adaptive interview question plan."""

from typing import Any


DOMAIN_QUESTIONS = {
    "programming": "Explain how you would solve a practical programming problem involving {topic}. Discuss your approach and its complexity.",
    "dsa": "Explain an algorithmic approach to a problem involving {topic}. What is its time and space complexity?",
    "backend": "How would you design and implement a backend feature using {topic}? Explain the architecture and important decisions.",
    "databases": "Explain how you would use {topic} in a real application. Discuss schema design, queries and performance.",
    "ai_ml": "Explain the concepts behind {topic} and describe how you would apply them in a practical system.",
    "data_engineering": "How would you build a reliable data pipeline involving {topic}? Discuss processing, failures and scalability.",
    "cloud_devops": "How would you deploy and maintain an application using {topic}? Explain the important operational considerations.",
    "systems": "Explain how {topic} works and describe a practical engineering problem where it matters.",
    "web": "How would you build a web application feature using {topic}? Explain the frontend and backend interactions.",
    "projects": "Walk me through your project '{topic}'. Explain your architecture, your individual contribution and the biggest technical challenge.",
}


class InterviewPlanner:

    def plan(
        self,
        jd_analysis: dict[str, Any],
        candidate_match: dict[str, Any],
        profile: Any,
        total_questions: int = 12,
    ) -> dict[str, Any]:

        domains = jd_analysis["domains"]
        matched = set(candidate_match["matched_skills"])
        missing = set(candidate_match["missing_skills"])

        domain_focus = {}
        candidates = []

        for domain, skills in domains.items():
            domain_matched = [s for s in skills if s in matched]
            domain_missing = [s for s in skills if s in missing]

            priority = (
                len(domain_missing) * 2
                + len(domain_matched)
            )

            domain_focus[domain] = {
                "required_skills": skills,
                "matched_skills": domain_matched,
                "missing_skills": domain_missing,
                "priority": priority,
            }

            for skill in skills:
                candidates.append({
                    "domain": domain,
                    "topic": skill,
                    "priority": 3 if skill in missing else 2,
                    "rationale": (
                        "Required JD skill not explicitly demonstrated "
                        "in the resume."
                        if skill in missing
                        else "Verify the candidate's claimed knowledge."
                    ),
                })

        # Add questions about actual candidate projects.
        for evidence in candidate_match["project_evidence"]:
            candidates.append({
                "domain": "projects",
                "topic": evidence["project"],
                "priority": 4,
                "rationale": (
                    "Explore practical experience and verify project claims."
                ),
            })

        # Resume-backed fallback topics ensure a sparse JD analysis does not
        # accidentally create a one-question interview.
        seen_topics = {
            str(item.get("topic", "")).strip().casefold()
            for item in candidates
            if item.get("topic")
        }

        def add_fallback(domain: str, topic: str, priority: int = 1) -> None:
            clean_topic = str(topic or "").strip()
            key = clean_topic.casefold()
            if clean_topic and key not in seen_topics:
                candidates.append({
                    "domain": domain,
                    "topic": clean_topic,
                    "priority": priority,
                    "rationale": "Explore a skill or experience explicitly listed in the candidate resume.",
                })
                seen_topics.add(key)

        for technology in (getattr(profile, "technologies", None) or []):
            add_fallback("ai_ml" if any(x in str(technology).casefold() for x in ("langchain", "llm", "rag", "machine learning")) else "programming", str(technology))

        for skill in (getattr(profile, "skills", None) or []):
            add_fallback("programming", str(skill))

        for project in (getattr(profile, "projects", None) or []):
            if isinstance(project, dict):
                project_name = project.get("name") or project.get("title") or project.get("project_name")
            else:
                project_name = project
            add_fallback("projects", str(project_name or ""))

        # Keep a useful minimum interview length even when extraction yields
        # very little structured resume/JD evidence.
        generic_topics = [
            ("programming", "Problem solving and algorithmic reasoning"),
            ("backend", "API design and error handling"),
            ("databases", "Database modelling and query performance"),
            ("systems", "Debugging and performance trade-offs"),
            ("projects", "Technical decisions and lessons learned"),
        ]
        minimum_questions = min(total_questions, 6)
        for domain, topic in generic_topics:
            if len(candidates) >= minimum_questions:
                break
            add_fallback(domain, topic, priority=0)

        # Prioritize higher-value questions.
        candidates.sort(
            key=lambda item: item["priority"],
            reverse=True,
        )

        selected = candidates[:total_questions]

        planned_questions = []

        for index, item in enumerate(selected, start=1):
            domain = item["domain"]
            topic = item["topic"]

            template = DOMAIN_QUESTIONS.get(
                domain,
                DOMAIN_QUESTIONS["programming"],
            )

            planned_questions.append({
                "sequence": index,
                "domain": domain,
                "topic": topic,
                "question_type": "primary",
                "difficulty": (
                    "medium"
                    if item["priority"] >= 3
                    else "easy"
                ),
                "question": template.format(topic=topic),
                "rationale": item["rationale"],
            })

        required_domains = list(domains.keys())

        if any(q["domain"] == "projects" for q in planned_questions):
            if "projects" not in required_domains:
                required_domains.append("projects")

        return {
            "required_domains": required_domains,
            "domain_focus": domain_focus,
            "planned_questions": planned_questions,
            "candidate_topics": list(dict.fromkeys(
                q["topic"] for q in planned_questions
            )),
            "primary_questions_planned": len(planned_questions),
        }


interview_planner = InterviewPlanner()
