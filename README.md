# Adaptive AI Interviewer

**An AI-powered, resume-aware interview platform that adapts technical and role-specific interviews to a candidate's experience, skills, and job description.**

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.12-blue?logo=python" alt="Python" />
  <img src="https://img.shields.io/badge/FastAPI-Backend-009688?logo=fastapi" alt="FastAPI" />
  <img src="https://img.shields.io/badge/React-Frontend-61DAFB?logo=react" alt="React" />
  <img src="https://img.shields.io/badge/LangGraph-Orchestration-orange" alt="LangGraph" />
  <img src="https://img.shields.io/badge/Database-SQLite-003B57?logo=sqlite" alt="SQLite" />
</p>

---

## Overview

Traditional interview preparation platforms often rely on predefined question banks and generic assessments. Adaptive AI Interviewer takes a different approach.

It analyzes a candidate's resume and the target job description before constructing an interview tailored to the role. During the interview, a supervisor coordinates specialized interview agents, while a structured evaluation pipeline assesses answers and validates the resulting scores and evidence.

The platform supports software engineering roles as well as non-software roles, allowing interview questions to reflect the actual responsibilities and competencies described in a job description.

## Key Features

### 1. Resume-Aware Interview Preparation
- Upload resumes in PDF or DOCX format.
- Extract candidate skills, experience, projects, technologies, and achievements.
- Build a structured candidate profile from extracted resume content.
- Use resume context to identify relevant topics and potential areas for further assessment.

### 2. Job Description Intelligence
- Analyze job descriptions across different job families.
- Extract role-specific skills, competencies, and responsibilities.
- Compare candidate capabilities against job requirements.
- Identify demonstrated and missing skills.
- Generate interview plans based on the role, resume, and job description.

### 3. Multi-Agent Interview Architecture

A supervisor coordinates specialized agents and routes interview questions according to the target role and competency being evaluated.

| Agent | Responsibility |
|---|---|
| Frontend Agent | Frontend development, JavaScript, React, UI concepts |
| Backend Agent | APIs, databases, systems, backend engineering |
| Logic & DSA Agent | Algorithms, data structures, problem-solving |
| AI/ML Agent | Machine learning, AI, NLP, LLM concepts |
| General Agent | Role-specific questions outside software engineering |

The supervisor uses deterministic routing logic to select the appropriate specialist rather than relying on an additional LLM call for every routing decision.

### 4. Adaptive Interview Execution
- Generates a structured interview plan with up to six primary questions.
- Selects questions based on candidate experience and job requirements.
- Supports contextual follow-up questions.
- Allows candidates to request question clarification.
- Supports skipping questions and ending interviews early.
- Persists interview progress so sessions can be restored after a browser refresh.

### 5. Structured Answer Evaluation

Each submitted answer is evaluated using five dimensions:

| Dimension | Description |
|---|---|
| Correctness | Accuracy of the answer |
| Conceptual Understanding | Understanding of underlying concepts |
| Technical Depth | Depth and completeness of the explanation |
| Problem Solving | Reasoning and approach |
| Practical Application | Ability to apply knowledge in real scenarios |

Each dimension receives a score from 0 to 5.

**Evaluation reliability controls:**
- Overall question scores are calculated deterministically from rubric dimensions.
- Evidence quotes must be exact substrings of the submitted answer.
- Off-topic answers are capped at 1/5.
- Empty answers receive zero scores.
- Evaluation validation prevents inconsistent or unsupported scoring output.

### 6. Voice and Text Interaction
- Voice input using the browser's Web Speech API.
- Spoken interviewer questions using browser speech synthesis.
- Editable speech-to-text transcripts before submission.
- Text-based interview mode as a fallback.
- Optional Gemini Live WebSocket gateway in the backend.

Voice recognition availability and accuracy depend on browser and operating system support.

### 7. Interview Analytics and Reporting
- Interview history and previous sessions.
- Overall performance score.
- Question-level evaluation breakdown.
- Domain-wise performance analysis.
- Interview coverage tracking.
- Demonstrated and unclear concepts.
- Personalized improvement roadmap.

---

## System Architecture

```mermaid
flowchart TD
    A[React Frontend] --> B[FastAPI Backend]

    B --> C[Resume Processing]
    B --> D[Job Description Analyzer]
    B --> E[Interview Runtime]

    C --> F[Candidate Profile]
    D --> G[Candidate Skill Matching]

    F --> H[Interview Planner]
    G --> H

    H --> I[Six-Question Interview Plan]

    I --> J[LangGraph Workflow]
    J --> K[Supervisor Agent]

    K --> L[Frontend Agent]
    K --> M[Backend Agent]
    K --> N[Logic and DSA Agent]
    K --> O[AI/ML Agent]
    K --> P[General Agent]

    L --> Q[Answer Evaluation]
    M --> Q
    N --> Q
    O --> Q
    P --> Q

    Q --> R[Deterministic Evaluation Validator]
    R --> S[SQLAlchemy and SQLite]
    S --> T[Reports and Analytics]
    T --> A
```

### Architectural Design Principles

- **Deterministic orchestration:** Ordinary Python handles routing, validation, score calculations, and other predictable operations.
- **Specialized reasoning:** LLM calls are reserved for tasks requiring language understanding and contextual reasoning.
- **Separation of concerns:** Resume processing, job analysis, interview planning, execution, and evaluation are separate services.
- **Database-backed execution:** Interview state, questions, answers, evaluations, and transcripts are persisted through SQLAlchemy.
- **Resilient interaction:** Text-based answering remains available when browser voice functionality is unavailable.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, JavaScript, Vite |
| UI | CSS, Lucide React |
| Backend | Python, FastAPI |
| Agent Orchestration | LangGraph, LangChain ecosystem |
| LLM Integration | Google Gemini API |
| Resume Processing | PyMuPDF, python-docx |
| Embeddings | Sentence Transformers |
| Vector Database | ChromaDB |
| Relational Database | SQLite, SQLAlchemy |
| Voice | Web Speech API, Gemini Live WebSocket gateway |
| Testing | Pytest, pytest-asyncio |

---

## Project Structure

```text
AI_Interview/
│
├── backend/
│   ├── app/
│   │   ├── agents/
│   │   │   ├── frontend_agent.py
│   │   │   ├── backend_agent.py
│   │   │   ├── logic_dsa_agent.py
│   │   │   ├── ai_ml_agent.py
│   │   │   ├── general_agent.py
│   │   │   └── supervisor.py
│   │   │
│   │   ├── api/
│   │   │   ├── interviews.py
│   │   │   ├── interview_runtime.py
│   │   │   └── voice.py
│   │   │
│   │   ├── database/
│   │   ├── graph/
│   │   ├── llm/
│   │   ├── schemas/
│   │   ├── services/
│   │   ├── voice/
│   │   ├── config.py
│   │   └── main.py
│   │
│   ├── tests/
│   └── requirements.txt
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── hooks/
│   │   ├── lib/
│   │   ├── pages/
│   │   ├── App.jsx
│   │   └── styles.css
│   ├── package.json
│   └── index.html
│
├── docs/
│   └── evaluation-benchmark.md
│
├── run_dev.py
└── README.md
```

Runtime files such as uploaded resumes, SQLite databases, and ChromaDB data are generated separately and should not be committed to Git.

---

## Getting Started

### Prerequisites

- Python 3.10 or later.
- Node.js and npm.
- Git.
- A Google Gemini API key for Gemini-powered interview generation and evaluation.

### 1. Clone the repository

```bash
git clone https://github.com/Ravisidh36/AI_Interview.git
cd AI_Interview
```

### 2. Set up the backend

```bash
cd backend

python -m venv .venv
```

Activate the virtual environment.

**Windows:**

```powershell
.\.venv\Scripts\Activate.ps1
```

**Linux / macOS:**

```bash
source .venv/bin/activate
```

Install dependencies:

```bash
pip install -r requirements.txt
```

### 3. Configure environment variables

Create a `.env` file inside the `backend/` directory.

```env
# LLM Configuration
GEMINI_API_KEY=your_gemini_api_key
LLM_PROVIDER=gemini
GEMINI_MODEL=gemini-2.5-flash

# Voice Configuration
VOICE_ENABLED=true
GEMINI_LIVE_MODEL=gemini-live-1
GEMINI_VOICE_NAME=Puck

# Storage
DATA_DIR=data

# API Configuration
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173

# Logging
LOG_LEVEL=INFO
```

Never commit your `.env` file or expose API keys in the frontend.

### 4. Set up the frontend

Open a second terminal from the repository root:

```bash
cd frontend
npm install
```

### 5. Start the application

**Recommended: Start both services together**

From the repository root:

```bash
python run_dev.py
```

**Alternatively, start services separately.**

Backend:

```bash
cd backend
uvicorn app.main:app --reload
```

Frontend:

```bash
cd frontend
npm run dev
```

### 6. Open the application

| Service | URL |
|---|---|
| Frontend | http://localhost:5173 |
| Backend | http://127.0.0.1:8000 |
| Swagger API Documentation | http://127.0.0.1:8000/docs |
| Health Check | http://127.0.0.1:8000/api/health |

---

## Interview Workflow

```mermaid
flowchart TD
    A[Start New Interview] --> B[Upload Resume]
    B --> C[Extract Candidate Profile]
    C --> D[Enter Role and Job Description]
    D --> E[Analyze Job Requirements]
    E --> F[Match Candidate Skills]
    F --> G[Generate Interview Plan]
    G --> H[Start Interview]
    H --> I[Ask Role-Relevant Question]
    I --> J[Candidate Submits Answer]
    J --> K[Evaluate Answer]
    K --> L{Follow-up Required?}
    L -->|Yes| M[Ask Contextual Follow-up]
    M --> K
    L -->|No| N{More Questions?}
    N -->|Yes| I
    N -->|No| O[Generate Interview Report]
```

---

## API Overview

The backend exposes REST endpoints through FastAPI.

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/interviews` | Create an interview |
| POST | `/api/interviews/{id}/resume` | Upload candidate resume |
| GET | `/api/interviews/{id}/profile` | Retrieve candidate profile |
| POST | `/api/interviews/{id}/plan` | Generate adaptive interview plan |
| POST | `/api/interviews/{id}/start` | Start interview |
| GET | `/api/interviews/{id}/state` | Restore interview state |
| POST | `/api/interviews/{id}/answer` | Submit and evaluate answer |
| POST | `/api/interviews/{id}/clarify` | Clarify current question |
| POST | `/api/interviews/{id}/skip` | Skip current question |
| POST | `/api/interviews/{id}/end` | End interview |
| GET | `/api/interviews/{id}/report` | Retrieve evaluation report |
| GET | `/api/interviews/history` | Retrieve interview history |

The backend also exposes a WebSocket voice gateway:

```text
/api/voice/{interview_id}
```

For complete request and response schemas, open the Swagger documentation at `/docs`.

---

## Data Storage

The application uses a configurable data directory.

```text
data/
├── interviewer.db
├── checkpoints.sqlite
├── uploads/
└── chroma/
```

- **SQLite:** Stores interview sessions, candidate profiles, questions, answers, evaluations, and transcripts.
- **Uploads:** Stores original resumes and extracted Markdown.
- **ChromaDB:** Stores resume embeddings for semantic retrieval.
- **Checkpoint database:** Reserved for graph checkpoint storage configuration.

Set `DATA_DIR` to change the storage location. Required runtime directories are created automatically by the application and vector-store initialization.

For persistent hosting, configure `DATA_DIR` to point to a mounted persistent disk. The current SQLite deployment design should use a single backend instance.

---

## Testing

Run backend tests from the `backend/` directory:

```bash
python -m pytest -v
```

The test suite covers:

- Evaluation score calculation.
- Evidence validation.
- Off-topic answer handling.
- Interview planning and domain coverage.
- Job-description skill extraction.
- Resume skill matching.
- Role-aware supervisor routing.
- Role-specific welcome messages.

Build the frontend:

```bash
cd frontend
npm run build
```

See [`docs/evaluation-benchmark.md`](docs/evaluation-benchmark.md) for the human-labelled evaluation benchmark and proposed quality gates.

---

## Deployment Notes

The application can be deployed as separate frontend and backend services.

A possible deployment configuration is:

**Backend — Render**
- Root directory: `backend`
- Build command: `pip install -r requirements.txt`
- Start command:

```bash
uvicorn app.main:app --host 0.0.0.0 --port $PORT
```

- Attach a persistent disk mounted at `/var/data`.
- Set `DATA_DIR=/var/data`.
- Configure `GEMINI_API_KEY`, `LLM_PROVIDER`, and `CORS_ORIGINS`.

**Frontend — Vercel**
- Root directory: `frontend`
- Build command: `npm run build`
- Output directory: `dist`
- Environment variable:

```env
VITE_API_BASE_URL=https://your-backend-url.onrender.com
```

The frontend uses this variable to communicate with the backend.

**Production considerations:** Configure HTTPS, restrict CORS to the deployed frontend origin, add authentication and authorization, protect uploaded candidate data, and apply rate limits before exposing the application to public users. The current implementation should not be treated as a fully secured multi-user production service.

---

## Future Improvements

- Authentication and candidate-specific access control.
- More comprehensive human-labelled evaluation benchmarks.
- Improved interview analytics and longitudinal progress tracking.
- More robust voice interaction and recovery.
- Additional specialist agents and role-specific interview domains.
- Production-grade monitoring, rate limiting, and deployment hardening.

---

## Contributing

Contributions, bug reports, and suggestions are welcome.

1. Fork the repository.
2. Create a feature branch.
3. Implement and test your changes.
4. Submit a pull request with a clear description.

---

## License

Add an appropriate license before redistributing or accepting external contributions.

---

**Built to make interview preparation more adaptive, evidence-driven, and role-aware.**
