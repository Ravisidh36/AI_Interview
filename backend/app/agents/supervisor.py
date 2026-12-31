from app.agents.frontend_agent import FrontendAgent
from app.agents.backend_agent import BackendAgent
from app.agents.logic_dsa_agent import LogicDSAAgent
from app.agents.ai_ml_agent import AIMLAgent
from app.agents.general_agent import GeneralAgent


class SupervisorAgent:
    SOFTWARE_ROLE_TERMS = (
        "software", "developer", "programmer", "full stack", "fullstack",
        "full-stack", "frontend", "front end", "front-end", "backend",
        "back end", "back-end", "data engineer", "ml engineer",
        "ai engineer", "machine learning", "devops", "sde",
        "site reliability", "qa engineer", "test engineer",
        "data scientist", "cloud engineer", "security engineer",
        "mobile developer", "android", "ios developer", "web developer",
        "computer science", "coder", "python", "java", "javascript",
        "react", "node", "sql developer", "database administrator",
        "system administrator", "network engineer",
    )

    SOFTWARE_DOMAIN_ROUTES = {
        "ai_ml": "ai_ml",
        "frontend": "frontend",
        "web": "frontend",
        "dsa": "logic_dsa",
        "logic_dsa": "logic_dsa",
        "programming": "logic_dsa",
        "backend": "backend",
        "databases": "backend",
        "systems": "backend",
        "data_engineering": "backend",
        "cloud_devops": "backend",
    }

    def __init__(self, provider):
        self.agents = {
            "frontend": FrontendAgent(provider),
            "backend": BackendAgent(provider),
            "logic_dsa": LogicDSAAgent(provider),
            "ai_ml": AIMLAgent(provider),
            "general": GeneralAgent(provider),
        }

    def route(
        self,
        domain: str = "",
        topic: str = "",
        role: str = "",
        job_description: str = "",
    ):
        role_text = (role or "").lower().replace("-", " ")
        domain_key = (domain or "").strip().lower()

        if not self._is_software_role(role_text):
            return self.agents["general"]

        mapped = self.SOFTWARE_DOMAIN_ROUTES.get(domain_key)
        if mapped:
            return self.agents[mapped]

        text = " ".join(
            [domain or "", topic or "", role or "", job_description or ""]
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

        # Use the role-aware interviewer when the specialist is unclear.
        return self.agents["general"]

    @classmethod
    def _is_software_role(cls, role_text: str) -> bool:
        return any(term in role_text for term in cls.SOFTWARE_ROLE_TERMS)

    def get_agent(self, key: str):
        return self.agents.get(key, self.agents["general"])
