
from fastapi import FastAPI

app = FastAPI(
    title="Adaptive AI Interviewer",
    version="0.1.0"
)


@app.get("/")
def home():
    return {
        "message": "Adaptive AI Interviewer API is running"
    }


@app.get("/api/health")
def health():
    return {
        "status": "ok"
    }
