
"""Structured resume extraction using deterministic parsing."""

import html
import re
from typing import Any


class ResumeAnalyzer:

    SECTION_NAMES = {
        "EDUCATION",
        "PERSONAL PROJECTS",
        "TECHNICAL SKILLS",
        "ACHIEVEMENTS",
    }

    def analyze(self, markdown: str) -> dict[str, Any]:
        markdown = html.unescape(markdown)
        sections = self._extract_main_sections(markdown)

        education = sections.get("EDUCATION", "")
        projects_section = sections.get("PERSONAL PROJECTS", "")
        skills_section = sections.get("TECHNICAL SKILLS", "")
        achievements_section = sections.get("ACHIEVEMENTS", "")

        skills = self._extract_skills(skills_section)
        technologies = self._extract_technologies(skills)

        projects = self._extract_projects(projects_section)
        achievements = self._extract_bullets(achievements_section)

        summary = self._extract_summary(markdown, education)

        warnings = []

        if not projects:
            warnings.append("No projects could be extracted.")

        if not skills:
            warnings.append("No technical skills could be extracted.")

        if not achievements:
            warnings.append("No achievements could be extracted.")

        return {
            "summary": summary,
            "skills": skills,
            "technologies": technologies,
            "projects": projects,
            "experience": [],
            "achievements": achievements,
            "claims_to_verify": [],
            "warnings": warnings,
            "extraction_method": "heuristic",
            "resume_text_length": len(markdown),
        }

    @classmethod
    def _extract_main_sections(cls, markdown: str) -> dict[str, str]:
        headings = list(
            re.finditer(r"(?im)^#{1,6}\s+(.+?)\s*$", markdown)
        )

        sections = {}

        for index, heading in enumerate(headings):
            name = heading.group(1).strip().upper()

            if name not in cls.SECTION_NAMES:
                continue

            start = heading.end()
            end = len(markdown)

            for next_heading in headings[index + 1:]:
                next_name = next_heading.group(1).strip().upper()

                if next_name in cls.SECTION_NAMES:
                    end = next_heading.start()
                    break

            sections[name] = markdown[start:end].strip()

        return sections

    @staticmethod
    def _extract_summary(markdown: str, education: str) -> str:
        # Keep useful candidate details without including contact information.
        lines = []

        for line in education.splitlines():
            line = line.strip()

            if not line or line.startswith("#"):
                continue

            if re.search(r"phone|@|github|linkedin|mailto:", line, re.I):
                continue

            if line.startswith("["):
                continue

            lines.append(line)

        return " | ".join(dict.fromkeys(lines))

    @staticmethod
    def _extract_bullets(content: str) -> list[str]:
        return [
            re.sub(r"^\s*[-*·•]\s+", "", line).strip()
            for line in content.splitlines()
            if re.match(r"^\s*[-*·•]\s+", line)
            and re.sub(r"^\s*[-*·•]\s+", "", line).strip()
        ]

    @staticmethod
    def _extract_projects(content: str) -> list[str]:
        headings = list(
            re.finditer(r"(?im)^#{1,6}\s+(.+?)\s*$", content)
        )

        projects = []

        for index, heading in enumerate(headings):
            title = heading.group(1).strip()

            start = heading.end()
            end = (
                headings[index + 1].start()
                if index + 1 < len(headings)
                else len(content)
            )

            body = content[start:end].strip()

            if not body:
                continue

            projects.append(
                f"{title}\n{body}"
            )

        return projects

    @staticmethod
    def _extract_skills(content: str) -> list[str]:
        skills = []

        for line in content.splitlines():
            line = line.strip()

            if not line or ":" not in line:
                continue

            _, values = line.split(":", 1)

            for skill in values.split(","):
                skill = skill.strip()

                if skill:
                    skills.append(skill)

        return list(dict.fromkeys(skills))

    @staticmethod
    def _extract_technologies(skills: list[str]) -> list[str]:
        known = {
            "c", "c++", "python", "java", "javascript",
            "typescript", "sql", "html", "css",
            "fastapi", "langchain", "langgraph", "mcp",
            "pyspark", "apache spark", "faiss",
            "postgresql", "mysql", "docker",
            "git", "github", "ollama", "qwen 2.5",
            "docling", "bge-m3", "cross-encoder",
            "uvicorn", "tavily", "aviationstack",
            "openweather",
        }

        return [
            skill for skill in skills
            if skill.lower() in known
        ]


resume_analyzer = ResumeAnalyzer()
