from types import SimpleNamespace

from app.services.interview_planner import InterviewPlanner


def test_plan_prioritizes_job_description_and_project_context():
    profile = SimpleNamespace(
        technologies=["Python", "FastAPI"],
        skills=["Python", "FastAPI"],
        projects=[{"name": "Argon"}],
    )
    plan = InterviewPlanner().plan(
        {"domains": {"backend": ["fastapi", "rest api"], "ai_ml": ["langchain"]}, "responsibilities": []},
        {"matched_skills": ["fastapi"], "missing_skills": ["rest api", "langchain"],
         "project_evidence": [{"project": "Argon"}]},
        profile,
        total_questions=6,
        role="Backend Engineer",
    )

    assert plan["primary_questions_planned"] == 6
    topics = {item["topic"].casefold() for item in plan["planned_questions"]}
    assert {"fastapi", "rest api", "langchain", "argon"}.issubset(topics)
    # DSA and systems topics appear only when the JD asks for them.
    assert not any(item["domain"] in {"dsa", "systems"} for item in plan["planned_questions"])
    assert len({(item["domain"], item["topic"]) for item in plan["planned_questions"]}) == 6


def test_sparse_job_description_produces_role_neutral_plan():
    profile = SimpleNamespace(technologies=[], skills=[], projects=[])
    plan = InterviewPlanner().plan(
        {"domains": {}, "responsibilities": []},
        {"matched_skills": [], "missing_skills": [], "project_evidence": []},
        profile,
        total_questions=6,
        role="General Manager",
    )
    assert plan["primary_questions_planned"] == 6
    domains = {item["domain"] for item in plan["planned_questions"]}
    assert domains == {"role_expectations"}
    assert not domains & {"dsa", "systems", "backend", "databases"}
