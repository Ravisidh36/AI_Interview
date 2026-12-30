from types import SimpleNamespace

from app.services.interview_planner import InterviewPlanner


def test_plan_reserves_core_competencies_and_project_context():
    profile = SimpleNamespace(
        technologies=["Python", "FastAPI"],
        projects=[{"name": "Argon"}],
    )
    plan = InterviewPlanner().plan(
        {"domains": {"backend": ["fastapi", "rest api"], "ai_ml": ["langchain"]}},
        {"matched_skills": ["fastapi"], "missing_skills": ["rest api", "langchain"],
         "project_evidence": [{"project": "Argon"}]},
        profile,
        total_questions=6,
    )

    assert plan["primary_questions_planned"] == 6
    domains = {item["domain"] for item in plan["planned_questions"]}
    assert {"dsa", "databases", "systems", "projects"}.issubset(domains)
    assert len({(item["domain"], item["topic"]) for item in plan["planned_questions"]}) == 6


def test_sparse_job_description_still_produces_foundational_plan():
    profile = SimpleNamespace(technologies=[], projects=[], skills=[])
    plan = InterviewPlanner().plan(
        {"domains": {}},
        {"matched_skills": [], "missing_skills": [], "project_evidence": []},
        profile,
        total_questions=6,
    )
    assert plan["primary_questions_planned"] == 6
    assert any(item["domain"] == "dsa" for item in plan["planned_questions"])
    assert any(item["domain"] == "databases" for item in plan["planned_questions"])
