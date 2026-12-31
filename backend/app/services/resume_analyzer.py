"""Structured resume extraction using deterministic parsing."""

import html
import re
from typing import Any


ROLE_WORDS = (
    "manager", "assistant", "associate", "engineer", "developer", "analyst",
    "executive", "officer", "intern", "lead", "consultant", "specialist",
    "coordinator", "supervisor", "clerk", "accountant", "cashier", "designer",
    "teacher", "trainee", "head", "director", "administrator", "operator",
    "technician", "representative", "agent", "auditor", "writer", "scientist",
)


class ResumeAnalyzer:

    SECTION_ALIASES = {
        "SUMMARY": {
            "SUMMARY", "PROFILE", "OBJECTIVE", "CAREER OBJECTIVE",
            "PROFESSIONAL SUMMARY", "ABOUT", "ABOUT ME", "CAREER PROFILE",
        },
        "SKILLS": {
            "TECHNICAL SKILLS", "TECH. SKILLS", "TECH SKILLS", "TECHNOLOGIES",
            "SKILLS", "CORE SKILLS", "KEY SKILLS", "COMPETENCIES",
            "CORE COMPETENCIES", "AREAS OF EXPERTISE", "SOFT SKILLS",
            "RELEVANT SKILLS", "PROFESSIONAL SKILLS",
        },
        "EXPERIENCE": {
            "WORK EXPERIENCE", "EXPERIENCE", "PROFESSIONAL EXPERIENCE",
            "EMPLOYMENT", "EMPLOYMENT HISTORY", "WORK HISTORY",
            "INTERNSHIPS", "INTERNSHIP EXPERIENCE", "INTERNSHIP",
        },
        "PROJECTS": {
            "PROJECTS", "PERSONAL PROJECTS", "ACADEMIC PROJECTS",
            "KEY PROJECTS", "SELECTED PROJECTS",
        },
        "ACHIEVEMENTS": {
            "ACHIEVEMENTS", "CERTIFICATIONS", "CERTIFICATES", "AWARDS",
            "AWARDS AND ACHIEVEMENTS", "ACHIEVEMENTS AND CERTIFICATIONS",
        },
        "EDUCATION": {
            "EDUCATION", "ACADEMIC BACKGROUND", "ACADEMICS",
            "ACADEMIC DETAILS", "EDUCATIONAL BACKGROUND",
        },
    }

    KNOWN_TECHNOLOGIES = {
        "c", "c++", "python", "java", "javascript",
        "typescript", "sql", "html", "css",
        "fastapi", "langchain", "langgraph", "mcp",
        "pyspark", "apache spark", "faiss",
        "postgresql", "mysql", "docker",
        "git", "github", "ollama", "qwen 2.5",
        "docling", "bge-m3", "cross-encoder",
        "uvicorn", "tavily", "aviationstack",
        "openweather", "excel", "ms excel", "microsoft excel",
        "google sheets", "mysql", "postgresql", "mongodb",
        "react", "node.js", "aws", "kubernetes", "pandas", "numpy",
    }

    def analyze(self, markdown: str) -> dict[str, Any]:
        markdown = html.unescape(markdown)
        sections = self._extract_main_sections(markdown)

        education = sections.get("EDUCATION", "")
        projects_section = sections.get("PROJECTS", "")
        skills_section = sections.get("SKILLS", "")
        achievements_section = sections.get("ACHIEVEMENTS", "")
        experience_section = sections.get("EXPERIENCE", "")
        summary_section = sections.get("SUMMARY", "")

        skills = self._extract_skills(skills_section)
        technologies = self._extract_technologies(skills)

        projects = self._extract_projects(projects_section)
        achievements = self._extract_bullets(achievements_section)
        experience = self._extract_experience(experience_section)

        summary = self._extract_summary_text(summary_section)
        if not summary:
            summary = self._extract_summary(markdown, education)

        warnings = []

        if not projects:
            warnings.append("No projects could be extracted.")

        if not skills:
            warnings.append("No skills could be extracted.")

        if not achievements:
            warnings.append("No achievements could be extracted.")

        return {
            "summary": summary,
            "skills": skills,
            "technologies": technologies,
            "projects": projects,
            "experience": experience,
            "achievements": achievements,
            "claims_to_verify": [],
            "warnings": warnings,
            "extraction_method": "heuristic",
            "resume_text_length": len(markdown),
        }

    @classmethod
    def _canonical_section(cls, heading: str) -> str | None:
        name = re.sub(r"\s+", " ", heading.strip()).strip(" :#-").upper()
        for canonical, aliases in cls.SECTION_ALIASES.items():
            if name in aliases:
                return canonical
        return None

    @classmethod
    def _extract_main_sections(cls, markdown: str) -> dict[str, str]:
        headings = list(
            re.finditer(r"(?im)^#{1,6}\s+(.+?)\s*$", markdown)
        )

        sections: dict[str, list[str]] = {}

        for index, heading in enumerate(headings):
            canonical = cls._canonical_section(heading.group(1))

            if not canonical:
                continue

            start = heading.end()
            end = len(markdown)

            for next_heading in headings[index + 1:]:
                if cls._canonical_section(next_heading.group(1)):
                    end = next_heading.start()
                    break

            body = markdown[start:end].strip()
            if body:
                sections.setdefault(canonical, []).append(body)

        return {name: "\n".join(parts) for name, parts in sections.items()}

    @staticmethod
    def _extract_summary_text(content: str) -> str:
        lines = []

        for raw_line in (content or "").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("<!--") or line.startswith("#"):
                continue
            line = re.sub(r"^\s*[-*·•]\s+", "", line)
            if re.search(r"https?://|mailto:|@", line):
                continue
            line = line.replace("**", "").replace("__", "").strip()
            if line:
                lines.append(line)

        return " ".join(lines)[:600]

    @staticmethod
    def _extract_summary(markdown: str, education: str) -> str:
        # Fallback used when the resume has no summary or profile section.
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
            re.sub(r"^[·•]\s*", "", re.sub(r"^\s*[-*·•]\s+", "", line)).strip()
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
        skills: list[str] = []
        seen_subheading = False

        for raw_line in (content or "").splitlines():
            line = raw_line.strip()

            if not line or line.startswith("<!--"):
                continue

            if line.startswith("#"):
                # A heading after the skills list usually starts another part
                # of the resume (for example a name or job title).
                seen_subheading = True
                continue

            is_bullet = bool(re.match(r"^\s*[-*·•]\s+", line))
            if seen_subheading and not is_bullet and ":" not in line:
                continue

            line = re.sub(r"^\s*[-*·•]\s+", "", line)
            if not line:
                continue

            values = line.split(":", 1)[1] if ":" in line else line

            for part in re.split(r"[,;|·•]", values):
                skill = re.sub(r"\s+", " ", part).strip(" .-\t")
                if not skill or len(skill) > 60:
                    continue
                if len(skill.split()) > 6 or re.search(r"https?://", skill):
                    continue
                skills.append(skill)

        return list(dict.fromkeys(skills))

    @classmethod
    def _extract_technologies(cls, skills: list[str]) -> list[str]:
        return [
            skill for skill in skills
            if skill.lower() in cls.KNOWN_TECHNOLOGIES
        ]

    @staticmethod
    def _looks_like_role(text: str) -> bool:
        lower = text.lower()
        return any(word in lower for word in ROLE_WORDS)

    @classmethod
    def _extract_experience(cls, content: str) -> list[dict[str, str]]:
        if not (content or "").strip():
            return []

        headings = list(
            re.finditer(r"(?im)^#{1,6}\s+(.+?)\s*$", content)
        )

        if not headings:
            bullets = cls._extract_bullets(content)
            detail = " ".join(bullets)
            if not detail:
                lines = [
                    line.strip()
                    for line in content.splitlines()
                    if line.strip() and not line.strip().startswith("<!--")
                ]
                detail = " ".join(lines)
            return [{"title": "", "company": "", "details": detail[:600]}] if detail else []

        entries: list[dict[str, str]] = []
        pending: list[str] = []

        for index, heading in enumerate(headings):
            title = heading.group(1).strip()
            start = heading.end()
            end = (
                headings[index + 1].start()
                if index + 1 < len(headings)
                else len(content)
            )
            body = content[start:end]

            bullets = cls._extract_bullets(body)
            other_lines = [
                line.strip()
                for line in body.splitlines()
                if line.strip()
                and not line.strip().startswith("<!--")
                and not re.match(r"^\s*[-*·•]\s+", line)
            ]
            if not bullets and not other_lines:
                pending.append(title)
                continue

            pending.append(title)
            company, role = "", ""
            first = pending[-2] if len(pending) >= 2 else pending[-1]
            second = pending[-1] if len(pending) >= 2 else ""

            if second:
                if cls._looks_like_role(second):
                    role, company = second, first
                elif cls._looks_like_role(first):
                    role, company = first, second
                else:
                    company, role = first, second
            elif cls._looks_like_role(first):
                role = first
            else:
                company = first

            detail = " ".join(bullets) if bullets else " ".join(other_lines)
            entry: dict[str, str] = {}
            if role:
                entry["title"] = role
            if company:
                entry["company"] = company
            if detail:
                entry["details"] = detail[:600]
            if entry:
                entries.append(entry)
            pending = []

            if len(entries) >= 6:
                break

        return entries


resume_analyzer = ResumeAnalyzer()
