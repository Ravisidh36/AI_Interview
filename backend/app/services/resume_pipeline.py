"""End-to-end resume processing pipeline."""

from pathlib import Path

from app.services.document_parser import DocumentParser
from app.services.resume_chunker import chunk_resume
from app.services.vector_store import ResumeVectorStore
from app.services.resume_analyzer import resume_analyzer


class ResumePipeline:

    def __init__(self):
        self.parser = DocumentParser()
        self.vector_store = ResumeVectorStore()

    def process(
        self,
        interview_id: str,
        file_bytes: bytes,
        filename: str,
        upload_dir: Path,
    ) -> dict:

        # 1. Parse document
        markdown = self.parser.parse(file_bytes, filename)

        # 2. Save Markdown
        upload_dir.mkdir(parents=True, exist_ok=True)
        markdown_path = upload_dir / "resume.md"
        markdown_path.write_text(markdown, encoding="utf-8")

        # 3. Analyze resume
        candidate_profile = resume_analyzer.analyze(markdown)

        # 4. Chunk resume
        chunks = chunk_resume(markdown)

        if not chunks:
            raise ValueError("Resume did not produce any usable chunks.")

        # 5. Index in ChromaDB
        self.vector_store.add_resume(interview_id, chunks)

        return {
            "markdown_path": str(markdown_path),
            "markdown": markdown,
            "chunks_created": len(chunks),
            "candidate_profile": candidate_profile,
        }


resume_pipeline = ResumePipeline()