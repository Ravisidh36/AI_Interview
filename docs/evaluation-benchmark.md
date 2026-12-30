# Evaluation calibration and release benchmark

## What this benchmark proves (and does not prove)

The evaluator uses a five-dimension, 0–5 rubric. The backend deterministically
recomputes the mean, clamps scores to the schema range, and rejects evidence
quotes that are not exact substrings of the submitted answer. Unit tests cover
those guarantees.

These checks do **not** prove that Gemini's semantic judgement matches a human
interviewer. Do not describe the score as objectively accurate until the
human-labelled benchmark below has been run and reviewed.

## Human-labelled benchmark procedure

1. Create at least 30 question/answer pairs spanning DSA, DBMS, OS, networking,
   backend/API design, project architecture and JD-specific technologies.
2. Include strong, adequate, weak, incorrect, off-topic and empty answers.
3. Have two reviewers independently score the five dimensions using the
   anchors in `InterviewIntelligence.evaluate_answer`; resolve disagreements
   before treating the reference score as gold.
4. Run each answer through the same model/configuration three times.
5. Compare each AI dimension against the agreed human score. Record mean
   absolute error (MAE), exact/within-one-point agreement, evidence validity,
   and run-to-run score range.
6. Inspect every answer with a dimension error greater than 1.5 points and
   every unsupported evidence quote.

## Proposed release gates

- 100% of persisted evidence quotes are exact answer substrings.
- 100% of scores are in the inclusive 0–5 range.
- Overall five-dimension MAE <= 0.75 against adjudicated human scores.
- At least 85% of dimension scores are within one point of human scores.
- Repeated-run overall score range <= 1.0 for at least 90% of answers.
- No question is accepted when it is an exact duplicate of an earlier question.
- Every interview plan includes DSA, database and systems fundamentals plus
  role/JD-specific topics where the six-question budget allows.

These are proposed engineering thresholds, not measured results. Fill in
results and reviewer names before claiming evaluation accuracy.

## Automated tests

Run from `backend` after installing requirements:

```powershell
pytest -q
```
