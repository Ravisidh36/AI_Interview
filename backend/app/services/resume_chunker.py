"""Split resume Markdown into meaningful chunks."""

import re


def chunk_resume(markdown: str, max_words: int = 250) -> list[dict]:
    sections = re.split(
        r"(?im)(?=^#{1,3}\s+)",
        markdown
    )

    chunks = []

    for section in sections:
        section = section.strip()

        if not section:
            continue

        heading_match = re.match(r"^#{1,3}\s+(.+)", section)
        heading = heading_match.group(1).strip() if heading_match else "General"

        words = section.split()

        for start in range(0, len(words), max_words):
            content = " ".join(words[start:start + max_words])

            if len(content.split()) < 10:
                continue

            chunks.append({
                "section": heading,
                "content": content,
            })

    return chunks