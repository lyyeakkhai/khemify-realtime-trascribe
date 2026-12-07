# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Bilingual meeting operators, project managers, executive assistants, and presenters running live Khmer–English business meetings, boardrooms, client calls (Zoom / Google Meet / Teams), and conference talks in Cambodia. Secondary viewers are meeting attendees reading live projected or overlaid subtitles on a room screen or laptop.

## Product Purpose

Khemify Live captures live Khmer–English code-switched speech from a laptop mic or call audio, streams clean translated subtitles to a display or floating bar in under 800 ms perceived delay, and exports a timestamped `.srt` transcript when the session ends.

## Positioning

Purpose-built for real Khmer–English code-switching in live Cambodian business meetings — combining a single pure-Go low-latency WebSocket gateway, live-editable event glossary injection, Khmer subscript-safe bilingual typography, and one-click bilingual `.srt` export without heavy video conferencing infrastructure.

## Operating Context

- Primary operator scene: bright offices, glass-walled conference rooms, and everyday laptop meetings under normal daylight or fluorescent room lighting.
- Three core routes: `/` (session launcher), `/capture/[roomId]` (live operator capture desk with audio input selection, RMS level meter, transport controls, live preview, floating Document PiP bar, and editable event glossary), and `/screen/[roomId]` (`?mode=fullscreen` room display and `?mode=overlay` translucent lower-third for OBS/slides).
- Real-time operational states: Ready, Live, Paused (wall-clock `.srt` timer preserved), No Audio (>3s flat input warning), Reconnecting (exponential backoff), and Ended (`.srt` export unlocked).

## Capabilities and Constraints

- Single Go binary (`server/`) with `github.com/coder/websocket`, optional pure-Go RMS VAD gate, pluggable ASR (`mock` + `smean` WebSocket adapter), streaming Gemini 2.5 Flash-Lite SSE translator (`en`, `km`, `zh` target languages), and async UTF-8 BOM `.srt` + `.jsonl` persistence.
- Next.js 16 + Tailwind 4 frontend (`frontend/`) using `AudioWorklet` (`16 kHz`, 16-bit mono PCM, 30 ms frames) and Document Picture-in-Picture always-on-top floating subtitle bar.
- Khmer script uses stacked consonant subscripts (`coeng`) and tall diacritics that clip if line-heights are tight or clamped with `-webkit-line-clamp`.
- Undecided / pending: exact production Smean ASR wire schema & credentials; future native desktop menu-bar wrapper for OS-level auto-meeting detection.

## Brand Commitments

- Product name: **Khemify Live** (part of Khemify).
- Font commitment: **Kantumruy Pro** for Khmer and bilingual Latin–Khmer harmony (with crisp workhorse Latin sans + tabular mono for telemetry where appropriate).
- Brand assets on hand: `docs/brand-theme/khemify-brand-kit/logos/` (`khemify-app-icon-512.png`, `favicon-64.png`, `khemify-logo-night.png`, `khemify-mark-night.png`). Note: existing logo PNGs have baked solid `#1E0240` backgrounds until transparent SVGs arrive.
- Explicit visual boundary: Do NOT use drenched dark purple backgrounds (`#1E0240`) or purple card grids for the app workspace — use a clean, non-purple studio palette with Khemify brand color reserved strictly as a small, surgical accent.
- Voice: plain, concrete, zero marketing hype, zero emoji icons.

## Evidence on Hand

- Working Go gateway + `cmd/wavtest` benchmark demonstrating sub-800 ms streaming pipeline and valid UTF-8 BOM `.srt` export (`server/`).
- Existing brand kit assets under `docs/brand-theme/khemify-brand-kit/`.
- No real customer testimonials, pricing tiers, or production accuracy percentages exist — never invent them.

## Product Principles

1. **Speed to live:** An operator should go from opening the app to capturing live speech in under 15 seconds with zero ceremony.
2. **Signal honesty:** Every indicator (audio level, connection, latency, silence warning, partial vs. final text) reflects real live state — never decorative chrome.
3. **Calm under pressure:** During a live meeting, controls never shift unexpectedly, errors state the exact cause and fix, and typography never jitters.
4. **Bilingual legibility first:** Khmer subscripts and Latin words share balanced optical hierarchy across both operator previews and room displays.

## Accessibility & Inclusion

- Minimum 44px touch/click targets on all operator controls.
- High-contrast focus indicators, keyboard shortcut support (`Space` pause/resume), and `prefers-reduced-motion` compliance.
- Proper `lang="km"` attributes and generous vertical line-height (`>= 1.55` for Khmer) to prevent script clipping.
