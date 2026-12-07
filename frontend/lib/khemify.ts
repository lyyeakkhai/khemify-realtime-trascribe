export type SourceLang = "km-en" | "km" | "en" | "auto";
export type TargetLang = "en" | "km" | "zh" | "same";
export type MeetingPlatform = "google_meet" | "zoom" | "teams" | "in_room" | "obs_stream";

export type RoomStatus =
  | "connected"
  | "live"
  | "paused"
  | "reconnecting"
  | "no_audio"
  | "ended";

export interface SubtitleMessage {
  type: "subtitle";
  room_id: string;
  segment_id: string;
  status: "partial" | "final";
  speaker?: string;
  source_text: string;
  translated_text: string;
  source_lang?: SourceLang;
  target_lang?: TargetLang;
  start_ms: number;
  end_ms: number;
  server_ts: number;
  t0_ms?: number;
  t1_ms?: number;
  t2_ms?: number;
  asr_latency_ms?: number;
  ttft_ms?: number;
  latency_ms?: number;
  replay?: boolean;
}

export interface StatusMessage {
  type: "status";
  room_id: string;
  status: RoomStatus;
  source_lang?: SourceLang;
  target_lang?: TargetLang;
  session_start_ts?: number;
  final_count?: number;
  detail?: string;
  server_ts: number;
}

export type ServerWSMessage = SubtitleMessage | StatusMessage;

export interface SessionInfo {
  room_id: string;
  title: string;
  platform: MeetingPlatform;
  glossary: string;
  source_lang: SourceLang;
  target_lang: TargetLang;
  status: RoomStatus;
  session_start_ts?: number;
  created_ts: number;
  final_count: number;
  screen_clients: number;
  ingest_active: boolean;
  srt_ready: boolean;
}

export interface CueSummary {
  segment_id: string;
  source_text: string;
  translated_text: string;
  start_ms: number;
  end_ms: number;
}

export interface SessionSummary {
  room_id: string;
  title: string;
  platform: MeetingPlatform;
  status: RoomStatus;
  source_lang: SourceLang;
  target_lang: TargetLang;
  glossary: string;
  line_count: number;
  word_count: number;
  duration_ms: number;
  created_ts: number;
  updated_ts: number;
  srt_ready: boolean;
  ingest_active: boolean;
  recent_cues: CueSummary[];
}

export interface SessionTranscriptResponse {
  room_id: string;
  title: string;
  platform: MeetingPlatform;
  source_lang: SourceLang;
  target_lang: TargetLang;
  glossary: string;
  line_count: number;
  word_count: number;
  cues: CueSummary[];
}

export interface DictionaryPayload {
  terms: string[];
  updated_ts: number;
}

export interface DashboardSummary {
  total_sessions: number;
  total_lines: number;
  total_words: number;
  asr_provider: string;
  translator: string;
  sessions: SessionSummary[];
}

export const MEETING_PLATFORMS: {
  id: MeetingPlatform;
  label: string;
  short: string;
  recommendedInput: "mic" | "meeting" | "tab";
  guidance: string;
  displayAction: "float" | "screen" | "overlay";
}[] = [
  {
    id: "google_meet",
    label: "Google Meet",
    short: "Google Meet",
    recommendedInput: "meeting",
    guidance:
      "Use the Khemify Chrome Extension (extension/ folder) for live captions directly inside meet.google.com, or pick Meet (Mic + Tab) here and click Float over apps.",
    displayAction: "float",
  },
  {
    id: "zoom",
    label: "Zoom",
    short: "Zoom",
    recommendedInput: "mic",
    guidance:
      "For Zoom Desktop: pick your speakerphone or a virtual audio mixer (e.g. BlackHole) in Microphone, or join Zoom Web in Chrome with Meet (Mic + Tab), then click Float over apps.",
    displayAction: "float",
  },
  {
    id: "teams",
    label: "Microsoft Teams",
    short: "Teams",
    recommendedInput: "meeting",
    guidance:
      "For Teams Web use Meet (Mic + Tab); for Teams Desktop pick your conference speakerphone or virtual audio input, then click Float over apps to keep captions pinned.",
    displayAction: "float",
  },
  {
    id: "in_room",
    label: "In-Room / Projector",
    short: "In-Room",
    recommendedInput: "mic",
    guidance:
      "Select your room USB mic or podium mixer, click Open screen on the projector/TV, and start capture.",
    displayAction: "screen",
  },
  {
    id: "obs_stream",
    label: "OBS / Live Stream",
    short: "OBS / Slides",
    recommendedInput: "mic",
    guidance:
      "Paste the Overlay URL (?mode=overlay) as an OBS Browser Source (transparent background) and capture your speaker mic here.",
    displayAction: "overlay",
  },
];

export function getPlatformMeta(id?: string) {
  return MEETING_PLATFORMS.find((p) => p.id === id) ?? MEETING_PLATFORMS[0];
}

export const SOURCE_LANGUAGES: {
  code: SourceLang;
  label: string;
  short: string;
  hint: string;
}[] = [
  {
    code: "km-en",
    label: "Khmer + English",
    short: "KM+EN",
    hint: "Code-switched Cambodian business meetings (lowest latency)",
  },
  {
    code: "km",
    label: "Khmer only",
    short: "KM",
    hint: "Lock to Khmer speakers for maximum accuracy",
  },
  {
    code: "en",
    label: "English only",
    short: "EN",
    hint: "Lock to English presenters (translate into Khmer or Chinese)",
  },
  {
    code: "auto",
    label: "Auto-detect",
    short: "AUTO",
    hint: "Automatically detect spoken language (slightly higher latency)",
  },
];

export const TARGET_LANGUAGES: {
  code: TargetLang;
  label: string;
  short: string;
  native: string;
  hint: string;
}[] = [
  {
    code: "en",
    label: "English",
    short: "EN",
    native: "English",
    hint: "Natural English subtitles for international teams",
  },
  {
    code: "km",
    label: "Khmer",
    short: "ខ្មែរ",
    native: "ភាសាខ្មែរ",
    hint: "Khmer subtitles with Kantumruy Pro subscript safety",
  },
  {
    code: "zh",
    label: "Chinese",
    short: "中文",
    native: "简体中文",
    hint: "Simplified Chinese subtitles for regional partners",
  },
  {
    code: "same",
    label: "Same as spoken",
    short: "SAME",
    native: "Transcribe only",
    hint: "Clean live captions without translating to another language",
  },
];

export function formatLanguageRoute(source: SourceLang, target: TargetLang): string {
  const s = SOURCE_LANGUAGES.find((l) => l.code === source)?.label ?? "Khmer + English";
  const t = TARGET_LANGUAGES.find((l) => l.code === target)?.label ?? "English";
  if (target === "same") {
    return `${s} (Transcribe only)`;
  }
  return `${s} → ${t}`;
}

export function formatLanguageRouteCompact(source: SourceLang, target: TargetLang): string {
  const s = SOURCE_LANGUAGES.find((l) => l.code === source)?.short ?? "KM+EN";
  const t = TARGET_LANGUAGES.find((l) => l.code === target)?.short ?? "EN";
  if (target === "same") {
    return `${s}·Same`;
  }
  return `${s}→${t}`;
}

const DEFAULT_PROD_API_URL = "https://khemify-realtime-trascribe-production.up.railway.app";
const DEFAULT_PROD_WS_URL = "wss://khemify-realtime-trascribe-production.up.railway.app";

export function getApiBaseUrl(): string {
  const configured = (
    process.env.NEXT_PUBLIC_API_URL || process.env.NEXT_PUBLIC_API_BASE
  )?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  if (typeof window !== "undefined") {
    const proto = window.location.protocol;
    const host = window.location.hostname;
    if (host === "localhost" || host === "127.0.0.1") {
      return `${proto}//${host}:8080`;
    }
    return DEFAULT_PROD_API_URL;
  }
  return "http://localhost:8080";
}

function normalizeWsUrl(raw: string): string {
  const cleaned = raw.trim().replace(/\/+$/, "");
  if (/^wss?:\/\//i.test(cleaned)) {
    if (typeof window !== "undefined" && window.location.protocol === "https:" && /^ws:\/\//i.test(cleaned)) {
      return cleaned.replace(/^ws:/i, "wss:");
    }
    return cleaned;
  }
  if (/^https?:\/\//i.test(cleaned)) {
    return cleaned.replace(/^https:/i, "wss:").replace(/^http:/i, "ws:");
  }
  return `wss://${cleaned}`;
}

export function getWsBaseUrl(): string {
  const configured = (
    process.env.NEXT_PUBLIC_WS_URL || process.env.NEXT_PUBLIC_WS_BASE
  )?.trim();
  if (configured) {
    return normalizeWsUrl(configured);
  }
  const apiUrl = (
    process.env.NEXT_PUBLIC_API_URL || process.env.NEXT_PUBLIC_API_BASE
  )?.trim();
  if (apiUrl) {
    return normalizeWsUrl(apiUrl);
  }
  if (typeof window !== "undefined") {
    const wsProto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const host = window.location.hostname;
    if (host === "localhost" || host === "127.0.0.1") {
      return `${wsProto}//${host}:8080`;
    }
    return DEFAULT_PROD_WS_URL;
  }
  return "ws://localhost:8080";
}

export function getIngestWsUrl(roomId: string): string {
  return `${getWsBaseUrl()}/ws/ingest/${encodeURIComponent(roomId)}`;
}

export function getScreenWsUrl(roomId: string): string {
  return `${getWsBaseUrl()}/ws/screen/${encodeURIComponent(roomId)}`;
}

export function getExportSrtUrl(roomId: string, bilingual = true): string {
  return `${getApiBaseUrl()}/api/sessions/${encodeURIComponent(roomId)}/export.srt?bilingual=${bilingual ? "true" : "false"}`;
}

export async function getDictionary(): Promise<DictionaryPayload> {
  const res = await fetch(`${getApiBaseUrl()}/api/dictionary`, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Load dictionary failed (${res.status})`);
  }
  return res.json();
}

export async function saveDictionary(terms: string[]): Promise<DictionaryPayload> {
  const res = await fetch(`${getApiBaseUrl()}/api/dictionary`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ terms }),
  });
  if (!res.ok) {
    throw new Error(`Save dictionary failed (${res.status})`);
  }
  return res.json();
}

export async function listSessions(): Promise<DashboardSummary> {
  const res = await fetch(`${getApiBaseUrl()}/api/sessions`, {
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`List sessions failed (${res.status})`);
  }
  return res.json();
}

export async function getSessionTranscript(roomId: string): Promise<SessionTranscriptResponse> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/sessions/${encodeURIComponent(roomId)}/transcript`,
    { cache: "no-store" }
  );
  if (!res.ok) {
    throw new Error(`Load transcript failed (${res.status})`);
  }
  return res.json();
}

export async function deleteSession(roomId: string): Promise<void> {
  const res = await fetch(`${getApiBaseUrl()}/api/sessions/${encodeURIComponent(roomId)}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    throw new Error(`Delete session failed (${res.status})`);
  }
}

export async function createSession(payload: {
  room_id?: string;
  title?: string;
  platform?: MeetingPlatform;
  glossary?: string;
  source_lang?: SourceLang;
  target_lang?: TargetLang;
}): Promise<SessionInfo> {
  const res = await fetch(`${getApiBaseUrl()}/api/sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Create session failed (${res.status})`);
  }
  return res.json();
}

export async function getSession(roomId: string): Promise<SessionInfo> {
  const res = await fetch(`${getApiBaseUrl()}/api/sessions/${encodeURIComponent(roomId)}`, {
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Fetch session failed (${res.status})`);
  }
  return res.json();
}

export async function updateSession(
  roomId: string,
  payload: {
    title?: string;
    platform?: MeetingPlatform;
    glossary?: string;
    source_lang?: SourceLang;
    target_lang?: TargetLang;
  }
): Promise<SessionInfo> {
  const res = await fetch(`${getApiBaseUrl()}/api/sessions/${encodeURIComponent(roomId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Update session failed (${res.status})`);
  }
  return res.json();
}

export async function stopSessionHttp(roomId: string): Promise<SessionInfo> {
  const res = await fetch(`${getApiBaseUrl()}/api/sessions/${encodeURIComponent(roomId)}/stop`, {
    method: "POST",
  });
  if (!res.ok) {
    throw new Error(`Stop session failed (${res.status})`);
  }
  return res.json();
}

const ROOM_PREFIXES = ["phnom-penh", "angkor", "mekong", "tonle", "khemify", "stage"];

export function generateReadableRoomId(): string {
  const prefix = ROOM_PREFIXES[Math.floor(Math.random() * ROOM_PREFIXES.length)];
  const num = Math.floor(100 + Math.random() * 900);
  return `${prefix}-${num}`;
}

export function sanitizeRoomSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function formatTimer(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, "0")).join(":");
}

export function countGlossaryTerms(glossary: string): number {
  return glossary
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean).length;
}

/**
 * Semantically windows live captions without using CSS -webkit-line-clamp,
 * which clips Khmer subscript (coeng) strokes on the bottom line.
 */
export function windowSubtitleText(text: string, maxChars: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) {
    return trimmed;
  }
  const tail = trimmed.slice(trimmed.length - maxChars);
  const firstSpace = tail.indexOf(" ");
  if (firstSpace > 0 && firstSpace < maxChars * 0.35) {
    return "…" + tail.slice(firstSpace + 1).trimStart();
  }
  return "…" + tail.trimStart();
}

export function isKhmerDominant(text: string): boolean {
  let khmer = 0;
  let latin = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 0x1780 && code <= 0x17ff) {
      khmer++;
    } else if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122)) {
      latin++;
    }
  }
  return khmer > 0 && khmer >= latin * 0.35;
}
