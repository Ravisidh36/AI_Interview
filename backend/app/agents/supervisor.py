from app.agents.frontend_agent import FrontendAgent
from app.agents.backend_agent import BackendAgent
from app.agents.logic_dsa_agent import LogicDSAAgent
from app.agents.ai_ml_agent import AIMLAgent


class SupervisorAgent:
    def __init__(self, provider):
        self.agents = {
            "frontend": FrontendAgent(provider),
            "backend": BackendAgent(provider),
            "logic_dsa": LogicDSAAgent(provider),
            "ai_ml": AIMLAgent(provider),
        }

    def route(
        self,
        domain: str = "",
        topic: str = "",
        role: str = "",
        job_description: str = "",
    ):
        text = " ".join(
            [domain, topic, role, job_description]
        ).lower().replace("-", "_")

        # AI / ML
        ai_keywords = [
            "ai_ml", "machine learning", "deep learning",
            "artificial intelligence", "neural network",
            "nlp", "llm", "rag", "embedding",
            "transformer", "computer vision",
        ]

        # Frontend
        frontend_keywords = [
            "frontend", "front_end", "react", "javascript",
            "typescript", "html", "css", "dom",
            "browser", "responsive design", "ui development",
        ]

        # Logic and DSA
        logic_keywords = [
            "dsa", "algorithm", "data structure",
            "dynamic programming", "graph", "tree",
            "competitive programming", "aptitude",
            "mathematics", "math", "probability",
            "logical reasoning", "complexity",
        ]

        # Backend
        backend_keywords = [
            "backend", "back_end", "database", "sql",
            "api", "server", "authentication",
            "microservices", "distributed system",
            "system design", "cloud", "devops",
            "docker", "deployment", "networking",
        ]

        def matches(keywords):
            return any(keyword in text for keyword in keywords)

        if matches(ai_keywords):
            return self.agents["ai_ml"]

        if matches(frontend_keywords):
            return self.agents["frontend"]

        if matches(logic_keywords):
            return self.agents["logic_dsa"]

        if matches(backend_keywords):
            return self.agents["backend"]

        # Safe default when the topic is ambiguous.
        return self.agents["backend"]

    def get_agent(self, key: str):
        return self.agents.get(key, self.agents["backend"])