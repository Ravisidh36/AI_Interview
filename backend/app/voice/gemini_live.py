"""Gemini Live session adapter used by the browser voice gateway.

The browser streams mono PCM16 audio at 16 kHz. Gemini Live performs speech
transcription and generates spoken interviewer prompts. Interview decisions
remain in InterviewRuntime; this adapter never evaluates candidate answers.
"""
from __future__ import annotations

from typing import Any

from google import genai
from google.genai import types


class GeminiLiveSession:
    def __init__(self, api_key: str, model: str, voice_name: str = "Puck"):
        self.client = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(api_version="v1beta"),
        )
        self.model = model
        self.voice_name = voice_name
        self._context: Any = None
        self.session: Any = None

    async def __aenter__(self):
        config = {
            "response_modalities": ["AUDIO"],
            "system_instruction": (
                "You are the speech interface for a structured technical interview. "
                "You are NOT the interviewer and must never answer the candidate, "
                "evaluate them, or invent questions. When the application sends a "
                "message beginning with SPEAK_EXACTLY:, speak only the text after "
                "that prefix verbatim, naturally and clearly. When the candidate "
                "speaks, do not respond conversationally; the application will "
                "process the transcript separately."
            ),
            "input_audio_transcription": {},
            "output_audio_transcription": {},
            "speech_config": {
                "voice_config": {
                    "prebuilt_voice_config": {"voice_name": self.voice_name}
                }
            },
        }
        self._context = self.client.aio.live.connect(
            model=self.model,
            config=config,
        )
        self.session = await self._context.__aenter__()
        return self

    async def __aexit__(self, exc_type, exc, tb):
        if self._context is not None:
            return await self._context.__aexit__(exc_type, exc, tb)
        return False

    async def send_audio(self, pcm16: bytes) -> None:
        await self.session.send_realtime_input(
            media=types.Blob(
                data=pcm16,
                mime_type="audio/pcm;rate=16000",
            )
        )

    async def speak(self, text: str) -> None:
        await self.session.send_client_content(
            turns=types.Content(
                role="user",
                parts=[types.Part(text=f"SPEAK_EXACTLY: {text}")],
            ),
            turn_complete=True,
        )

    async def receive(self):
        async for message in self.session.receive():
            yield message
