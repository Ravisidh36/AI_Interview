"""WebSocket gateway for Gemini Live voice sessions."""
from __future__ import annotations

import asyncio
import logging

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.config import get_settings
from app.voice.gemini_live import GeminiLiveSession

logger = logging.getLogger(__name__)
router = APIRouter(tags=["Voice"])


def _audio_parts(message):
    """Yield raw audio bytes from a Gemini Live server message."""
    server_content = getattr(message, "server_content", None)
    model_turn = getattr(server_content, "model_turn", None)
    for part in getattr(model_turn, "parts", None) or []:
        inline = getattr(part, "inline_data", None)
        data = getattr(inline, "data", None) if inline else None
        if data:
            yield data


@router.websocket("/api/voice/{interview_id}")
async def voice_gateway(websocket: WebSocket, interview_id: str):
    settings = get_settings()
    await websocket.accept()

    if not settings.voice_enabled:
        await websocket.send_json({"type": "error", "message": "Voice is disabled. Set VOICE_ENABLED=true."})
        await websocket.close(code=1008)
        return
    if not settings.gemini_api_key:
        await websocket.send_json({"type": "error", "message": "Gemini API key is not configured on the server."})
        await websocket.close(code=1011)
        return

    try:
        async with GeminiLiveSession(
            api_key=settings.gemini_api_key,
            model=settings.gemini_live_model,
            voice_name=settings.gemini_voice_name,
        ) as live:
            await websocket.send_json({
                "type": "ready",
                "interview_id": interview_id,
                "input_sample_rate": 16000,
                "output_sample_rate": 24000,
            })

            speaking_prompt = False
            receive_lock = asyncio.Lock()

            async def browser_to_gemini():
                nonlocal speaking_prompt
                while True:
                    packet = await websocket.receive()
                    if packet.get("type") == "websocket.disconnect":
                        break
                    if packet.get("bytes") is not None:
                        chunk = packet["bytes"]
                        if len(chunk) > settings.voice_max_audio_chunk_bytes:
                            await websocket.send_json({"type": "error", "message": "Audio chunk exceeds configured limit."})
                            continue
                        await live.send_audio(chunk)
                        continue
                    raw = packet.get("text")
                    if not raw:
                        continue
                    import json
                    event = json.loads(raw)
                    event_type = event.get("type")
                    if event_type == "speak":
                        text = str(event.get("text") or "").strip()
                        if text:
                            speaking_prompt = True
                            await live.speak(text)
                    elif event_type == "interrupt":
                        speaking_prompt = False
                        await websocket.send_json({"type": "interrupted"})
                    elif event_type == "ping":
                        await websocket.send_json({"type": "pong"})
                    elif event_type == "stop":
                        break

            async def gemini_to_browser():
                nonlocal speaking_prompt
                async for message in live.receive():
                    server_content = getattr(message, "server_content", None)
                    if server_content is None:
                        continue

                    input_transcription = getattr(server_content, "input_transcription", None)
                    transcript = getattr(input_transcription, "text", None) if input_transcription else None
                    if transcript:
                        await websocket.send_json({
                            "type": "transcript",
                            "text": transcript,
                            "final": True,
                        })

                    if getattr(server_content, "interrupted", False):
                        speaking_prompt = False
                        await websocket.send_json({"type": "interrupted"})

                    if speaking_prompt:
                        for audio in _audio_parts(message):
                            await websocket.send_bytes(audio)

                    if getattr(server_content, "turn_complete", False):
                        if speaking_prompt:
                            speaking_prompt = False
                        await websocket.send_json({"type": "turn_complete"})

            tasks = [
                asyncio.create_task(browser_to_gemini()),
                asyncio.create_task(gemini_to_browser()),
            ]
            done, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
            for task in pending:
                task.cancel()
            await asyncio.gather(*pending, return_exceptions=True)
            for task in done:
                error = task.exception()
                if error:
                    raise error

    except WebSocketDisconnect:
        logger.info("Voice client disconnected: interview=%s", interview_id)
    except Exception as exc:
        logger.exception("Gemini Live voice session failed for interview %s", interview_id)
        try:
            await websocket.send_json({
                "type": "error",
                "message": "Live voice disconnected. Continue the interview in text mode.",
                "detail": str(exc)[:300],
                "fallback": "text",
            })
            await websocket.close(code=1011)
        except Exception:
            pass
