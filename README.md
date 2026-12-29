# Adaptive AI Interviewer

An adaptive technical interview platform built with FastAPI, LangGraph, Gemini and a React frontend.

## Features

- Resume-aware interview planning and technical question generation.
- Four domain specialists coordinated by a deterministic supervisor.
- Structured answer evaluation with deterministic evidence validation.
- SQLite persistence through SQLAlchemy.
- Gemini Live voice gateway over FastAPI WebSockets.
- Browser microphone capture, streamed audio playback, transcript editing and text fallback.

## Run locally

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
GEMINI_LIVE_MODEL=gemini-live-1
GEMINI_VOICE_NAME=Puck
VOICE_ENABLED=true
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

## Voice flow

1. Create an interview, upload a PDF/DOCX resume and generate the interview plan using the existing API.
2. Paste the interview ID into the frontend and start the interview.
3. Allow microphone access. The browser streams mono PCM16 audio at 16 kHz to `/api/voice/{interview_id}`.
4. Gemini Live transcribes candidate speech and streams spoken interviewer prompts back as PCM16 audio at 24 kHz.
5. Review/edit the live transcript and submit it. The frontend sends it to the existing `/api/interviews/{interview_id}/answer` endpoint with `source: "voice"`.
6. Interview progression and evaluation remain controlled by the existing interview runtime and specialist agents.

If Live voice is unavailable, switch to Text mode and continue through the same answer endpoint.

## Important

- Gemini Live model access depends on the API key, account tier and model availability. If `gemini-live-1` is unavailable for your key, set `GEMINI_LIVE_MODEL` to a currently supported Live model for your account.
- Microphone access requires localhost or HTTPS.
- Keep `.env`, API keys, local SQLite databases and uploaded resumes out of Git.
- The browser voice gateway is a development implementation; add user authentication, per-session authorization, rate limits and deployment-specific origin restrictions before exposing it publicly.

## Tech stack

React + Vite · FastAPI · LangGraph · Gemini · Gemini Live API · SQLAlchemy · SQLite · WebSockets
