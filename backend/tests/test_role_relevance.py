from types import SimpleNamespace

from app.agents.supervisor import SupervisorAgent
from app.services.candidate_matcher import CandidateMatcher
from app.services.interview_planner import InterviewPlanner
from app.services.interview_runtime import welcome_message
from app.services.jd_analyzer import JDAnalyzer
from app.services.resume_analyzer import ResumeAnalyzer


CASHIER_JD = (
    "To manage and create bills and generate balance sheets, hold records "
    "and accountings, and SQL."
)


def cashier_profile():
    return SimpleNamespace(
        summary="Detail-oriented professional with experience in billing and accounting support.",
        skills=[
            "Billing & Invoice Generation",
            "Accounting & Bookkeeping",
            "Data Entry & Record Management",
            "MS Excel",
        ],
        technologies=["MS Excel"],
        projects=[],
        experience=[{"title": "Accounts & Billing Assistant", "company": "Anaaj Mandi"}],
        achievements=[],
    )


def test_cashier_jd_extracts_role_skills_not_only_software_skills():
    analysis = JDAnalyzer().analyze(CASHIER_JD, role="Cashier Manager", use_llm=False)
    domains = analysis["domains"]
    required = {skill.casefold() for skill in analysis["required_skills"]}

    assert "sql" in domains.get("databases", [])
    assert "billing_invoicing" in domains
    assert "finance_accounting" in domains
    assert "records_admin" in domains
    assert {"sql", "bills", "balance sheets", "accountings", "records"}.issubset(required)
    for software_domain in ("dsa", "systems", "backend", "programming"):
        assert software_domain not in domains


def test_matcher_marks_resume_skills_present_and_missing_sql():
    analysis = JDAnalyzer().analyze(CASHIER_JD, role="Cashier Manager", use_llm=False)
    match = CandidateMatcher().match(cashier_profile(), analysis)
    matched = {skill.casefold() for skill in match["matched_skills"]}
    missing = {skill.casefold() for skill in match["missing_skills"]}

    assert "sql" in missing
    assert "bills" in matched
    assert "accountings" in matched
    assert "records" in matched
    assert "balance sheets" in missing


def test_matcher_does_not_match_java_inside_javascript():
    profile = SimpleNamespace(
        summary="", skills=["JavaScript"], technologies=["JavaScript"],
        projects=[], experience=[], achievements=[],
    )
    match = CandidateMatcher().match(
        profile,
        {"required_skills": ["java"], "preferred_skills": [], "matched_skills": []},
    )
    assert match["matched_skills"] == []
    assert match["missing_skills"] == ["java"]


def test_cashier_plan_uses_only_role_relevant_areas():
    analysis = JDAnalyzer().analyze(CASHIER_JD, role="Cashier Manager", use_llm=False)
    profile = cashier_profile()
    match = CandidateMatcher().match(profile, analysis)
    plan = InterviewPlanner().plan(
        analysis, match, profile, total_questions=6, role="Cashier Manager"
    )

    assert plan["primary_questions_planned"] == 6
    planned = plan["planned_questions"]
    domains = {item["domain"] for item in planned}
    assert domains <= {
        "billing_invoicing", "finance_accounting", "records_admin",
        "databases", "spreadsheets",
    }
    topics = " ".join(item["topic"].casefold() for item in planned)
    questions = " ".join(item["question"].casefold() for item in planned)
    assert "sql" in topics
    for unrelated in (
        "algorithm", "operating system", "network", "http", "api design",
        "complexity", "schema design",
    ):
        assert unrelated not in topics
        assert unrelated not in questions


def test_jd_without_known_skills_still_builds_role_plan():
    jd = "To manage the front desk, greet visitors, and keep the office tidy."
    analysis = JDAnalyzer().analyze(jd, role="Receptionist", use_llm=False)
    assert analysis["domains"] == {"receptionist": []}
    assert analysis["responsibilities"]

    profile = SimpleNamespace(
        summary="", skills=[], technologies=[], projects=[], experience=[], achievements=[]
    )
    match = CandidateMatcher().match(profile, analysis)
    plan = InterviewPlanner().plan(
        analysis, match, profile, total_questions=6, role="Receptionist"
    )

    assert plan["primary_questions_planned"] == 6
    assert not any(
        item["domain"] in {"dsa", "systems", "backend", "programming"}
        for item in plan["planned_questions"]
    )


def test_resume_analyzer_reads_bullet_skills_experience_and_summary():
    markdown = """
## TECH. SKILLS

- Billing & Invoice Generation
- Accounting & Bookkeeping
- MS Excel

## PROFILE

Detail-oriented professional with experience in billing, accounting support and record management.

## WORK EXPERIENCE

## Bhagthali Pvt. Ltd.

## Site Manager

- Supervised workers and coordinated manpower.

## EDUCATION

12 Class (Maths)
"""
    profile = ResumeAnalyzer().analyze(markdown)

    assert profile["skills"] == [
        "Billing & Invoice Generation", "Accounting & Bookkeeping", "MS Excel",
    ]
    assert "MS Excel" in profile["technologies"]
    assert profile["summary"].startswith("Detail-oriented professional")
    assert len(profile["experience"]) == 1
    assert profile["experience"][0]["title"] == "Site Manager"
    assert profile["experience"][0]["company"] == "Bhagthali Pvt. Ltd."


def test_supervisor_routes_non_software_role_to_general_interviewer():
    supervisor = SupervisorAgent(provider=None)
    agent = supervisor.route(
        domain="databases", topic="sql", role="Cashier Manager", job_description=CASHIER_JD
    )
    assert agent.key == "general"


def test_supervisor_keeps_software_role_routing():
    supervisor = SupervisorAgent(provider=None)
    assert supervisor.route(
        domain="databases", topic="sql", role="AI Backend Engineer",
        job_description="Build LLM and RAG pipelines.",
    ).key == "backend"
    assert supervisor.route(
        domain="ai_ml", topic="langchain", role="Software Engineer",
        job_description="Build RAG pipelines with LangChain.",
    ).key == "ai_ml"


def test_welcome_message_is_role_specific_and_neutral():
    message = welcome_message("Cashier Manager")
    assert "Cashier Manager" in message
    assert "computer-science" not in message
    assert "problem-solving skills" not in message
