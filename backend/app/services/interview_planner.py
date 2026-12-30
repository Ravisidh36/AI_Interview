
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
        total_questions: int = 6,
    ) -> dict[str, Any]:
        """Build a balanced plan: role-specific skills plus core SDE competencies."""
        domains = jd_analysis.get("domains") or {}
        matched = set(candidate_match.get("matched_skills") or [])
        missing = set(candidate_match.get("missing_skills") or [])
        project_evidence = candidate_match.get("project_evidence") or []
        limit = max(1, min(int(total_questions or 6), 6))

        domain_focus: dict[str, Any] = {}
        jd_candidates: list[dict[str, Any]] = []
        for domain, skills in domains.items():
            matched_skills = [skill for skill in skills if skill in matched]
            missing_skills = [skill for skill in skills if skill in missing]
            domain_focus[domain] = {
                "required_skills": skills,
                "matched_skills": matched_skills,
                "missing_skills": missing_skills,
                "priority": len(missing_skills) * 2 + len(matched_skills),
            }
            for skill in skills:
                jd_candidates.append({
                    "domain": domain,
                    "topic": skill,
                    "priority": 4 if skill in missing else 3,
                    "rationale": (
                        "Required job skill not explicitly demonstrated in the resume."
                        if skill in missing
                        else "Verify the candidate's claimed job-relevant knowledge."
                    ),
                    "source": "job_description",
                })

        resume_candidates: list[dict[str, Any]] = []
        for evidence in project_evidence:
            project = str(evidence.get("project") or "").strip()
            if project:
                resume_candidates.append({
                    "domain": "projects",
                    "topic": project,
                    "priority": 5,
                    "rationale": "Verify project architecture, ownership and engineering decisions.",
                    "source": "resume",
                })
        for project in (getattr(profile, "projects", None) or []):
            name = project.get("name") or project.get("title") or project.get("project_name") if isinstance(project, dict) else project
            if name and str(name).strip():
                resume_candidates.append({
                    "domain": "projects",
                    "topic": str(name).strip(),
                    "priority": 4,
                    "rationale": "Verify practical experience described in the resume.",
                    "source": "resume",
                })

        for technology in (getattr(profile, "technologies", None) or []):
            domain = "ai_ml" if any(term in str(technology).casefold() for term in ("langchain", "llm", "rag", "machine learning")) else "programming"
            resume_candidates.append({
                "domain": domain, "topic": str(technology),
                "priority": 2, "rationale": "Verify a technology listed on the resume.",
                "source": "resume",
            })

        # Always reserve space for foundational skills. JD-specific skills fill
        # the remaining slots, so a project-heavy resume cannot crowd out DSA/CS.
        foundation = [
            {"domain": "dsa", "topic": "algorithmic problem solving and complexity analysis",
             "priority": 3, "rationale": "Assess a core software-engineering problem-solving competency.", "source": "foundation"},
            {"domain": "databases", "topic": "relational database design, joins and indexing",
             "priority": 2, "rationale": "Assess core database fundamentals used across software roles.", "source": "foundation"},
            {"domain": "systems", "topic": "operating systems, processes and concurrency",
             "priority": 2, "rationale": "Assess core computer-science and systems fundamentals.", "source": "foundation"},
            {"domain": "systems", "topic": "computer networks and HTTP request lifecycle",
             "priority": 1, "rationale": "Assess networking fundamentals relevant to application engineering.", "source": "foundation"},
            {"domain": "backend", "topic": "API design, validation and error handling",
             "priority": 2, "rationale": "Assess practical software engineering and backend design.", "source": "foundation"},
            {"domain": "programming", "topic": "object-oriented programming and language fundamentals",
             "priority": 1, "rationale": "Assess core programming concepts expected of software engineers.", "source": "foundation"},
        ]

        selected: list[dict[str, Any]] = []
        seen: set[tuple[str, str]] = set()

        def add(item: dict[str, Any]) -> None:
            key = (str(item["domain"]).casefold(), str(item["topic"]).casefold())
            if key not in seen and len(selected) < limit:
                selected.append(item)
                seen.add(key)

        # First reserve one DSA slot and one broad core-CS slot when possible.
        for required_domain in ("dsa", "databases", "systems"):
            candidates = [x for x in jd_candidates if x["domain"] == required_domain]
            if candidates:
                add(sorted(candidates, key=lambda x: x["priority"], reverse=True)[0])
            else:
                fallback = next((x for x in foundation if x["domain"] == required_domain and (x["domain"], x["topic"]) not in seen), None)
                if fallback:
                    add(fallback)
            if len(selected) >= limit:
                break

        # Include one resume project when the candidate has project evidence.
        if len(selected) < limit and resume_candidates:
            add(sorted(resume_candidates, key=lambda x: x["priority"], reverse=True)[0])

        # Fill remaining slots with highest-priority JD skills, then resume skills,
        # then remaining foundation topics. Domain diversity breaks priority ties.
        remaining_jd = sorted(jd_candidates, key=lambda x: (x["priority"], -sum(1 for y in selected if y["domain"] == x["domain"])), reverse=True)
        for item in remaining_jd:
            add(item)
        for item in sorted(resume_candidates, key=lambda x: x["priority"], reverse=True):
            add(item)
        for item in foundation:
            add(item)

        planned_questions = []
        for index, item in enumerate(selected, start=1):
            domain, topic = item["domain"], item["topic"]
            template = DOMAIN_QUESTIONS.get(domain, DOMAIN_QUESTIONS["programming"])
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
        for domain, info in domains.items():
            domain_focus.setdefault(domain, {
                "required_skills": info, "matched_skills": [],
                "missing_skills": [], "priority": 0,
            })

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


interview_planner = InterviewPlanner()
