# Adaptive AI Interviewer

An adaptive technical interview platform built with FastAPI, LangGraph, Gemini and a React frontend.

## Features

- Resume-aware interview planning and technical question generation.
- Four domain specialists coordinated by a deterministic supervisor.
- Structured answer evaluation with deterministic evidence validation.
- SQLite persistence through SQLAlchemy.
- Browser-based speech recognition and speech synthesis for hands-free voice interaction without a paid Live API.

## Run locally

### One command (recommended)

From the repository root, after installing backend and frontend dependencies once, run:

```powershell
python run_dev.py
```

This starts FastAPI and Vite together and stops both when you press Ctrl+C. The backend uses `backend/.venv` when it exists.


### Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Create `backend/.env` (never commit this file):

```env
GEMINI_API_KEY=your_key
LLM_PROVIDER=gemini
GEMINI_MODEL=gemini-3.5-flash-lite
DATA_DIR=data
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

Start the API:

```powershell
uvicorn app.main:app --reload
```

### Frontend

In a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open http://localhost:5173.

## Interview structure and quality controls

- Six-question plan balances DSA, database and systems fundamentals with resume projects and job-description skills.
- Every planned question carries a competency rationale; generated questions pass duplicate, shape and topic-relevance checks before they are shown.
- A spoken welcome introduces the interview, and a spoken thank-you closes it. Neither is scored.
- Evaluation uses explicit 0–5 scoring anchors across five dimensions. Evidence quotes are retained only when they are exact substrings of the candidate answer; off-topic answers are capped at 1/5.
- Automated unit tests cover planner coverage and deterministic evaluation validation. See [the human-labelled evaluation benchmark](docs/evaluation-benchmark.md) before making accuracy claims.

## Voice flow

1. Create an interview, upload a PDF/DOCX resume and generate the interview plan using the existing API.
2. Paste the interview ID into the frontend and start the interview.
3. The browser reads each interviewer question aloud using its built-in speech synthesis.
4. Click the microphone / Voice control and allow microphone access. Browser speech recognition transcribes your answer into the editable answer box.
5. Review/edit the transcript and submit it. The frontend sends it to the existing `/api/interviews/{interview_id}/answer` endpoint with `source: "voice"`.
6. Interview progression and evaluation remain controlled by the existing interview runtime and specialist agents.

Voice recognition uses the browser's Web Speech API. Support and recognition quality vary by browser and operating system; use a recent version of Chrome or Edge. Speech recognition may use the browser vendor's online service. Text mode remains available as a fallback.

## Important

- The one-command launcher is for local development only. Production deployment still needs a hosted frontend/backend configuration, persistent database storage, authentication, HTTPS, rate limiting and restricted CORS origins.
- The benchmark release gates are targets, not measured results. Human scoring and model consistency tests must be completed before claiming evaluator accuracy.

- Microphone access requires localhost or HTTPS.
- Keep `.env`, API keys, local SQLite databases and uploaded resumes out of Git.
- The browser voice gateway is a development implementation; add user authentication, per-session authorization, rate limits and deployment-specific origin restrictions before exposing it publicly.

## Tech stack

React + Vite · Web Speech API · FastAPI · LangGraph · Gemini · SQLAlchemy · SQLite
