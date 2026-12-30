"""Start the FastAPI backend and Vite frontend with one command.

Run from the repository root: python run_dev.py
"""
from __future__ import annotations

import os
import shutil
import signal
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"


def backend_python() -> str:
    candidates = [
        BACKEND / ".venv" / "Scripts" / "python.exe",
        BACKEND / ".venv" / "bin" / "python",
    ]
    return str(next((path for path in candidates if path.exists()), Path(sys.executable)))


def main() -> int:
    if not shutil.which("npm"):
        print("Node.js/npm was not found. Install Node.js LTS first.")
        return 1
    if not (FRONTEND / "node_modules").exists():
        print("Frontend dependencies are missing. Run: cd frontend && npm install")
        return 1

    env = os.environ.copy()
    env["PYTHONPATH"] = str(BACKEND) + os.pathsep + env.get("PYTHONPATH", "")
    backend_cmd = [backend_python(), "-m", "uvicorn", "app.main:app", "--reload"]
    frontend_cmd = "npm.cmd run dev" if os.name == "nt" else "npm run dev"

    processes: list[subprocess.Popen] = []
    try:
        print("Starting backend at http://127.0.0.1:8000")
        processes.append(subprocess.Popen(backend_cmd, cwd=BACKEND, env=env))
        time.sleep(1)
        print("Starting frontend at http://localhost:5173")
        processes.append(subprocess.Popen(frontend_cmd, cwd=FRONTEND, env=env, shell=(os.name == "nt")))
        print("Both services are running. Press Ctrl+C to stop both.")
        while True:
            for process in processes:
                code = process.poll()
                if code is not None:
                    print(f"A service exited with code {code}; stopping the other service.")
                    return code
            time.sleep(0.5)
    except KeyboardInterrupt:
        print("\nStopping both services…")
        return 0
    finally:
        for process in processes:
            if process.poll() is None:
                process.terminate()
        for process in processes:
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()


if __name__ == "__main__":
    raise SystemExit(main())
