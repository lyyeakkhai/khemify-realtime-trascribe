# Khemify Live

Real-time Khmer–English code-switched speech transcription, live translated subtitles (`< 800 ms` pipeline), and timestamped `.srt` export for meetings, Google Meet calls, projectors, and OBS streams.

## Architecture

```text
khemify-RT/
├── server/              # Pure-Go WebSocket gateway (net/http + coder/websocket)
│   ├── Dockerfile       # Multi-stage static Go build for Railway / Fly.io
│   ├── railway.toml     # Railway deploy + /healthz config
│   ├── fly.toml         # Optional Fly.io Singapore (sin) config
│   ├── cmd/server/      # HTTP + WS server (:8080)
│   ├── cmd/wavtest/     # End-to-end WAV latency benchmark CLI
│   ├── internal/        # Room hub, ASR adapters (Mock / Smean / Veaja v3), Gemini SSE translator, RMS VAD, async SRT writer
│   └── asr_veaja/       # Optional local Python WebSocket sidecar for Veaja ASR v3 (faster-whisper / CTranslate2)
├── frontend/            # Next.js 16 + Tailwind 4 marketing site & live studio (:3030)
│   ├── app/             # /, /how-it-works, /languages, /contact, /studio, /capture/[roomId], /dictionary, /screen/[roomId]
│   └── public/          # 16 kHz AudioWorklet PCM processor + Khemify brand icons
├── extension/           # Chrome Extension (Manifest V3) for real in-tab Google Meet captions
└── docs/                # Khemify brand kit & tokens
```

---

## Quick Start

### 1. Start the Go WebSocket Gateway (`:8080`)

Works immediately out of the box in Mock mode, or connect **Veaja ASR v3** / **Smean** and **Gemini 2.5 Flash-Lite**:

```bash
cd server
go build -o bin/khemify-server ./cmd/server

# Option A: Mock ASR + Mock Translator (zero credentials)
./bin/khemify-server

# Option B: Local Veaja ASR v3 sidecar + Gemini 2.5 Flash-Lite translation
GEMINI_API_KEY="your-gemini-key" ASR_PROVIDER=veaja VEAJA_WS_URL="ws://127.0.0.1:8090/ws/stream" ./bin/khemify-server
```

*(Optional)* Run the **Veaja ASR v3** local sidecar (`:8090`):
```bash
cd server/asr_veaja
uv sync --python 3.12
VEAJA_MODEL_PATH="/path/to/veaja-asr-v3-ct2" .venv/bin/uvicorn server:app --host 127.0.0.1 --port 8090
```

### 2. Start the Next.js Web Dashboard (`:3030`)

```bash
cd frontend
pnpm install
pnpm dev --port 3030
```

Open **http://localhost:3030**:
- **`/`**, **`/how-it-works`**, **`/languages`**, **`/contact`** — Multi-page Daylight Apple Glass marketing site with interactive Khmer–English live bridge preview.
- **`/studio`** — Meetings & live captions summary dashboard, multi-platform room launcher, full transcript viewer, and `.srt` export.
- **`/capture/[roomId]`** — Operator desk with `Mic`, `Meet (Mic + Tab)`, and `Tab only` modes, 36-segment LED RMS meter, `>3s` silence alert, live glossary, and **Float over apps** (Document PiP).
- **`/dictionary`** — Server-persisted workspace dictionary (`server/data/dictionary.json`).
- **`/screen/[roomId]?mode=fullscreen`** (or **`?mode=overlay`**) — Projector display and transparent OBS lower-third.

---

## Production Deploy (Railway + Vercel)

### 1. Deploy Go Gateway (`server/`) on Railway (Singapore)
1. New Project → Deploy from GitHub Repo → `lyyeakkhai/khemify-realtime-trascribe`.
2. **Settings → Source → Root Directory:** `server` (uses `server/railway.toml` + `server/Dockerfile`).
3. **Settings → Deploy → Region:** Southeast Asia (Singapore).
4. Add a **Volume** mounted at `/data`.
5. Set environment variables:
   - `DATA_DIR=/data`
   - `CORS_ORIGINS=https://*.vercel.app` *(or your exact Vercel domain)*
   - `ASR_PROVIDER=mock` *(or `smean`)*
   - `TRANSLATOR_PROVIDER=gemini` + `GEMINI_API_KEY=...`
6. **Settings → Networking → Generate Domain** (e.g. `https://khemify-server.up.railway.app`).

### 2. Deploy Frontend (`frontend/`) on Vercel
1. Import `lyyeakkhai/khemify-realtime-trascribe` on Vercel.
2. Set **Root Directory** to `frontend`.
3. Add environment variables:
   - `NEXT_PUBLIC_API_BASE=https://your-railway-domain.up.railway.app`
   - `NEXT_PUBLIC_WS_BASE=wss://your-railway-domain.up.railway.app`
4. Deploy!

### 3. Install the Chrome Extension for Real Google Meet Captions

1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode** (top-right).
3. Click **Load unpacked** and select the [`extension/`](extension/) folder.
4. Join any call on `https://meet.google.com/...`, click the **Khemify Live** extension icon, and click **Start live captions**.
   - Captures Google Meet tab audio (`tabCapture` in an MV3 offscreen document) + optional microphone, streams `16 kHz` PCM to the Go gateway, and injects a live bilingual subtitle overlay directly inside Google Meet.
   - Automatically saves the session and `.srt` transcript to your dashboard.

---

## Latency Benchmark CLI (`cmd/wavtest`)

```bash
cd server
go run ./cmd/wavtest -url ws://localhost:8080 -room bench-01 -wav /path/to/16k-mono.wav
```
