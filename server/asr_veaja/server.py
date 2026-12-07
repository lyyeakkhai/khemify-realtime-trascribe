"""Local WebSocket streaming ASR sidecar for Veaja ASR v3 (CTranslate2 / faster-whisper).

Protocol (compatible with Khemify Live Go Gateway):
- Client connects to WS /ws/stream
- Client sends optional JSON config frame:
    {"type": "config", "sample_rate": 16000, "channels": 1, "language": "km-en"|"km"|"en"|"auto"}
- Client streams binary frames of 16 kHz, 16-bit signed LE mono PCM (20-40 ms each)
- Client may send {"type": "flush"} on Pause/Stop
- Server emits JSON transcript frames:
    {"type": "partial"|"final", "segment_id": "seg_0001", "is_final": bool, "text": "...", "start_ms": int, "end_ms": int}
"""

from __future__ import annotations

import asyncio
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
import json
import logging
import math
import os
from pathlib import Path
from time import perf_counter
from typing import Optional

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from faster_whisper import WhisperModel
import numpy as np

logging.basicConfig(level=logging.INFO, format="%(asctime)s [veaja-asr] %(message)s")
log = logging.getLogger("veaja-asr")

DEFAULT_MODEL_PATH = "/Users/lyyeakkhai/workspace/veajalabs/veaja-api/khmer-data/khmer_asr/models/veaja-asr-v3-ct2"
SAMPLE_RATE = 16000
BYTES_PER_MS = 32  # 16000 samples/s * 2 bytes / 1000 ms

MODEL_PATH = os.getenv("VEAJA_MODEL_PATH", DEFAULT_MODEL_PATH)
DEVICE = os.getenv("VEAJA_DEVICE", "cpu")
COMPUTE_TYPE = os.getenv("VEAJA_COMPUTE_TYPE", "float32")
CPU_THREADS = int(os.getenv("VEAJA_CPU_THREADS", "6"))

# Streaming segmentation tuning
VOICE_THRESHOLD_DB = float(os.getenv("VEAJA_VOICE_DB", "-44.0"))
PREROLL_MS = int(os.getenv("VEAJA_PREROLL_MS", "300"))
PARTIAL_INTERVAL_MS = int(os.getenv("VEAJA_PARTIAL_INTERVAL_MS", "750"))
SILENCE_FINAL_MS = int(os.getenv("VEAJA_SILENCE_FINAL_MS", "750"))
MAX_UTTERANCE_MS = int(os.getenv("VEAJA_MAX_UTTERANCE_MS", "8500"))
MIN_SPEECH_MS = int(os.getenv("VEAJA_MIN_SPEECH_MS", "350"))

executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="veaja-infer")
whisper_model: Optional[WhisperModel] = None
model_load_ms: float = 0.0


def load_model() -> WhisperModel:
    global whisper_model, model_load_ms
    if whisper_model is not None:
        return whisper_model
    path = Path(MODEL_PATH)
    if not path.exists():
        raise FileNotFoundError(f"Veaja model path not found: {path}")
    log.info("Loading Veaja ASR v3 from %s (device=%s compute=%s threads=%d)...", path, DEVICE, COMPUTE_TYPE, CPU_THREADS)
    t0 = perf_counter()
    whisper_model = WhisperModel(
        str(path),
        device=DEVICE,
        compute_type=COMPUTE_TYPE,
        cpu_threads=CPU_THREADS,
    )
    model_load_ms = round((perf_counter() - t0) * 1000.0, 1)
    log.info("Veaja ASR v3 ready in %.1f ms", model_load_ms)
    return whisper_model


def compute_dbfs(pcm: bytes) -> float:
    if len(pcm) < 2:
        return -96.0
    samples = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768.0
    rms = float(np.sqrt(np.mean(samples * samples)))
    if rms <= 1e-9:
        return -96.0
    return max(-96.0, 20.0 * math.log10(rms))


def resolve_whisper_language(lang_code: str) -> Optional[str]:
    code = (lang_code or "km-en").strip().lower()
    if code in ("auto", ""):
        return None
    if code in ("en", "english"):
        return "en"
    # For both "km" and "km-en" code-switched Cambodian business meetings,
    # locking Whisper to "km" matches Veaja v3's fine-tuned Khmer+English decoder best.
    return "km"


def decode_pcm(pcm: bytes, lang_code: str, is_final: bool) -> tuple[str, float]:
    model = load_model()
    audio = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768.0
    if len(audio) < int(SAMPLE_RATE * (MIN_SPEECH_MS / 1000.0)):
        return "", 0.0

    t0 = perf_counter()
    language = resolve_whisper_language(lang_code)
    segments_iter, _info = model.transcribe(
        audio,
        language=language,
        task="transcribe",
        beam_size=2 if is_final else 1,
        best_of=1,
        temperature=0.0,
        vad_filter=False,
        condition_on_previous_text=False,
        compression_ratio_threshold=2.2,
        no_repeat_ngram_size=3,
        no_speech_threshold=0.85,
        log_prob_threshold=-1.2,
        max_new_tokens=220 if is_final else 120,
    )
    parts: list[str] = []
    for seg in segments_iter:
        if getattr(seg, "no_speech_prob", 0.0) > 0.85:
            continue
        txt = (seg.text or "").replace("\ufffd", "").strip()
        if txt:
            parts.append(txt)
    text = " ".join(parts).strip()
    elapsed_ms = round((perf_counter() - t0) * 1000.0, 1)
    return text, elapsed_ms


@asynccontextmanager
async def lifespan(_app: FastAPI):
    loop = asyncio.get_running_loop()
    await loop.run_in_executor(executor, load_model)
    yield
    executor.shutdown(wait=False)


app = FastAPI(title="Khemify Veaja ASR v3 Sidecar", lifespan=lifespan)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "model": Path(MODEL_PATH).name,
        "device": DEVICE,
        "compute_type": COMPUTE_TYPE,
        "load_ms": model_load_ms,
        "ready": whisper_model is not None,
    }


@app.websocket("/ws/stream")
async def ws_stream(ws: WebSocket):
    await ws.accept()
    loop = asyncio.get_running_loop()

    language = "km-en"
    seg_counter = 0
    active_seg_id = ""

    preroll: deque[bytes] = deque()
    preroll_bytes = 0
    max_preroll_bytes = PREROLL_MS * BYTES_PER_MS

    utterance = bytearray()
    in_speech = False
    seg_start_ms = 0
    total_audio_ms = 0
    silence_ms = 0
    ms_since_partial = 0
    last_partial_text = ""
    decode_lock = asyncio.Lock()

    async def run_decode(pcm_bytes: bytes, seg_id: str, start_ms: int, end_ms: int, is_final: bool):
        nonlocal last_partial_text
        async with decode_lock:
            text, infer_ms = await loop.run_in_executor(
                executor, decode_pcm, pcm_bytes, language, is_final
            )
            if not text:
                return
            if not is_final and text == last_partial_text:
                return
            if not is_final:
                last_partial_text = text
            payload = {
                "type": "final" if is_final else "partial",
                "segment_id": seg_id,
                "is_final": is_final,
                "text": text,
                "start_ms": start_ms,
                "end_ms": max(end_ms, start_ms + 300),
                "inference_ms": infer_ms,
            }
            try:
                await ws.send_text(json.dumps(payload, ensure_ascii=False))
            except Exception:
                pass

    async def finalize_current():
        nonlocal in_speech, utterance, silence_ms, ms_since_partial, active_seg_id, last_partial_text
        if not in_speech or len(utterance) < MIN_SPEECH_MS * BYTES_PER_MS:
            in_speech = False
            utterance = bytearray()
            silence_ms = 0
            ms_since_partial = 0
            active_seg_id = ""
            last_partial_text = ""
            return

        pcm_snap = bytes(utterance)
        seg_id = active_seg_id
        start_ms = seg_start_ms
        end_ms = total_audio_ms

        in_speech = False
        utterance = bytearray()
        silence_ms = 0
        ms_since_partial = 0
        active_seg_id = ""
        last_partial_text = ""

        await run_decode(pcm_snap, seg_id, start_ms, end_ms, is_final=True)

    try:
        while True:
            message = await ws.receive()
            if message["type"] == "websocket.disconnect":
                break

            if message.get("text"):
                try:
                    ctrl = json.loads(message["text"])
                except json.JSONDecodeError:
                    continue
                msg_type = (ctrl.get("type") or "").lower()
                if msg_type == "config" and ctrl.get("language"):
                    language = str(ctrl["language"])
                elif msg_type == "flush":
                    await finalize_current()
                continue

            pcm = message.get("bytes")
            if not pcm:
                continue

            frame_ms = max(1, len(pcm) // BYTES_PER_MS)
            total_audio_ms += frame_ms
            db = compute_dbfs(pcm)
            voiced = db >= VOICE_THRESHOLD_DB

            if voiced:
                silence_ms = 0
                if not in_speech:
                    in_speech = True
                    seg_counter += 1
                    active_seg_id = f"seg_{seg_counter:04d}"
                    seg_start_ms = max(0, total_audio_ms - (preroll_bytes // BYTES_PER_MS))
                    last_partial_text = ""
                    ms_since_partial = 0
                    utterance = bytearray()
                    for chunk in preroll:
                        utterance.extend(chunk)
                    preroll.clear()
                    preroll_bytes = 0
                utterance.extend(pcm)
                ms_since_partial += frame_ms
            elif in_speech:
                utterance.extend(pcm)
                silence_ms += frame_ms
                ms_since_partial += frame_ms
            else:
                preroll.append(pcm)
                preroll_bytes += len(pcm)
                while preroll_bytes > max_preroll_bytes and len(preroll) > 1:
                    dropped = preroll.popleft()
                    preroll_bytes -= len(dropped)
                continue

            utt_ms = len(utterance) // BYTES_PER_MS

            # Finalize on silence pause or max utterance duration
            if in_speech and (silence_ms >= SILENCE_FINAL_MS or utt_ms >= MAX_UTTERANCE_MS):
                await finalize_current()
            # Emit interim partial every ~750ms while speaking (skip if previous decode still running)
            elif (
                in_speech
                and ms_since_partial >= PARTIAL_INTERVAL_MS
                and utt_ms >= MIN_SPEECH_MS
                and not decode_lock.locked()
            ):
                ms_since_partial = 0
                pcm_snap = bytes(utterance)
                asyncio.create_task(
                    run_decode(pcm_snap, active_seg_id, seg_start_ms, total_audio_ms, is_final=False)
                )
    except WebSocketDisconnect:
        pass
    finally:
        await finalize_current()
