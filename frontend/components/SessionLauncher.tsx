"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppSidebar } from "@/components/AppSidebar";
import { DashboardVoiceCheck } from "@/components/DashboardVoiceCheck";
import {
  ArrowRightIcon,
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  GlobeIcon,
  SearchIcon,
  XIcon,
} from "@/components/Icons";
import { LanguageModal } from "@/components/LanguageModal";
import {
  CueSummary,
  DashboardSummary,
  MEETING_PLATFORMS,
  MeetingPlatform,
  SessionSummary,
  countGlossaryTerms,
  createSession,
  deleteSession,
  formatLanguageRoute,
  formatLanguageRouteCompact,
  generateReadableRoomId,
  getExportSrtUrl,
  getPlatformMeta,
  getSessionTranscript,
  isKhmerDominant,
  listSessions,
  sanitizeRoomSlug,
} from "@/lib/khemify";
import { dictionaryToGlossaryString, useWorkspacePreferences } from "@/lib/workspace";

function formatRelativeClock(tsMS: number): string {
  if (!tsMS) return "Just now";
  const d = new Date(tsMS);
  return d.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatCueOffset(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function SessionLauncher() {
  const router = useRouter();
  const { prefs, dictionaryLoaded, updateLanguages, updateDefaultPlatform } =
    useWorkspacePreferences();

  const [meetingTitle, setMeetingTitle] = useState<string>("");
  const [platform, setPlatform] = useState<MeetingPlatform>("google_meet");
  const [platformFilter, setPlatformFilter] = useState<MeetingPlatform | "all">("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [creating, setCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [langModalOpen, setLangModalOpen] = useState(false);

  const [fullCuesByRoom, setFullCuesByRoom] = useState<Record<string, CueSummary[]>>({});
  const [loadingFullRoom, setLoadingFullRoom] = useState<string | null>(null);
  const [confirmDeleteRoom, setConfirmDeleteRoom] = useState<string | null>(null);

  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [gatewayOnline, setGatewayOnline] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(true);

  const refreshSummary = async () => {
    try {
      const data = await listSessions();
      setDashboard(data);
      setGatewayOnline(true);
    } catch {
      setGatewayOnline(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const data = await listSessions();
        if (!active) return;
        setDashboard(data);
        setGatewayOnline(true);
      } catch {
        if (!active) return;
        setGatewayOnline(false);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    const id = window.setInterval(() => {
      void load();
    }, 6000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, []);

  async function handleStartSession() {
    setErrorMsg(null);
    const trimmedTitle = meetingTitle.trim();
    const slugFromTitle = sanitizeRoomSlug(trimmedTitle).slice(0, 28);
    const suffix = Math.floor(100 + Math.random() * 900);
    const roomSlug = slugFromTitle ? `${slugFromTitle}-${suffix}` : generateReadableRoomId();

    setCreating(true);
    try {
      const info = await createSession({
        room_id: roomSlug,
        title: trimmedTitle || `${getPlatformMeta(platform).label} Session`,
        platform,
        glossary: dictionaryToGlossaryString(prefs.dictionary),
        source_lang: prefs.sourceLang,
        target_lang: prefs.targetLang,
      });
      updateDefaultPlatform(platform);
      router.push(`/capture/${encodeURIComponent(info.room_id)}`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `${err.message} — verify the Go gateway is running on port 8080.`
          : "Unable to reach the Khemify gateway."
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleFullTranscript(roomId: string) {
    if (fullCuesByRoom[roomId]) {
      setFullCuesByRoom((prev) => {
        const next = { ...prev };
        delete next[roomId];
        return next;
      });
      return;
    }
    setLoadingFullRoom(roomId);
    try {
      const data = await getSessionTranscript(roomId);
      // Display newest-first or chronological: chronological reads best for full meeting review!
      setFullCuesByRoom((prev) => ({ ...prev, [roomId]: data.cues }));
    } catch {
      // ignore
    } finally {
      setLoadingFullRoom(null);
    }
  }

  async function copyTranscript(session: SessionSummary) {
    let cues = fullCuesByRoom[session.room_id];
    if (!cues) {
      try {
        const full = await getSessionTranscript(session.room_id);
        cues = full.cues;
      } catch {
        cues = [...session.recent_cues].reverse();
      }
    }
    const header = `${session.title || session.room_id} (${getPlatformMeta(session.platform).label} · ${session.room_id})\n`;
    const body = cues
      .map((c) => {
        const time = formatCueOffset(c.start_ms);
        if (c.source_text && c.source_text !== c.translated_text) {
          return `[${time}] ${c.translated_text}\n        ${c.source_text}`;
        }
        return `[${time}] ${c.translated_text}`;
      })
      .join("\n\n");
    try {
      await navigator.clipboard.writeText(`${header}\n${body}`);
      setCopiedId(`tx-${session.room_id}`);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === `tx-${session.room_id}` ? null : prev));
      }, 1600);
    } catch {
      // ignore
    }
  }

  async function handleDeleteRoom(roomId: string) {
    try {
      await deleteSession(roomId);
      setConfirmDeleteRoom(null);
      await refreshSummary();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to delete session.");
    }
  }

  const sessions = dashboard?.sessions ?? [];
  const filteredSessions = sessions.filter((s) => {
    if (platformFilter !== "all" && s.platform !== platformFilter) {
      return false;
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    if (s.room_id.toLowerCase().includes(q)) return true;
    if ((s.title || "").toLowerCase().includes(q)) return true;
    if ((s.glossary || "").toLowerCase().includes(q)) return true;
    return s.recent_cues.some(
      (c) =>
        c.translated_text.toLowerCase().includes(q) ||
        c.source_text.toLowerCase().includes(q)
    );
  });

  const latestRoom = sessions[0]?.room_id || "demo-01";
  const selectedPlatformMeta = getPlatformMeta(platform);

  return (
    <div
      className="flex min-h-dvh flex-col lg:flex-row"
      style={{ backgroundColor: "var(--desk-vellum)", color: "var(--desk-ink)" }}
    >
      <AppSidebar
        activeNav="home"
        activeRoomId={latestRoom}
        sourceLang={prefs.sourceLang}
        targetLang={prefs.targetLang}
        dictionaryCount={prefs.dictionary.length}
        gatewayOnline={gatewayOnline}
        hasSessions={sessions.length > 0}
        onOpenLanguages={() => setLangModalOpen(true)}
      />

      {/* Main Pure-White Summary Sheet */}
      <div
        className="flex flex-1 flex-col lg:mt-2 lg:rounded-tl-[16px]"
        style={{
          backgroundColor: "var(--desk-white)",
          borderTop: "1px solid var(--desk-rule)",
          borderLeft: "1px solid var(--desk-rule)",
        }}
      >
        <div className="mx-auto grid w-full max-w-[1160px] flex-1 grid-cols-1 gap-8 px-5 py-7 sm:px-9 sm:py-9 xl:grid-cols-[1fr_296px]">
          {/* Center Column: Greeting, Multi-Platform Launcher Banner, User's Meetings & Rooms */}
          <main className="flex min-w-0 flex-col gap-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h1 className="text-[26px] font-semibold leading-8 tracking-tight">
                Meetings &amp; live captions
              </h1>
              <span className="kh-tabular text-[12px]" style={{ color: "var(--desk-subtle)" }}>
                {dashboard
                  ? `${dashboard.asr_provider} ASR · ${dashboard.translator} translator`
                  : gatewayOnline
                    ? "Connecting to gateway..."
                    : "Gateway offline (:8080)"}
              </span>
            </div>

            {/* Khemify Night (#1E0240) Multi-Platform New Meeting Launcher */}
            <section
              className="relative flex flex-col gap-4 overflow-hidden rounded-[16px] px-6 py-6 sm:px-7"
              style={{
                backgroundColor: "var(--desk-header)",
                color: "var(--desk-header-ink)",
              }}
            >
              <div className="relative z-10 flex flex-col gap-1 sm:max-w-[560px]">
                <h2 className="font-editorial text-[26px] font-medium leading-[1.2] tracking-tight text-white sm:text-[29px]">
                  Start a live transcription room
                </h2>
                <p
                  className="text-[13px] leading-5"
                  lang="km"
                  style={{
                    color: "var(--desk-gold)",
                    fontFamily: "var(--font-stage-khmer)",
                  }}
                >
                  បកប្រែផ្ទាល់សម្រាប់ Google Meet, Zoom, Teams និងបន្ទប់ប្រជុំ
                </p>
              </div>

              {/* Platform Selector Row */}
              <div className="relative z-10 flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Meeting platform">
                {MEETING_PLATFORMS.map((p) => {
                  const active = platform === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setPlatform(p.id)}
                      className="min-h-[34px] rounded-full px-3 text-[12px] font-semibold transition-colors duration-120"
                      style={{
                        backgroundColor: active ? "var(--desk-violet)" : "rgba(255, 255, 255, 0.08)",
                        color: active ? "#FFFFFF" : "var(--desk-header-muted)",
                        border: `1px solid ${active ? "var(--desk-violet)" : "var(--desk-header-border)"}`,
                      }}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>

              {/* Meeting Name + Language Route + Start Button */}
              <div className="relative z-10 flex flex-wrap items-center gap-2.5">
                <input
                  aria-label="Meeting name"
                  type="text"
                  value={meetingTitle}
                  onChange={(e) => setMeetingTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleStartSession();
                  }}
                  placeholder="Meeting title (e.g. Weekly Client Sync)"
                  className="h-[42px] min-w-[210px] flex-1 rounded-[8px] px-3.5 text-[14px] text-white outline-none placeholder:text-[#A692C8]"
                  style={{
                    backgroundColor: "rgba(255, 255, 255, 0.08)",
                    border: "1px solid var(--desk-header-border)",
                  }}
                />

                <button
                  type="button"
                  onClick={() => setLangModalOpen(true)}
                  className="inline-flex h-[42px] items-center gap-2 rounded-[8px] px-3 text-[13px] font-medium text-white transition-colors duration-120 hover:bg-white/15"
                  style={{
                    backgroundColor: "rgba(255, 255, 255, 0.08)",
                    border: "1px solid var(--desk-header-border)",
                  }}
                  title="Change spoken and subtitle languages"
                >
                  <GlobeIcon size={14} />
                  <span>{formatLanguageRouteCompact(prefs.sourceLang, prefs.targetLang)}</span>
                </button>

                <button
                  type="button"
                  disabled={creating}
                  onClick={() => void handleStartSession()}
                  className="inline-flex h-[42px] items-center gap-1.5 rounded-[8px] px-5 text-[13px] font-semibold transition-colors duration-120 disabled:opacity-50"
                  style={{
                    backgroundColor: "var(--desk-gold)",
                    color: "var(--desk-ink)",
                  }}
                >
                  <span>{creating ? "Creating..." : "Start room"}</span>
                  <ArrowRightIcon size={14} />
                </button>
              </div>

              {/* Seamless Khemify Khmer flame emblem on its native #1E0240 Night ground */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/mark-night.png"
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute -right-2 top-1/2 hidden h-[178px] w-auto -translate-y-1/2 opacity-25 select-none sm:block"
              />
            </section>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-[10px] px-4 py-3 text-[13px] font-medium"
                style={{
                  backgroundColor: "var(--desk-amber-bg)",
                  border: "1px solid var(--desk-amber)",
                  color: "var(--desk-amber-ink)",
                }}
              >
                {errorMsg}
              </div>
            )}

            {/* Instant Real-Voice Live Transcription Test on Dashboard */}
            <DashboardVoiceCheck
              sourceLang={prefs.sourceLang}
              targetLang={prefs.targetLang}
              glossary={dictionaryToGlossaryString(prefs.dictionary)}
              asrProvider={dashboard?.asr_provider}
              gatewayOnline={gatewayOnline}
              onSessionActivity={() => {
                void refreshSummary();
              }}
            />

            {/* User's Meetings, Rooms & Transcript Data */}
            <section className="flex flex-col gap-4 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-[15px] font-semibold" style={{ color: "var(--desk-ink)" }}>
                    Your meetings &amp; rooms
                  </h2>
                  <span className="kh-tabular text-[12px]" style={{ color: "var(--desk-subtle)" }}>
                    {filteredSessions.length} {filteredSessions.length === 1 ? "room" : "rooms"}
                  </span>
                </div>

                <div className="relative w-full sm:w-[230px]">
                  <span
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                    style={{ color: "var(--desk-subtle)" }}
                  >
                    <SearchIcon size={14} />
                  </span>
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search meetings, rooms, text..."
                    className="h-[36px] w-full rounded-[8px] pl-8 pr-3 text-[13px] outline-none"
                    style={{
                      backgroundColor: "var(--desk-stone)",
                      border: "1px solid var(--desk-rule)",
                      color: "var(--desk-ink)",
                    }}
                  />
                </div>
              </div>

              {/* Platform Filter Bar */}
              {sessions.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPlatformFilter("all")}
                    className="rounded-full px-3 py-1 text-[12px] font-semibold transition-colors duration-120"
                    style={{
                      backgroundColor:
                        platformFilter === "all" ? "var(--desk-violet-deep)" : "var(--desk-stone)",
                      color: platformFilter === "all" ? "#FFFFFF" : "var(--desk-muted)",
                      border: `1px solid ${
                        platformFilter === "all" ? "var(--desk-violet-deep)" : "var(--desk-rule)"
                      }`,
                    }}
                  >
                    All platforms
                  </button>
                  {MEETING_PLATFORMS.map((p) => {
                    const active = platformFilter === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPlatformFilter(p.id)}
                        className="rounded-full px-3 py-1 text-[12px] font-semibold transition-colors duration-120"
                        style={{
                          backgroundColor: active ? "var(--desk-violet-deep)" : "var(--desk-stone)",
                          color: active ? "#FFFFFF" : "var(--desk-muted)",
                          border: `1px solid ${active ? "var(--desk-violet-deep)" : "var(--desk-rule)"}`,
                        }}
                      >
                        {p.short}
                      </button>
                    );
                  })}
                </div>
              )}

              {loading ? (
                <div
                  className="rounded-[12px] px-5 py-8 text-[14px]"
                  style={{
                    border: "1px solid var(--desk-rule)",
                    color: "var(--desk-muted)",
                  }}
                >
                  Loading your recorded meetings...
                </div>
              ) : filteredSessions.length === 0 ? (
                <div
                  className="flex flex-col items-start gap-3 rounded-[12px] px-6 py-8"
                  style={{ border: "1px solid var(--desk-rule)" }}
                >
                  <p className="text-[14px]" style={{ color: "var(--desk-muted)" }}>
                    {searchQuery || platformFilter !== "all"
                      ? "No recorded rooms match your current filter."
                      : "No meetings recorded yet. Pick your meeting platform above and start your first live room — every room's transcript, glossary, and .srt file will be saved here."}
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-5">
                  {filteredSessions.map((session) => {
                    const fullCues = fullCuesByRoom[session.room_id];
                    const visibleCues = fullCues ?? session.recent_cues.slice(0, 4);
                    const platformMeta = getPlatformMeta(session.platform);
                    const glossaryCount = countGlossaryTerms(session.glossary || "");

                    return (
                      <article
                        key={session.room_id}
                        className="overflow-hidden rounded-[12px]"
                        style={{
                          backgroundColor: "var(--desk-white)",
                          border: "1px solid var(--desk-rule)",
                        }}
                      >
                        {/* Meeting & Room Metadata Header */}
                        <div
                          className="flex flex-col gap-2.5 px-4 py-3.5"
                          style={{
                            backgroundColor: "var(--desk-stone)",
                            borderBottom: "1px solid var(--desk-rule)",
                          }}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className="inline-block h-2 w-2 rounded-full"
                                style={{
                                  backgroundColor: session.ingest_active
                                    ? "var(--desk-green)"
                                    : "var(--desk-subtle)",
                                }}
                                aria-hidden="true"
                              />
                              <Link
                                href={`/capture/${encodeURIComponent(session.room_id)}`}
                                className="text-[15px] font-semibold hover:underline"
                              >
                                {session.title || session.room_id}
                              </Link>
                              <span
                                className="kh-tabular rounded-full px-2 py-0.5 text-[11px] font-medium"
                                style={{
                                  backgroundColor: "var(--desk-white)",
                                  border: "1px solid var(--desk-rule)",
                                  color: "var(--desk-muted)",
                                }}
                              >
                                {session.room_id}
                              </span>
                              <span
                                className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                                style={{
                                  backgroundColor: "var(--desk-nav-hover)",
                                  color: "var(--desk-violet-deep)",
                                }}
                              >
                                {platformMeta.short}
                              </span>
                              <span
                                className="kh-tabular rounded-full px-2 py-0.5 text-[11px] font-medium"
                                style={{
                                  backgroundColor: "var(--desk-white)",
                                  border: "1px solid var(--desk-rule)",
                                  color: "var(--desk-ink)",
                                }}
                              >
                                {formatLanguageRouteCompact(
                                  session.source_lang || "km-en",
                                  session.target_lang || "en"
                                )}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <Link
                                href={`/capture/${encodeURIComponent(session.room_id)}`}
                                className="inline-flex min-h-[32px] items-center rounded-[6px] px-2.5 text-[12px] font-semibold transition-colors duration-120 hover:bg-white"
                                style={{
                                  border: "1px solid var(--desk-rule-strong)",
                                  color: "var(--desk-ink)",
                                }}
                              >
                                Resume
                              </Link>
                              {session.line_count > 0 && (
                                <button
                                  type="button"
                                  onClick={() => void copyTranscript(session)}
                                  className="inline-flex min-h-[32px] items-center gap-1 rounded-[6px] px-2.5 text-[12px] font-medium transition-colors duration-120 hover:bg-white"
                                  style={{
                                    border: "1px solid var(--desk-rule-strong)",
                                    color: "var(--desk-muted)",
                                  }}
                                >
                                  {copiedId === `tx-${session.room_id}` ? (
                                    <>
                                      <CheckIcon size={12} />
                                      <span>Copied</span>
                                    </>
                                  ) : (
                                    <>
                                      <CopyIcon size={12} />
                                      <span>Copy all</span>
                                    </>
                                  )}
                                </button>
                              )}
                              <Link
                                href={`/screen/${encodeURIComponent(session.room_id)}?mode=fullscreen`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex min-h-[32px] items-center gap-1 rounded-[6px] px-2.5 text-[12px] font-medium transition-colors duration-120 hover:bg-white"
                                style={{
                                  border: "1px solid var(--desk-rule-strong)",
                                  color: "var(--desk-muted)",
                                }}
                              >
                                <span>Screen</span>
                                <ExternalLinkIcon size={11} />
                              </Link>
                              {session.srt_ready && (
                                <a
                                  href={getExportSrtUrl(session.room_id, true)}
                                  className="inline-flex min-h-[32px] items-center gap-1 rounded-[6px] px-2.5 text-[12px] font-semibold transition-colors duration-120 hover:bg-white"
                                  style={{
                                    border: "1px solid var(--desk-rule-strong)",
                                    color: "var(--desk-ink)",
                                  }}
                                >
                                  <DownloadIcon size={12} />
                                  <span>.srt</span>
                                </a>
                              )}
                              {confirmDeleteRoom === session.room_id ? (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteRoom(session.room_id)}
                                  className="inline-flex min-h-[32px] items-center rounded-[6px] px-2.5 text-[12px] font-semibold text-white"
                                  style={{ backgroundColor: "var(--desk-red)" }}
                                >
                                  Confirm delete
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteRoom(session.room_id)}
                                  title="Delete room and transcript files"
                                  aria-label={`Delete ${session.room_id}`}
                                  className="inline-flex h-[32px] w-[32px] items-center justify-center rounded-[6px] transition-colors duration-120 hover:bg-white"
                                  style={{ color: "var(--desk-subtle)" }}
                                >
                                  <XIcon size={13} />
                                </button>
                              )}
                            </div>
                          </div>

                          <div
                            className="kh-tabular flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]"
                            style={{ color: "var(--desk-muted)" }}
                          >
                            <span>{formatRelativeClock(session.updated_ts)}</span>
                            <span>{session.line_count} lines</span>
                            <span>{session.word_count} words</span>
                            {glossaryCount > 0 && (
                              <span>
                                Glossary: {glossaryCount} {glossaryCount === 1 ? "term" : "terms"}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Real Transcript Cues */}
                        {visibleCues.length > 0 ? (
                          <div className="divide-y divide-[#EFE7FB]">
                            {visibleCues.map((cue) => (
                              <div
                                key={`${session.room_id}-${cue.segment_id}`}
                                className="grid grid-cols-[58px_1fr] gap-3 px-4 py-3 text-[14px]"
                              >
                                <span
                                  className="kh-tabular pt-0.5 text-[12px]"
                                  style={{ color: "var(--desk-subtle)" }}
                                >
                                  {formatCueOffset(cue.start_ms)}
                                </span>
                                <div className="flex min-w-0 flex-col gap-0.5">
                                  <p
                                    className="leading-6"
                                    lang={isKhmerDominant(cue.translated_text) ? "km" : undefined}
                                    style={{
                                      color: "var(--desk-ink)",
                                      fontFamily: isKhmerDominant(cue.translated_text)
                                        ? "var(--font-stage-khmer)"
                                        : "var(--font-brand)",
                                    }}
                                  >
                                    {cue.translated_text}
                                  </p>
                                  {cue.source_text &&
                                    cue.source_text !== cue.translated_text && (
                                      <p
                                        className="text-[13px] leading-6"
                                        lang={isKhmerDominant(cue.source_text) ? "km" : undefined}
                                        style={{
                                          color: "var(--desk-muted)",
                                          fontFamily: "var(--font-stage-khmer)",
                                        }}
                                      >
                                        {cue.source_text}
                                      </p>
                                    )}
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div
                            className="px-4 py-3 text-[13px]"
                            style={{ color: "var(--desk-muted)" }}
                          >
                            Room ready — no audio captured yet. Click Resume to start recording.
                          </div>
                        )}

                        {session.line_count > 4 && (
                          <button
                            type="button"
                            onClick={() => void handleToggleFullTranscript(session.room_id)}
                            className="w-full px-4 py-2.5 text-left text-[12px] font-semibold transition-colors duration-120 hover:bg-[#FAF9F6]"
                            style={{
                              borderTop: "1px solid #EFE7FB",
                              color: "var(--desk-violet-deep)",
                            }}
                          >
                            {loadingFullRoom === session.room_id
                              ? "Loading full transcript..."
                              : fullCues
                                ? "Collapse transcript"
                                : `View full transcript (${session.line_count} lines)`}
                          </button>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </main>

          {/* Right Column: Real Stats + Active Platform Setup + Server-Persisted Dictionary */}
          <aside className="flex flex-col gap-4">
            {/* Card 1: Real Workspace Stats */}
            <section
              className="flex flex-col gap-3 rounded-[14px] p-5"
              style={{
                backgroundColor: "var(--desk-stone)",
                border: "1px solid var(--desk-rule)",
              }}
            >
              <div className="flex items-baseline gap-2.5">
                <span className="font-editorial text-[30px] leading-9">
                  {(dashboard?.total_words ?? 0).toLocaleString()}
                </span>
                <span className="text-[14px]" style={{ color: "var(--desk-muted)" }}>
                  total words
                </span>
              </div>
              <div className="flex items-baseline gap-2.5">
                <span className="font-editorial text-[30px] leading-9">
                  {(dashboard?.total_lines ?? 0).toLocaleString()}
                </span>
                <span className="text-[14px]" style={{ color: "var(--desk-muted)" }}>
                  subtitle lines
                </span>
              </div>
              <div className="flex items-baseline gap-2.5">
                <span className="font-editorial text-[30px] leading-9">
                  {(dashboard?.total_sessions ?? 0).toLocaleString()}
                </span>
                <span className="text-[14px]" style={{ color: "var(--desk-muted)" }}>
                  {(dashboard?.total_sessions ?? 0) === 1 ? "meeting saved" : "meetings saved"}
                </span>
              </div>
            </section>

            {/* Card 2: Platform-Specific Workflow Guide (updates live as user picks platform) */}
            <section
              className="flex flex-col gap-2 rounded-[14px] p-5"
              style={{
                backgroundColor: "var(--desk-stone)",
                border: "1px solid var(--desk-rule)",
              }}
            >
              <h2 className="text-[14px] font-semibold">
                How {selectedPlatformMeta.label} capture works
              </h2>
              <p className="text-[13px] leading-5" style={{ color: "var(--desk-muted)" }}>
                {selectedPlatformMeta.guidance}
              </p>
            </section>

            {/* Card 3: Real Server-Persisted Languages & Dictionary */}
            <section
              className="flex flex-col gap-3.5 rounded-[14px] p-5"
              style={{
                backgroundColor: "var(--desk-stone)",
                border: "1px solid var(--desk-rule)",
              }}
            >
              <h2 className="text-[15px] font-semibold">Languages &amp; dictionary</h2>

              <div
                className="flex flex-col gap-1 rounded-[10px] p-3"
                style={{
                  backgroundColor: "var(--desk-white)",
                  border: "1px solid var(--desk-rule)",
                }}
              >
                <span className="text-[12px]" style={{ color: "var(--desk-subtle)" }}>
                  Default language route
                </span>
                <span className="text-[14px] font-semibold" style={{ color: "var(--desk-violet-deep)" }}>
                  {formatLanguageRoute(prefs.sourceLang, prefs.targetLang)}
                </span>
                <button
                  type="button"
                  onClick={() => setLangModalOpen(true)}
                  className="mt-1 self-start text-[12px] font-semibold underline underline-offset-2"
                  style={{ color: "var(--desk-ink)" }}
                >
                  Change languages
                </button>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="font-medium">Your dictionary</span>
                  <Link
                    href="/dictionary"
                    className="text-[12px] font-semibold underline underline-offset-2"
                    style={{ color: "var(--desk-violet-deep)" }}
                  >
                    {prefs.dictionary.length > 0
                      ? `Manage (${prefs.dictionary.length})`
                      : "Add terms"}
                  </Link>
                </div>

                {!dictionaryLoaded ? (
                  <p className="text-[12px]" style={{ color: "var(--desk-muted)" }}>
                    Loading dictionary...
                  </p>
                ) : prefs.dictionary.length === 0 ? (
                  <p className="text-[12px] leading-5" style={{ color: "var(--desk-muted)" }}>
                    No saved terms yet. Add your real speaker names, company terms, or Khmer vocabulary in{" "}
                    <Link href="/dictionary" className="underline" style={{ color: "var(--desk-ink)" }}>
                      Dictionary
                    </Link>{" "}
                    — they save on the server and load automatically into every room.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {prefs.dictionary.slice(0, 8).map((term) => (
                      <span
                        key={term}
                        className="rounded-full px-2.5 py-0.5 text-[12px]"
                        style={{
                          backgroundColor: "var(--desk-white)",
                          border: "1px solid var(--desk-rule)",
                          color: "var(--desk-ink)",
                        }}
                      >
                        {term}
                      </span>
                    ))}
                    {prefs.dictionary.length > 8 && (
                      <span className="px-1 py-0.5 text-[12px]" style={{ color: "var(--desk-muted)" }}>
                        +{prefs.dictionary.length - 8} more
                      </span>
                    )}
                  </div>
                )}
              </div>
            </section>
          </aside>
        </div>
      </div>

      {langModalOpen && (
        <LanguageModal
          open={langModalOpen}
          sourceLang={prefs.sourceLang}
          targetLang={prefs.targetLang}
          onClose={() => setLangModalOpen(false)}
          onSave={updateLanguages}
        />
      )}
    </div>
  );
}
