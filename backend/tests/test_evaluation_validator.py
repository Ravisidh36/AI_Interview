from app.schemas.llm import AnswerEvaluation, EvaluationScores, EvidenceItem
from app.services.evaluation_validator import validate_evaluation


def make_evaluation(*, quality="substantive", evidence=None, followup=True):
    return AnswerEvaluation(
        demonstrated_concepts=["hash map"],
        unclear_concepts=["collision handling"],
        evidence=evidence or [],
        feedback="Good explanation with room for more detail.",
        scores=EvaluationScores(
            correctness=4,
            conceptual_understanding=3,
            technical_depth=3,
            problem_solving=4,
            practical_application=2,
        ),
        followup_areas=["Explain collision handling"] if followup else [],
        answer_quality=quality,
        followup_useful=followup,
    )


def test_score_is_mean_of_five_rubric_dimensions():
    result = validate_evaluation(make_evaluation(), "A hash map stores key value pairs.")
    assert result["average_score"] == 3.2
    assert set(result["scores"]) == {
        "correctness", "conceptual_understanding", "technical_depth",
        "problem_solving", "practical_application",
    }


def test_evidence_must_be_an_exact_answer_substring():
    evaluation = make_evaluation(evidence=[
        EvidenceItem(quote="A hash map stores key value pairs.", supports="Correct definition"),
        EvidenceItem(quote="It is always O(1).", supports="Complexity"),
    ])
    result = validate_evaluation(
        evaluation, "A hash map stores key value pairs in buckets."
    )
    assert [item["quote"] for item in result["evidence"]] == [
        "A hash map stores key value pairs."
    ]


def test_off_topic_answer_cannot_trigger_followup():
    result = validate_evaluation(
        make_evaluation(quality="off_topic"), "My favourite food is pizza."
    )
    assert result["followup_useful"] is False
    assert result["followup_areas"] == []


def test_empty_answer_receives_zero_scores():
    result = validate_evaluation(make_evaluation(), "   ")
    assert result["average_score"] == 0
    assert all(score == 0 for score in result["scores"].values())
    assert result["answer_quality"] == "no_answer"


def test_off_topic_scores_are_capped_at_one():
    result = validate_evaluation(
        make_evaluation(quality="off_topic"), "My favourite food is pizza."
    )
    assert result["average_score"] <= 1.0
    assert all(score <= 1.0 for score in result["scores"].values())
