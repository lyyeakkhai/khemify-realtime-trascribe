"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { RmsMeterCanvas } from "@/components/RmsMeterCanvas";
import { MicIcon, StopIcon } from "@/components/Icons";
import {
  ServerWSMessage,
  SourceLang,
  SubtitleMessage,
  TargetLang,
  createSession,
  formatLanguageRouteCompact,
  getIngestWsUrl,
  isKhmerDominant,
} from "@/lib/khemify";

interface DashboardVoiceCheckProps {
  sourceLang: SourceLang;
  targetLang: TargetLang;
  glossary: string;
  asrProvider?: string;
  gatewayOnline: boolean;
  onSessionActivity?: () => void;
}

export function DashboardVoiceCheck({
  sourceLang,
  targetLang,
  glossary,
  asrProvider,
  gatewayOnline,
  onSessionActivity,
}: DashboardVoiceCheckProps) {
  const [status, setStatus] = useState<"idle" | "connecting" | "live">("idle");
  const [roomId, setRoomId] = useState<string>("voice-check");
  const [liveSub, setLiveSub] = useState<SubtitleMessage | null>(null);
  const [history, setHistory] = useState<SubtitleMessage[]>([]);
  const [latencyMS, setLatencyMS] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const workletRef = useRef<AudioWorkletNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rmsRef = useRef<number>(0);
  const liveRef = useRef<boolean>(false);
  const onSessionActivityRef = useRef(onSessionActivity);

  useEffect(() => {
    onSessionActivityRef.current = onSessionActivity;
  }, [onSessionActivity]);

  const stopTest = useCallback(async (notifyParent = false) => {
    liveRef.current = false;
    rmsRef.current = 0;

    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: "control", action: "stop" }));
        }
        wsRef.current.onerror = null;
        wsRef.current.onclose = null;
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    try {
      workletRef.current?.port.close();
      workletRef.current?.disconnect();
    } catch {
      // ignore
    }
    workletRef.current = null;

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    if (audioCtxRef.current) {
      try {
        await audioCtxRef.current.close();
      } catch {
        // ignore
      }
      audioCtxRef.current = null;
    }

    setStatus("idle");
    if (notifyParent) {
      onSessionActivityRef.current?.();
    }
  }, []);

  useEffect(() => {
    return () => {
      void stopTest(false);
    };
  }, [stopTest]);

  // Keep language updated live if user changes it while speaking.
  useEffect(() => {
    if (status === "live" && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: "control",
          source_lang: sourceLang,
          target_lang: targetLang,
        })
      );
    }
  }, [sourceLang, targetLang, status]);

  async function startTest() {
    setError(null);
    if (typeof window === "undefined" || !window.isSecureContext) {
      setError("Microphone requires HTTPS or localhost.");
      return;
    }

    setStatus("connecting");
    const testRoom = `voice-check-${Math.floor(100 + Math.random() * 900)}`;
    setRoomId(testRoom);

    try {
      // Create AudioContext synchronously inside the user click gesture (critical for Safari).
      const audioCtx = new AudioContext();
      audioCtxRef.current = audioCtx;
      if (audioCtx.state === "suspended") {
        void audioCtx.resume();
      }

      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      streamRef.current = micStream;

      if (audioCtx.state === "suspended") {
        await audioCtx.resume();
      }
      await audioCtx.audioWorklet.addModule("/pcm-processor.js");

      const worklet = new AudioWorkletNode(audioCtx, "khemify-pcm-processor", {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
      });
      workletRef.current = worklet;

      const src = audioCtx.createMediaStreamSource(micStream);
      const silent = audioCtx.createGain();
      silent.gain.value = 0;
      src.connect(worklet);
      worklet.connect(silent);
      silent.connect(audioCtx.destination);

      await createSession({
        room_id: testRoom,
        title: "Dashboard Live Voice Check",
        platform: "in_room",
        glossary,
        source_lang: sourceLang,
        target_lang: targetLang,
      });

      const wsUrl = getIngestWsUrl(testRoom);
      const ws = new WebSocket(wsUrl);
      ws.binaryType = "arraybuffer";
      wsRef.current = ws;

      ws.onopen = () => {
        if (wsRef.current !== ws) return;
        liveRef.current = true;
        setError(null);
        setStatus("live");
        ws.send(
          JSON.stringify({
            type: "control",
            action: "start",
            source_lang: sourceLang,
            target_lang: targetLang,
            glossary,
          })
        );
      };

      ws.onmessage = (event) => {
        if (typeof event.data !== "string") return;
        try {
          const msg = JSON.parse(event.data) as ServerWSMessage;
          if (msg.type === "subtitle") {
            setLiveSub(msg);
            if (
              typeof msg.t2_ms === "number" &&
              msg.t2_ms > 0 &&
              typeof msg.latency_ms === "number" &&
              msg.latency_ms > 0
            ) {
              setLatencyMS(msg.latency_ms);
            }
            if (msg.status === "final") {
              setHistory((prev) => {
                const exists = prev.some((item) => item.segment_id === msg.segment_id);
                if (exists) return prev;
                return [msg, ...prev].slice(0, 4);
              });
              onSessionActivityRef.current?.();
            }
          }
        } catch {
          // ignore malformed payload
        }
      };

      ws.onerror = () => {
        if (wsRef.current !== ws) return;
        setError(`Could not connect to live transcription WebSocket (${wsUrl}).`);
      };

      ws.onclose = (ev) => {
        if (wsRef.current !== ws) return;
        if (!liveRef.current && ev.code !== 1000) {
          setError(`Live transcription WebSocket closed (${ev.code}) for ${wsUrl}.`);
        }
        void stopTest(false);
      };

      worklet.port.onmessage = (event: MessageEvent<{ pcm: ArrayBuffer; rms: number }>) => {
        const { pcm, rms } = event.data;
        rmsRef.current = liveRef.current ? rms : 0;
        if (liveRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(pcm);
        }
      };
    } catch (err) {
      await stopTest(false);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to access microphone or reach the transcription gateway."
      );
    }
  }

  const activePrimary =
    liveSub?.translated_text || liveSub?.source_text || "";
  const activeSecondary =
    liveSub?.source_text && liveSub.source_text !== activePrimary
      ? liveSub.source_text
      : "";
  const primaryIsKhmer = isKhmerDominant(activePrimary);

  return (
    <section
      className="flex flex-col gap-3.5 rounded-[14px] p-5"
      style={{
        backgroundColor: "var(--desk-stone)",
        border: "1px solid var(--desk-rule)",
      }}
      aria-label="Live voice setup test"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[15px] font-semibold" style={{ color: "var(--desk-ink)" }}>
              Live voice check
            </h2>
            <span
              className="kh-tabular rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
              style={
                status === "live"
                  ? { backgroundColor: "#DCFCE7", color: "#15803D" }
                  : {
                      backgroundColor: "var(--desk-white)",
                      border: "1px solid var(--desk-rule)",
                      color: "var(--desk-muted)",
                    }
              }
            >
              {status === "live"
                ? latencyMS > 0
                  ? `Listening · ${latencyMS} ms`
                  : "Listening live"
                : status === "connecting"
                  ? "Connecting mic..."
                  : formatLanguageRouteCompact(sourceLang, targetLang)}
            </span>
          </div>
          <p className="text-[13px]" style={{ color: "var(--desk-muted)" }}>
            Speak Khmer or English right here on your dashboard to verify real voice transcription before joining a meeting.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {status === "live" && (
            <Link
              href={`/capture/${encodeURIComponent(roomId)}`}
              className="inline-flex min-h-[38px] items-center rounded-[8px] px-3 text-[12px] font-semibold transition-colors"
              style={{
                backgroundColor: "var(--desk-white)",
                border: "1px solid var(--desk-rule-strong)",
                color: "var(--desk-ink)",
              }}
            >
              Open full desk
            </Link>
          )}

          {status === "idle" ? (
            <button
              type="button"
              disabled={!gatewayOnline}
              onClick={() => void startTest()}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-[8px] px-4 text-[13px] font-semibold text-white transition-colors disabled:opacity-50"
              style={{ backgroundColor: "var(--desk-violet-deep)" }}
            >
              <MicIcon size={15} />
              <span>Speak to test live</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void stopTest(true)}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-[8px] px-4 text-[13px] font-semibold text-white transition-colors"
              style={{ backgroundColor: "var(--desk-red)" }}
            >
              <StopIcon size={14} />
              <span>Stop test</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Audio Meter */}
      {status === "live" && (
        <div
          className="rounded-[10px] px-3.5 py-2.5"
          style={{
            backgroundColor: "var(--desk-white)",
            border: "1px solid var(--desk-rule)",
          }}
        >
          <RmsMeterCanvas rmsRef={rmsRef} active={status === "live"} />
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-[8px] px-3.5 py-2.5 text-[13px] font-medium"
          style={{
            backgroundColor: "var(--desk-amber-bg)",
            border: "1px solid var(--desk-amber)",
            color: "var(--desk-amber-ink)",
          }}
        >
          {error}
        </div>
      )}

      {/* Recessed Real-Time Optical Subtitle Output */}
      {(status === "live" || liveSub || history.length > 0) && (
        <div
          className="flex flex-col gap-3 rounded-[12px] px-5 py-4"
          style={{
            backgroundColor: "var(--stage-bg)",
            color: "var(--stage-primary)",
            border: "1px solid rgba(255, 255, 255, 0.10)",
          }}
        >
          <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-white/60">
            <span className="kh-tabular">
              {asrProvider ? `Engine: ${asrProvider}` : "Live transcription stream"}
            </span>
            <span className="kh-tabular text-[#F2B84B]">
              {liveSub?.status === "partial"
                ? "Transcribing..."
                : liveSub?.status === "final"
                  ? "Finalized cue"
                  : status === "live"
                    ? "Speak into your microphone…"
                    : "Ready"}
            </span>
          </div>

          {activePrimary ? (
            <div className="flex flex-col gap-1.5">
              <p
                lang={primaryIsKhmer ? "km" : "en"}
                className="text-[20px] font-semibold leading-[1.4] text-white"
                style={
                  primaryIsKhmer
                    ? { fontFamily: "var(--font-stage-khmer)", lineHeight: "1.65" }
                    : undefined
                }
              >
                {activePrimary}
              </p>
              {activeSecondary && (
                <p
                  lang={isKhmerDominant(activeSecondary) ? "km" : "en"}
                  className="text-[14px] leading-[1.65] text-white/70"
                  style={
                    isKhmerDominant(activeSecondary)
                      ? { fontFamily: "var(--font-stage-khmer)" }
                      : undefined
                  }
                >
                  {activeSecondary}
                </p>
              )}
            </div>
          ) : (
            <p className="text-[14px] text-white/65">
              Say a Khmer or English sentence and pause briefly — your real transcript and translation will appear right here.
            </p>
          )}

          {history.length > 1 && (
            <div className="mt-1 flex flex-col gap-1.5 border-t border-white/10 pt-2.5">
              {history.slice(1).map((item) => (
                <p
                  key={item.segment_id}
                  className="text-[13px] leading-[1.55] text-white/55"
                  lang={isKhmerDominant(item.translated_text || item.source_text) ? "km" : "en"}
                  style={
                    isKhmerDominant(item.translated_text || item.source_text)
                      ? { fontFamily: "var(--font-stage-khmer)" }
                      : undefined
                  }
                >
                  {item.translated_text || item.source_text}
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
