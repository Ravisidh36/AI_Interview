
"""Extract technical requirements and domains from a job description."""

import re
from typing import Any


SKILL_DOMAINS = {
    "programming": [
        "python", "java", "c++", "c", "javascript", "typescript",
    ],
    "dsa": [
        "data structures", "algorithms", "dsa", "problem solving",
        "complexity analysis",
    ],
    "backend": [
        "fastapi", "django", "flask", "node.js", "express",
        "rest api", "rest apis", "microservices",
    ],
    "databases": [
        "sql", "mysql", "postgresql", "mongodb", "redis",
        "database", "databases", "database design",
    ],
    "ai_ml": [
        "machine learning", "deep learning", "llm", "llms",
        "rag", "langchain", "langgraph", "pytorch", "tensorflow",
        "natural language processing", "nlp", "generative ai",
    ],
    "data_engineering": [
        "data engineering", "pyspark", "apache spark", "spark",
        "etl", "elt", "data pipelines", "data warehousing",
        "airflow", "kafka",
    ],
    "cloud_devops": [
        "aws", "azure", "gcp", "docker", "kubernetes",
        "ci/cd", "jenkins", "linux",
    ],
    "systems": [
        "operating systems", "computer networks", "networking",
        "distributed systems", "system design", "concurrency",
    ],
    "web": [
        "html", "css", "react", "angular", "vue",
        "frontend", "web development",
    ],
}


class JDAnalyzer:

    def analyze(self, job_description: str) -> dict[str, Any]:
        text = job_description.lower()

        required = []
        preferred = []
        domains = {}

        for domain, skills in SKILL_DOMAINS.items():
            found = []

            for skill in skills:
                pattern = (
                    r"(?<![a-z0-9+#])"
                    + re.escape(skill.lower())
                    + r"(?![a-z0-9+#])"
                )

                if re.search(pattern, text):
                    found.append(skill)

            if not found:
                continue

            domains[domain] = found

            for skill in found:
                position = text.find(skill)
                context = text[max(0, position - 100):position + len(skill) + 100]

                if re.search(
                    r"\b(preferred|nice to have|good to have|optional|bonus)\b",
                    context,
                ):
                    preferred.append(skill)
                else:
                    required.append(skill)

        return {
            "required_skills": list(dict.fromkeys(required)),
            "preferred_skills": list(dict.fromkeys(preferred)),
            "domains": domains,
        }


jd_analyzer = JDAnalyzer()
