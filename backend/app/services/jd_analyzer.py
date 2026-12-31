"""Extract role-relevant skills, responsibilities and domains from a job description.

The analyzer works for any job family, not only software roles. When the LLM
provider is configured it extracts skills, responsibilities and domains from
the role and job description. A keyword-based extractor is used as a fallback
and to keep well-known software skills accurate.
"""

import asyncio
import concurrent.futures
import logging
import re
from typing import Any

from app.config import get_settings
from app.llm.factory import build_llm_provider
from app.schemas.llm import JobRequirementAnalysis

logger = logging.getLogger(__name__)


SOFTWARE_DOMAINS = {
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
        "database design",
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

ROLE_DOMAINS = {
    "finance_accounting": [
        "accounting", "accountancy", "accountings", "bookkeeping",
        "balance sheet", "balance sheets", "financial statement",
        "financial statements", "financial reporting", "financial records",
        "reconciliation", "reconcile", "reconciling", "ledger", "ledgers",
        "journal entries", "trial balance", "accounts payable",
        "accounts receivable", "payroll", "taxation", "gst", "auditing",
        "audit", "budgeting", "cash handling", "cash management",
    ],
    "billing_invoicing": [
        "billing", "bills", "bill generation", "invoicing", "invoice",
        "invoices", "invoice generation", "billing systems", "billing software",
        "point of sale", "receipts", "payment processing", "cash register",
    ],
    "spreadsheets": [
        "excel", "ms excel", "microsoft excel", "spreadsheet", "spreadsheets",
        "google sheets", "ms office", "microsoft office", "ms word",
        "vlookup", "pivot tables",
    ],
    "records_admin": [
        "record keeping", "record management", "records management", "records",
        "data entry", "documentation", "document management", "filing",
        "daily reporting", "report preparation", "reporting",
        "administrative support", "office administration",
    ],
    "operations": [
        "operations", "site operations", "inventory", "stock",
        "stock records", "vendor management", "vendor coordination",
        "workforce coordination", "workforce management", "scheduling",
        "dispatch", "supply chain", "store management", "process improvement",
        "quality control",
    ],
    "customer_service": [
        "customer service", "customer support", "customer handling",
        "customer relations", "complaint handling", "crm",
        "client servicing", "customer interaction", "after sales service",
    ],
    "sales_marketing": [
        "sales", "marketing", "merchandising", "business development",
        "lead generation", "digital marketing", "seo", "social media",
        "campaign management", "market research",
    ],
    "human_resources": [
        "recruitment", "onboarding", "employee relations",
        "performance management", "human resources", "hr operations",
        "talent acquisition", "training and development",
    ],
    "logistics_inventory": [
        "logistics", "warehouse management", "warehousing", "shipping",
        "freight", "delivery management", "order fulfilment",
        "order fulfillment", "procurement", "purchase management",
    ],
    "healthcare_support": [
        "patient care", "medical records", "clinical documentation",
        "appointment scheduling", "pharmacy",
    ],
    "education_training": [
        "lesson planning", "classroom management", "curriculum development",
        "student assessment", "teaching",
    ],
}

SKILL_DOMAINS = {**SOFTWARE_DOMAINS, **ROLE_DOMAINS}

DOMAIN_ALIASES = {
    "database": "databases",
    "db": "databases",
    "algorithms": "dsa",
    "data_structures": "dsa",
    "problem_solving": "dsa",
    "backend_development": "backend",
    "frontend": "web",
    "frontend_development": "web",
    "machine_learning": "ai_ml",
    "ai": "ai_ml",
    "ml": "ai_ml",
    "devops": "cloud_devops",
    "cloud": "cloud_devops",
    "accounting": "finance_accounting",
    "finance": "finance_accounting",
    "billing": "billing_invoicing",
    "excel": "spreadsheets",
    "spreadsheet": "spreadsheets",
    "records": "records_admin",
    "customer_support": "customer_service",
    "hr": "human_resources",
    "sales": "sales_marketing",
    "marketing": "sales_marketing",
    "inventory": "logistics_inventory",
    "logistics": "logistics_inventory",
}

JD_SYSTEM_INSTRUCTION = """You extract job requirements from a job description for any kind of job.
Return only requirements that the role or job description states or clearly implies.
Do not assume the role is a software or technology role.
Extract:
- required_skills: concrete skills, tools, systems and knowledge areas the job requires, for example "SQL", "MS Excel", "Accounting", "Billing", "Balance Sheets", "Record Keeping", "Inventory Management", "Customer Service", "Python".
- preferred_skills: skills marked as preferred, nice to have, good to have, optional or a bonus.
- responsibilities: the main duties and tasks of the job as short phrases, for example "Create and verify bills", "Prepare balance sheets", "Maintain accounting records".
- domains: groups that map each required or preferred skill to a short domain name.
Use these domain names for software and technology skills: programming, dsa, backend, databases, ai_ml, data_engineering, cloud_devops, systems, web.
For other job families use short lowercase snake_case domain names that fit the work, for example finance_accounting, billing_invoicing, spreadsheets, records_admin, operations, customer_service, sales_marketing, human_resources, logistics_inventory, healthcare_support, education_training.
Use a maximum of 6 domains. Use short, standard skill names.
Keep preferred skills separate from required skills.
If the job description mentions data structures, algorithms, operating systems, computer networks, backend APIs or software design, keep them as domains. If it does not mention them, do not add them."""

_PREFERRED_MARKER = re.compile(
    r"\b(preferred|nice to have|good to have|optional|bonus)\b"
)


def _clean_text(value: Any, limit: int = 80) -> str:
    text = re.sub(r"\s+", " ", str(value or "")).strip(" \t\r\n.,;:-")
    return text[:limit].strip()


def _skill_key(value: Any) -> str:
    return _clean_text(value).casefold()


def _dedupe(values: list[str]) -> list[str]:
    seen: set[str] = set()
    result: list[str] = []
    for value in values:
        key = _skill_key(value)
        if key and key not in seen:
            seen.add(key)
            result.append(value)
    return result


def _normalize_domain(value: Any, fallback: str = "role_skills") -> str:
    raw = re.sub(r"[^a-z0-9]+", "_", str(value or "").strip().lower()).strip("_")
    raw = DOMAIN_ALIASES.get(raw, raw)
    return (raw or fallback)[:40]


def _slug(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", (value or "").lower()).strip("_")[:40]


class JDAnalyzer:

    def analyze(
        self,
        job_description: str,
        role: str = "",
        use_llm: bool = True,
    ) -> dict[str, Any]:
        text = (job_description or "").strip()
        role_text = (role or "").strip()

        llm_result = None
        if use_llm and text:
            llm_result = self._llm_analysis(role_text, text)

        if llm_result and (llm_result["domains"] or llm_result["required_skills"]):
            return self._merge_with_software_keywords(text, llm_result, role_text)

        keyword_result = self._keyword_extract(text, SKILL_DOMAINS)
        responsibilities: list[str] = []

        if not keyword_result["domains"]:
            # The JD has no recognised skills. Keep the interview possible by
            # planning from the role name and the job description text itself.
            responsibilities = self._fallback_responsibilities(text)
            domain = _slug(role_text) or "role_expectations"
            keyword_result["domains"] = {domain: []}

        return {
            "required_skills": keyword_result["required_skills"],
            "preferred_skills": keyword_result["preferred_skills"],
            "domains": keyword_result["domains"],
            "responsibilities": responsibilities,
        }

    # ------------------------------------------------------------------ LLM

    def _llm_analysis(self, role: str, job_description: str) -> dict[str, Any] | None:
        try:
            provider = build_llm_provider(get_settings())
            prompt = (
                f"ROLE:\n{role or 'Not provided'}\n\n"
                f"JOB DESCRIPTION:\n{job_description[:6000]}"
            )
            result = self._run_async(
                provider.generate_structured(
                    task="job_description_analysis",
                    system_instruction=JD_SYSTEM_INSTRUCTION,
                    prompt=prompt,
                    schema=JobRequirementAnalysis,
                    temperature=0.1,
                )
            )
            return self._normalize_llm_result(result, role)
        except Exception as exc:  # noqa: BLE001 - analysis must degrade gracefully
            logger.warning("JD LLM analysis unavailable, using keyword fallback: %s", exc)
            return None

    @staticmethod
    def _run_async(coro: Any) -> Any:
        try:
            asyncio.get_running_loop()
        except RuntimeError:
            return asyncio.run(coro)

        with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
            future = pool.submit(asyncio.run, coro)
            return future.result()

    def _normalize_llm_result(
        self,
        result: JobRequirementAnalysis,
        role: str,
    ) -> dict[str, Any] | None:
        required = _dedupe(
            [s for s in (_clean_text(x) for x in result.required_skills) if s]
        )[:20]
        preferred = _dedupe(
            [s for s in (_clean_text(x) for x in result.preferred_skills) if s]
        )[:10]
        preferred_keys = {_skill_key(s) for s in preferred}
        required = [s for s in required if _skill_key(s) not in preferred_keys]

        responsibilities = _dedupe(
            [
                s
                for s in (_clean_text(x, 120) for x in result.responsibilities)
                if s and len(s.split()) >= 2
            ]
        )[:6]

        domains: dict[str, list[str]] = {}
        role_domain = _slug(role) or "role_skills"
        for group in result.domains:
            domain = _normalize_domain(group.domain, fallback=role_domain)
            skills = [
                s
                for s in (_clean_text(x) for x in group.skills)
                if s
            ]
            if not skills:
                continue
            domains.setdefault(domain, [])
            domains[domain] = _dedupe(domains[domain] + skills)[:12]

        if not domains and (required or preferred):
            domains[role_domain] = _dedupe(required + preferred)

        if not domains and not required and not preferred and not responsibilities:
            return None

        # Every listed skill must belong to a domain so the planner can use it.
        known_keys = {_skill_key(s) for skills in domains.values() for s in skills}
        if domains:
            domain_name = next(iter(domains))
            for skill in required + preferred:
                if _skill_key(skill) not in known_keys:
                    domains[domain_name].append(skill)
                    known_keys.add(_skill_key(skill))
        for skills in domains.values():
            for skill in skills:
                if _skill_key(skill) not in preferred_keys and all(
                    _skill_key(skill) != _skill_key(r) for r in required
                ):
                    required.append(skill)
        required = _dedupe(required)[:20]

        return {
            "required_skills": required,
            "preferred_skills": preferred,
            "domains": domains,
            "responsibilities": responsibilities,
        }

    def _merge_with_software_keywords(
        self,
        text: str,
        llm_result: dict[str, Any],
        role: str,
    ) -> dict[str, Any]:
        """Keep well-known software skills accurate without adding new topics."""
        keyword_result = self._keyword_extract(text, SOFTWARE_DOMAINS)
        domains = {key: list(value) for key, value in llm_result["domains"].items()}
        required = list(llm_result["required_skills"])
        preferred = list(llm_result["preferred_skills"])
        preferred_keys = {_skill_key(s) for s in preferred}
        known_keys = {_skill_key(s) for skills in domains.values() for s in skills}
        known_keys.update(_skill_key(s) for s in required + preferred)

        for domain, skills in keyword_result["domains"].items():
            for skill in skills:
                key = _skill_key(skill)
                if key in known_keys:
                    continue
                domains.setdefault(domain, [])
                domains[domain] = _dedupe(domains[domain] + [skill])
                known_keys.add(key)
                if key in {_skill_key(s) for s in keyword_result["preferred_skills"]}:
                    preferred.append(skill)
                    preferred_keys.add(key)
                else:
                    required.append(skill)

        required = [s for s in _dedupe(required) if _skill_key(s) not in preferred_keys]

        return {
            "required_skills": required[:20],
            "preferred_skills": _dedupe(preferred)[:10],
            "domains": domains,
            "responsibilities": list(llm_result.get("responsibilities") or []),
        }

    # ------------------------------------------------------------- Keywords

    def _keyword_extract(
        self,
        job_description: str,
        skill_domains: dict[str, list[str]],
    ) -> dict[str, Any]:
        text = (job_description or "").lower()
        sentences = [
            item.strip().lower()
            for item in re.split(r"(?<=[.!?;])\s+|\n+", text)
            if item.strip()
        ] or [text]

        required: list[str] = []
        preferred: list[str] = []
        domains: dict[str, list[str]] = {}

        for domain, skills in skill_domains.items():
            found: list[str] = []
            for skill in skills:
                pattern = (
                    r"(?<![a-z0-9+#])"
                    + re.escape(skill.lower())
                    + r"(?![a-z0-9+#])"
                )
                matched_sentence = next(
                    (sentence for sentence in sentences if re.search(pattern, sentence)),
                    None,
                )
                if matched_sentence is None:
                    continue
                found.append(skill)
                if _PREFERRED_MARKER.search(matched_sentence):
                    preferred.append(skill)
                else:
                    required.append(skill)
            if found:
                domains[domain] = found

        preferred_keys = {_skill_key(s) for s in preferred}
        required = [s for s in _dedupe(required) if _skill_key(s) not in preferred_keys]

        return {
            "required_skills": required,
            "preferred_skills": _dedupe(preferred),
            "domains": domains,
        }

    @staticmethod
    def _fallback_responsibilities(job_description: str) -> list[str]:
        parts = re.split(
            r"(?<=[.!?])\s+|\n+|(?:^\s*[-*•·]\s*)",
            job_description or "",
        )
        items: list[str] = []
        for part in parts:
            text = re.sub(r"^\s*[-*•·]\s*", "", str(part or "")).strip(" .,;:-")
            text = re.sub(r"^(to|the)\s+", "", text, flags=re.I)
            text = re.sub(r"\s+", " ", text)
            if not text or re.search(r"@|https?://", text):
                continue
            if not (3 <= len(text.split()) <= 25) or len(text) > 120:
                continue
            items.append(text)
            if len(items) >= 4:
                break
        return items


jd_analyzer = JDAnalyzer()
