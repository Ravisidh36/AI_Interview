"""Persistent ChromaDB vector storage."""

import chromadb
from chromadb.utils.embedding_functions import (
    SentenceTransformerEmbeddingFunction,
)

from app.config import get_settings


class ResumeVectorStore:
    def __init__(self):
        settings = get_settings()

        chroma_path = settings.data_dir / "chroma"
        chroma_path.mkdir(parents=True, exist_ok=True)

        self.client = chromadb.PersistentClient(
            path=str(chroma_path)
        )

        self.embedding_function = SentenceTransformerEmbeddingFunction(
            model_name="all-MiniLM-L6-v2"
        )

        self.collection = self.client.get_or_create_collection(
            name="resume_chunks_v2",
            metadata={"hnsw:space": "cosine"},
            embedding_function=self.embedding_function,
        )

    def add_resume(self, interview_id: str, chunks: list[dict]):
        if not chunks:
            return

        ids = [
            f"{interview_id}_{index}"
            for index in range(len(chunks))
        ]

        self.collection.upsert(
            ids=ids,
            documents=[chunk["content"] for chunk in chunks],
            metadatas=[
                {
                    "interview_id": interview_id,
                    "section": chunk["section"],
                }
                for chunk in chunks
            ],
        )

    def search(self, interview_id: str, query: str, n_results: int = 5):
        return self.collection.query(
            query_texts=[query],
            n_results=n_results,
            where={"interview_id": interview_id},
        )

    def delete_resume(self, interview_id: str):
        self.collection.delete(
            where={"interview_id": interview_id}
        )