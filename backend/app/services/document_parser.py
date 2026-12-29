"""Document parsing using Docling."""

from pathlib import Path
from tempfile import TemporaryDirectory

from docling.document_converter import DocumentConverter


class DocumentParsingError(Exception):
    """Raised when a document cannot be parsed."""


class DocumentParser:
    def __init__(self):
        self.converter = DocumentConverter()

    def parse(self, file_bytes: bytes, filename: str) -> str:
        extension = Path(filename).suffix.lower()

        if extension not in {".pdf", ".docx"}:
            raise DocumentParsingError(
                "Only PDF and DOCX files are supported."
            )

        try:
            with TemporaryDirectory() as temp_dir:
                file_path = Path(temp_dir) / f"resume{extension}"
                file_path.write_bytes(file_bytes)

                result = self.converter.convert(str(file_path))
                markdown = result.document.export_to_markdown()

                if not markdown.strip():
                    raise DocumentParsingError(
                        "No readable content found in document."
                    )

                return markdown

        except DocumentParsingError:
            raise
        except Exception as exc:
            raise DocumentParsingError(
                f"Document parsing failed: {exc}"
            ) from exc