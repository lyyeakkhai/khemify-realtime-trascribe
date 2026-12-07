"use client";

import React, { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { MaximizeIcon } from "@/components/Icons";
import {
  RoomStatus,
  ServerWSMessage,
  SubtitleMessage,
  TargetLang,
  getScreenWsUrl,
  isKhmerDominant,
  windowSubtitleText,
} from "@/lib/khemify";

type ScreenMode = "fullscreen" | "overlay";
type FontScale = "sm" | "md" | "lg";

const SCALE_FACTOR: Record<FontScale, number> = {
  sm: 0.86,
  md: 1,
  lg: 1.15,
};

export function SubtitleScreen({ roomId }: { roomId: string }) {
  const searchParams = useSearchParams();
  const modeParam = (searchParams.get("mode") || "fullscreen").toLowerCase();
  const mode: ScreenMode = modeParam === "overlay" ? "overlay" : "fullscreen";
  const forcePill = searchParams.get("pill") === "1";

  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [wsReconnecting, setWsReconnecting] = useState<boolean>(false);
  const [roomStatus, setRoomStatus] = useState<RoomStatus>("connected");
  const [targetLang, setTargetLang] = useState<TargetLang>("en");
  const [fontScale, setFontScale] = useState<FontScale>("md");
  const [cursorHidden, setCursorHidden] = useState<boolean>(false);
  const [controlsVisible, setControlsVisible] = useState<boolean>(false);

  const [previousFinal, setPreviousFinal] = useState<SubtitleMessage | null>(null);
  const [activeCue, setActiveCue] = useState<SubtitleMessage | null>(null);
  const [isStreamingActive, setIsStreamingActive] = useState<boolean>(false);
  const [overlayVisible, setOverlayVisible] = useState<boolean>(false);

  const activeCueRef = useRef<SubtitleMessage | null>(null);
  const overlayFadeTimerRef = useRef<number | null>(null);
  const streamActivityTimerRef = useRef<number | null>(null);

  useEffect(() => {
    activeCueRef.current = activeCue;
  }, [activeCue]);

  // Apply stage background class to html & body (matte #0B0D10 or transparent overlay)
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const cls = mode === "overlay" ? "khemify-overlay" : "khemify-stage";
    html.classList.add(cls);
    body.classList.add(cls);
    return () => {
      html.classList.remove("khemify-stage", "khemify-overlay");
      body.classList.remove("khemify-stage", "khemify-overlay");
    };
  }, [mode]);

  // Auto-hide cursor & hover utility controls after 3s of pointer inactivity in fullscreen mode
  useEffect(() => {
    if (mode !== "fullscreen") return;
    let hideTimer: number | null = null;
    const onMove = () => {
      setCursorHidden(false);
      setControlsVisible(true);
      if (hideTimer !== null) window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => {
        setCursorHidden(true);
        setControlsVisible(false);
      }, 3000);
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    hideTimer = window.setTimeout(() => setCursorHidden(true), 3000);
    return () => {
      window.removeEventListener("mousemove", onMove);
      if (hideTimer !== null) window.clearTimeout(hideTimer);
    };
  }, [mode]);

  // Persistent WebSocket with exponential backoff (500 ms -> 3000 ms)
  useEffect(() => {
    let closedByUnmount = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let backoff = 500;
    const seenReplayIds = new Set<string>();

    const bumpActivity = () => {
      setIsStreamingActive(true);
      if (streamActivityTimerRef.current !== null) {
        window.clearTimeout(streamActivityTimerRef.current);
      }
      streamActivityTimerRef.current = window.setTimeout(() => {
        setIsStreamingActive(false);
      }, 2200);

      setOverlayVisible(true);
      if (overlayFadeTimerRef.current !== null) {
        window.clearTimeout(overlayFadeTimerRef.current);
      }
      overlayFadeTimerRef.current = window.setTimeout(() => {
        setOverlayVisible(false);
      }, 8000);
    };

    const connect = () => {
      if (closedByUnmount) return;
      ws = new WebSocket(getScreenWsUrl(roomId));

      ws.onopen = () => {
        backoff = 500;
        setWsConnected(true);
        setWsReconnecting(false);
      };

      ws.onmessage = (event) => {
        if (typeof event.data !== "string") return;
        try {
          const msg = JSON.parse(event.data) as ServerWSMessage;
          if (msg.type === "status") {
            setRoomStatus(msg.status);
            if (msg.target_lang) {
              setTargetLang(msg.target_lang);
            }
            return;
          }
          if (msg.type === "subtitle") {
            if (msg.target_lang) {
              setTargetLang(msg.target_lang);
            }
            if (msg.replay) {
              if (seenReplayIds.has(msg.segment_id)) return;
              seenReplayIds.add(msg.segment_id);
              const cur = activeCueRef.current;
              if (cur && cur.segment_id !== msg.segment_id && cur.status === "final") {
                setPreviousFinal(cur);
              }
              setActiveCue(msg);
              setOverlayVisible(true);
              return;
            }

            bumpActivity();
            const cur = activeCueRef.current;
            if (cur && cur.segment_id !== msg.segment_id && cur.status === "final") {
              setPreviousFinal(cur);
            }
            setActiveCue(msg);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onerror = () => {
        // Handled by onclose
      };

      ws.onclose = () => {
        ws = null;
        if (closedByUnmount) return;
        setWsConnected(false);
        setWsReconnecting(true);
        const delay = backoff;
        backoff = Math.min(3000, Math.round(backoff * 1.8));
        reconnectTimer = window.setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      closedByUnmount = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (overlayFadeTimerRef.current !== null) window.clearTimeout(overlayFadeTimerRef.current);
      if (streamActivityTimerRef.current !== null) window.clearTimeout(streamActivityTimerRef.current);
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
    };
  }, [roomId]);

  function toggleBrowserFullscreen() {
    if (typeof document === "undefined") return;
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.();
    } else {
      void document.exitFullscreen?.();
    }
  }

  // Derive pill presentation
  const pillState = (() => {
    if (wsReconnecting || roomStatus === "reconnecting") {
      return { tone: "amber" as const, label: "Reconnecting...", liveWave: false };
    }
    if (roomStatus === "no_audio") {
      return { tone: "amber" as const, label: "No audio", liveWave: false };
    }
    if (roomStatus === "paused") {
      return { tone: "muted" as const, label: "Paused", liveWave: false };
    }
    if (roomStatus === "ended") {
      return { tone: "muted" as const, label: "Session ended", liveWave: false };
    }
    if (wsConnected && (roomStatus === "live" || isStreamingActive)) {
      return { tone: "live" as const, label: "Live", liveWave: true };
    }
    return { tone: "idle" as const, label: "Ready", liveWave: false };
  })();

  const showPill =
    mode === "fullscreen" ||
    forcePill ||
    pillState.tone === "amber" ||
    roomStatus === "paused";

  const scale = SCALE_FACTOR[fontScale];
  const primaryIsKhmer =
    targetLang === "km" || (activeCue?.translated_text ? isKhmerDominant(activeCue.translated_text) : false);

  const activePrimaryText = activeCue?.translated_text
    ? windowSubtitleText(activeCue.translated_text, mode === "overlay" ? 115 : 155)
    : "";
  const activeSourceText = activeCue?.source_text
    ? windowSubtitleText(activeCue.source_text, mode === "overlay" ? 115 : 155)
    : "";
  const prevPrimaryText = previousFinal?.translated_text
    ? windowSubtitleText(previousFinal.translated_text, 120)
    : "";

  const isPartial = activeCue?.status === "partial";

  // Top-right Wispr-style floating status pill
  const statusPill = showPill ? (
    <div
      className="fixed z-30 flex items-center gap-2.5 rounded-full px-3.5 transition-opacity duration-200"
      style={{
        top: "clamp(18px, 3vh, 30px)",
        right: "clamp(20px, 3vw, 38px)",
        height: 32,
        backgroundColor: "var(--stage-pill-bg)",
        border: `1px solid ${
          pillState.tone === "amber" ? "rgba(242, 184, 75, 0.45)" : "var(--stage-pill-border)"
        }`,
        opacity: pillState.tone === "idle" ? 0.55 : 0.92,
      }}
      role="status"
      aria-live="polite"
    >
      {pillState.liveWave ? (
        <div className="flex items-end gap-[2.5px]" aria-hidden="true">
          <span
            className={`wave-bar ${isStreamingActive ? "wave-bar-live-1" : "wave-bar-idle-1"}`}
            style={{ backgroundColor: "var(--kh-signal-green)" }}
          />
          <span
            className={`wave-bar ${isStreamingActive ? "wave-bar-live-2" : "wave-bar-idle-2"}`}
            style={{ backgroundColor: "var(--kh-signal-green)" }}
          />
          <span
            className={`wave-bar ${isStreamingActive ? "wave-bar-live-3" : "wave-bar-idle-3"}`}
            style={{ backgroundColor: "var(--kh-signal-green)" }}
          />
          <span
            className={`wave-bar ${isStreamingActive ? "wave-bar-live-4" : "wave-bar-idle-4"}`}
            style={{ backgroundColor: "var(--kh-signal-green)" }}
          />
        </div>
      ) : (
        <span
          className="inline-block h-2 w-2 rounded-full"
          style={{
            backgroundColor:
              pillState.tone === "amber"
                ? "var(--kh-gold-400)"
                : pillState.tone === "live"
                  ? "var(--kh-signal-green)"
                  : "var(--stage-secondary)",
          }}
          aria-hidden="true"
        />
      )}
      <span
        className="text-[12px] font-semibold leading-4"
        style={{
          color:
            pillState.tone === "amber" ? "var(--kh-gold-400)" : "var(--stage-primary)",
        }}
      >
        {pillState.label}
      </span>
    </div>
  ) : null;

  // OVERLAY MODE (?mode=overlay) — Translucent bottom-third plate for OBS / slides
  if (mode === "overlay") {
    const hasContent = Boolean(activePrimaryText || activeSourceText);
    return (
      <div className="relative h-dvh w-full overflow-hidden bg-transparent">
        {statusPill}
        <div
          className="fixed inset-x-0 flex justify-center transition-opacity duration-300"
          style={{
            bottom: "clamp(18px, 4vh, 42px)",
            paddingInline: "clamp(20px, 5vw, 72px)",
            opacity: hasContent && overlayVisible ? 1 : 0,
            pointerEvents: "none",
          }}
        >
          <div
            className="w-full max-w-[1160px] rounded-[10px]"
            style={{
              backgroundColor: "var(--stage-plate)",
              backdropFilter: "blur(10px)",
              WebkitBackdropFilter: "blur(10px)",
              border: "1px solid var(--stage-plate-border)",
              padding: "16px 24px 18px",
            }}
          >
            {activeCue?.speaker && (
              <div
                className="mb-1 text-[13px] font-semibold"
                style={{ color: "var(--kh-gold-400)" }}
              >
                {activeCue.speaker}
              </div>
            )}
            <p
              className="stage-subtitle-line text-left font-semibold"
              lang={primaryIsKhmer ? "km" : undefined}
              style={{
                fontFamily: primaryIsKhmer
                  ? "var(--font-stage-khmer)"
                  : "var(--font-stage-latin)",
                fontSize: `calc(clamp(28px, 2.8vw, 44px) * ${scale})`,
                lineHeight: primaryIsKhmer ? 1.5 : 1.22,
                letterSpacing: primaryIsKhmer ? "0" : "-0.015em",
                color: "var(--stage-primary)",
                textShadow: "0 1px 2px rgba(0, 0, 0, 0.45)",
                opacity: isPartial ? 0.64 : 1,
                paddingBlock: primaryIsKhmer ? 4 : 0,
              }}
            >
              {activePrimaryText || "\u00A0"}
            </p>
            {activeSourceText &&
              targetLang !== "same" &&
              activeSourceText !== activePrimaryText && (
              <p
                className="stage-subtitle-line mt-1.5 py-1 text-left font-normal"
                lang={isKhmerDominant(activeSourceText) ? "km" : undefined}
                style={{
                  fontFamily: "var(--font-stage-khmer)",
                  fontSize: `calc(clamp(18px, 1.8vw, 26px) * ${scale})`,
                  lineHeight: 1.55,
                  color: "var(--stage-secondary)",
                  opacity: isPartial ? 0.6 : 1,
                }}
              >
                {activeSourceText}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  // FULLSCREEN MODE (?mode=fullscreen, default) — Matte dark #0B0D10 cinema/projector stage
  return (
    <div
      className={`relative flex h-dvh w-full flex-col justify-end overflow-hidden ${
        cursorHidden ? "cursor-none" : ""
      }`}
      style={{
        backgroundColor: "var(--stage-bg)",
        paddingInline: "clamp(28px, 8vw, 128px)",
        paddingBottom: "clamp(48px, 10vh, 112px)",
        paddingTop: "clamp(64px, 10vh, 96px)",
      }}
    >
      {statusPill}

      {/* Hover-only AV tech controls (top-left, completely invisible until mouse moves) */}
      <div
        className="fixed z-30 flex items-center gap-1.5 rounded-full px-2 py-1 transition-opacity duration-200"
        style={{
          top: "clamp(18px, 3vh, 30px)",
          left: "clamp(20px, 3vw, 38px)",
          backgroundColor: "var(--stage-pill-bg)",
          border: "1px solid var(--stage-pill-border)",
          opacity: controlsVisible ? 0.85 : 0,
          pointerEvents: controlsVisible ? "auto" : "none",
        }}
      >
        {(["sm", "md", "lg"] as FontScale[]).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setFontScale(s)}
            className="min-h-[28px] min-w-[28px] rounded-full px-2 text-[12px] font-semibold transition-colors duration-150"
            style={{
              backgroundColor: fontScale === s ? "rgba(255,255,255,0.16)" : "transparent",
              color: fontScale === s ? "var(--stage-primary)" : "var(--stage-secondary)",
            }}
            title={`Subtitle size ${s.toUpperCase()}`}
          >
            {s === "sm" ? "S" : s === "md" ? "M" : "L"}
          </button>
        ))}
        <button
          type="button"
          onClick={toggleBrowserFullscreen}
          className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded-full px-2 transition-colors duration-150"
          style={{ color: "var(--stage-primary)" }}
          title="Toggle browser fullscreen"
          aria-label="Toggle browser fullscreen"
        >
          <MaximizeIcon size={14} />
        </button>
      </div>

      {/* Left-aligned safe-zone subtitle column inside horizontally centered stage frame */}
      <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-7">
        {/* Previous finalized line — restrained 30% context */}
        <div
          className="min-h-[44px] transition-opacity duration-200"
          style={{ opacity: prevPrimaryText ? 1 : 0 }}
          aria-hidden={!prevPrimaryText}
        >
          {prevPrimaryText && (
            <p
              className="stage-subtitle-line text-left font-medium"
              lang={targetLang === "km" ? "km" : undefined}
              style={{
                fontFamily:
                  targetLang === "km" ? "var(--font-stage-khmer)" : "var(--font-stage-latin)",
                fontSize: `calc(clamp(26px, 2.3vw, 34px) * ${scale})`,
                lineHeight: targetLang === "km" ? 1.5 : 1.3,
                color: "var(--stage-previous)",
              }}
            >
              {prevPrimaryText}
            </p>
          )}
        </div>

        {/* Active live subtitle block — locked vertical baseline & locked font-weight */}
        <div className="flex min-h-[200px] flex-col justify-end gap-4 sm:min-h-[240px]">
          {activePrimaryText || activeSourceText ? (
            <>
              {activeCue?.speaker && (
                <div
                  className="text-[16px] font-semibold"
                  style={{ color: "var(--kh-gold-400)" }}
                >
                  {activeCue.speaker}
                </div>
              )}

              {/* Primary Translated Text (48px - 64px) */}
              <p
                className="stage-subtitle-line text-left font-semibold"
                lang={primaryIsKhmer ? "km" : undefined}
                style={{
                  fontFamily: primaryIsKhmer
                    ? "var(--font-stage-khmer)"
                    : "var(--font-stage-latin)",
                  fontSize: `calc(clamp(40px, 4.2vw, 64px) * ${scale})`,
                  lineHeight: primaryIsKhmer ? 1.5 : 1.24,
                  letterSpacing: primaryIsKhmer ? "0" : "-0.015em",
                  color: "var(--stage-primary)",
                  opacity: isPartial ? 0.62 : 1,
                  paddingBlock: primaryIsKhmer ? 6 : 2,
                }}
              >
                {activePrimaryText || "\u00A0"}
              </p>

              {/* Secondary Original Khmer-English Source (28px - 36px, line-height 1.55) */}
              {activeSourceText &&
                targetLang !== "same" &&
                activeSourceText !== activePrimaryText && (
                <p
                  className="stage-subtitle-line text-left font-normal"
                  lang={isKhmerDominant(activeSourceText) ? "km" : undefined}
                  style={{
                    fontFamily: "var(--font-stage-khmer)",
                    fontSize: `calc(clamp(24px, 2.4vw, 36px) * ${scale})`,
                    lineHeight: 1.55,
                    color: "var(--stage-secondary)",
                    opacity: isPartial ? 0.6 : 1,
                    paddingBlock: 6,
                  }}
                >
                  {activeSourceText}
                </p>
              )}
            </>
          ) : (
            <div className="flex flex-col gap-2">
              <p
                className="text-left font-medium"
                style={{
                  fontFamily: "var(--font-stage-latin)",
                  fontSize: "clamp(24px, 2.2vw, 32px)",
                  lineHeight: 1.35,
                  color: "var(--stage-secondary)",
                  opacity: 0.7,
                }}
              >
                Waiting for speaker audio in room {roomId}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
