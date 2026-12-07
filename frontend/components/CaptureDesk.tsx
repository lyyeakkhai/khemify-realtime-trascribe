"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { AppSidebar } from "@/components/AppSidebar";
import {
  AlertTriangleIcon,
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  GlobeIcon,
  MicIcon,
  MonitorAudioIcon,
  PauseIcon,
  PipIcon,
  PlayIcon,
  StopIcon,
  SwapIcon,
} from "@/components/Icons";
import { LanguageModal } from "@/components/LanguageModal";
import { RmsMeterCanvas } from "@/components/RmsMeterCanvas";
import {
  MEETING_PLATFORMS,
  MeetingPlatform,
  RoomStatus,
  ServerWSMessage,
  SourceLang,
  SubtitleMessage,
  TARGET_LANGUAGES,
  TargetLang,
  countGlossaryTerms,
  formatLanguageRoute,
  formatLanguageRouteCompact,
  formatTimer,
  getExportSrtUrl,
  getIngestWsUrl,
  getPlatformMeta,
  getSession,
  isKhmerDominant,
  stopSessionHttp,
  updateSession,
  windowSubtitleText,
} from "@/lib/khemify";
import { useWorkspacePreferences } from "@/lib/workspace";

type CaptureState = "idle" | "live" | "paused" | "ended";
type InputSource = "mic" | "meeting" | "tab";
type WsConnState = "disconnected" | "connecting" | "connected" | "reconnecting";

const FLAT_RMS_THRESHOLD = 0.0025; // ~ -52 dBFS
const NO_AUDIO_TRIGGER_MS = 3000;
const PIP_CYCLE_TARGETS: TargetLang[] = ["en", "km", "zh", "same"];

export function CaptureDesk({ roomId }: { roomId: string }) {
  const { prefs, updateLanguages, addDictionaryTerms } = useWorkspacePreferences();

  const [captureState, setCaptureState] = useState<CaptureState>("idle");
  const [wsState, setWsState] = useState<WsConnState>("disconnected");
  const [roomStatus, setRoomStatus] = useState<RoomStatus>("connected");
  const [inputSource, setInputSource] = useState<InputSource>("mic");
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");

  const [meetingTitle, setMeetingTitle] = useState<string>("");
  const [platform, setPlatform] = useState<MeetingPlatform>("google_meet");
  const [glossary, setGlossary] = useState<string>("");
  const [savedGlossary, setSavedGlossary] = useState<string>("");
  const [sourceLang, setSourceLang] = useState<SourceLang>("km-en");
  const [targetLang, setTargetLang] = useState<TargetLang>("en");
  const [langModalOpen, setLangModalOpen] = useState(false);
  const [copiedOverlay, setCopiedOverlay] = useState(false);

  const [savingGlossary, setSavingGlossary] = useState(false);
  const [glossarySyncedMsg, setGlossarySyncedMsg] = useState<string | null>(null);

  const [noAudioAlert, setNoAudioAlert] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [sessionStartTs, setSessionStartTs] = useState<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [finalCount, setFinalCount] = useState<number>(0);
  const [bilingualExport, setBilingualExport] = useState<boolean>(true);
  const [copiedRoom, setCopiedRoom] = useState(false);

  const [previousFinal, setPreviousFinal] = useState<SubtitleMessage | null>(null);
  const [liveSubtitle, setLiveSubtitle] = useState<SubtitleMessage | null>(null);
  const [pipContainer, setPipContainer] = useState<HTMLElement | null>(null);
  const pipWindowRef = useRef<Window | null>(null);
  const liveSubtitleRef = useRef<SubtitleMessage | null>(null);

  // Refs for real-time audio & WebSocket lifecycle (zero 60fps React churn)
  const rmsRef = useRef<number>(0);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const backoffRef = useRef<number>(500);
  const shouldMaintainWsRef = useRef<boolean>(false);
  const captureStateRef = useRef<CaptureState>("idle");

  const audioCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamsRef = useRef<MediaStream[]>([]);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const sourceNodesRef = useRef<AudioNode[]>([]);

  const lastSoundAtRef = useRef<number>(0);
  const noAudioSentRef = useRef<boolean>(false);

  useEffect(() => {
    captureStateRef.current = captureState;
  }, [captureState]);

  useEffect(() => {
    liveSubtitleRef.current = liveSubtitle;
  }, [liveSubtitle]);

  // Load real persisted room metadata (title, platform, glossary, languages) from Go backend
  useEffect(() => {
    let cancelled = false;
    getSession(roomId)
      .then((info) => {
        if (cancelled) return;
        setMeetingTitle(info.title || "");
        const plat = info.platform || "google_meet";
        setPlatform(plat);
        setInputSource(getPlatformMeta(plat).recommendedInput);
        setGlossary(info.glossary || "");
        setSavedGlossary(info.glossary || "");
        setSourceLang(info.source_lang || "km-en");
        setTargetLang(info.target_lang || "en");
        setRoomStatus(info.status);
        setFinalCount(info.final_count);
        if (info.session_start_ts) {
          setSessionStartTs(info.session_start_ts);
        }
      })
      .catch(() => {
        // Room auto-creates on WS connect
      });
    return () => {
      cancelled = true;
    };
  }, [roomId]);

  // Enumerate microphone devices
  const refreshDevices = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const mics = list.filter((d) => d.kind === "audioinput");
      setDevices(mics);
      setSelectedDeviceId((prev) => prev || mics[0]?.deviceId || "");
    } catch {
      // Ignore before permission
    }
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return;
      try {
        const list = await navigator.mediaDevices.enumerateDevices();
        if (!active) return;
        const mics = list.filter((d) => d.kind === "audioinput");
        setDevices(mics);
        setSelectedDeviceId((prev) => prev || mics[0]?.deviceId || "");
      } catch {
        // Ignore before permission
      }
    };
    void load();
    if (typeof navigator !== "undefined" && navigator.mediaDevices) {
      navigator.mediaDevices.addEventListener?.("devicechange", refreshDevices);
      return () => {
        active = false;
        navigator.mediaDevices.removeEventListener?.("devicechange", refreshDevices);
      };
    }
    return () => {
      active = false;
    };
  }, [refreshDevices]);

  // Running wall-clock session timer (survives pauses & reconnects)
  useEffect(() => {
    if (!sessionStartTs || captureState === "ended" || captureState === "idle") {
      return;
    }
    const tick = () => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - sessionStartTs) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [sessionStartTs, captureState]);

  // Flat-audio detector (>3 seconds while live)
  useEffect(() => {
    if (captureState !== "live") {
      noAudioSentRef.current = false;
      return;
    }
    lastSoundAtRef.current = Date.now();
    const id = window.setInterval(() => {
      const silentFor = Date.now() - lastSoundAtRef.current;
      const isFlat = silentFor >= NO_AUDIO_TRIGGER_MS;
      setNoAudioAlert(isFlat);
      if (isFlat !== noAudioSentRef.current) {
        noAudioSentRef.current = isFlat;
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: "telemetry", no_audio: isFlat }));
        }
      }
    }, 350);
    return () => window.clearInterval(id);
  }, [captureState]);

  const sendControl = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const applyLanguages = useCallback(
    async (nextSource: SourceLang, nextTarget: TargetLang) => {
      setSourceLang(nextSource);
      setTargetLang(nextTarget);
      updateLanguages(nextSource, nextTarget);
      sendControl({
        type: "control",
        source_lang: nextSource,
        target_lang: nextTarget,
      });
      try {
        await updateSession(roomId, {
          source_lang: nextSource,
          target_lang: nextTarget,
        });
      } catch {
        // Will sync on capture start
      }
    },
    [roomId, sendControl, updateLanguages]
  );

  const handleQuickSwapLanguages = useCallback(() => {
    if (targetLang === "km") {
      void applyLanguages("km-en", "en");
    } else {
      void applyLanguages("en", "km");
    }
  }, [applyLanguages, targetLang]);

  const handleCycleTargetInPip = useCallback(() => {
    const idx = PIP_CYCLE_TARGETS.indexOf(targetLang);
    const next = PIP_CYCLE_TARGETS[(idx + 1) % PIP_CYCLE_TARGETS.length];
    void applyLanguages(sourceLang, next);
  }, [applyLanguages, sourceLang, targetLang]);

  const connectWebSocket = useCallback(() => {
    const openSocket = () => {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }

      setWsState((prev) => (prev === "disconnected" ? "connecting" : "reconnecting"));
      const ws = new WebSocket(getIngestWsUrl(roomId));
      ws.binaryType = "arraybuffer";
      wsRef.current = ws;

      ws.onopen = () => {
        backoffRef.current = 500;
        setWsState("connected");
        setErrorBanner(null);
        if (captureStateRef.current === "paused") {
          ws.send(JSON.stringify({ type: "control", action: "pause" }));
        } else if (captureStateRef.current === "live") {
          ws.send(JSON.stringify({ type: "control", action: "start" }));
        }
      };

      ws.onmessage = (event) => {
        if (typeof event.data !== "string") return;
        try {
          const msg = JSON.parse(event.data) as ServerWSMessage;
          if (msg.type === "status") {
            setRoomStatus(msg.status);
            if (msg.session_start_ts) {
              setSessionStartTs(msg.session_start_ts);
            }
            if (typeof msg.final_count === "number") {
              setFinalCount(msg.final_count);
            }
            if (msg.source_lang) {
              setSourceLang(msg.source_lang);
            }
            if (msg.target_lang) {
              setTargetLang(msg.target_lang);
            }
          } else if (msg.type === "subtitle") {
            const cur = liveSubtitleRef.current;
            if (cur && cur.segment_id !== msg.segment_id && cur.status === "final") {
              setPreviousFinal(cur);
            }
            setLiveSubtitle(msg);
            if (!msg.replay) {
              if (msg.status === "final") {
                setFinalCount((c) => c + 1);
              }
              if (
                msg.t2_ms &&
                msg.t2_ms > 0 &&
                typeof msg.latency_ms === "number" &&
                msg.latency_ms > 0
              ) {
                setLatencyMs(msg.latency_ms);
              }
            }
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onerror = () => {
        // Handled in onclose
      };

      ws.onclose = () => {
        wsRef.current = null;
        if (!shouldMaintainWsRef.current) {
          setWsState("disconnected");
          return;
        }
        setWsState("reconnecting");
        const delay = backoffRef.current;
        backoffRef.current = Math.min(3000, Math.round(delay * 1.8));
        reconnectTimerRef.current = window.setTimeout(() => {
          if (shouldMaintainWsRef.current) {
            openSocket();
          }
        }, delay);
      };
    };

    openSocket();
  }, [roomId]);

  const teardownAudio = useCallback(async () => {
    rmsRef.current = 0;
    try {
      workletNodeRef.current?.port.close();
      workletNodeRef.current?.disconnect();
    } catch {
      // ignore
    }
    workletNodeRef.current = null;
    for (const node of sourceNodesRef.current) {
      try {
        node.disconnect();
      } catch {
        // ignore
      }
    }
    sourceNodesRef.current = [];
    for (const s of mediaStreamsRef.current) {
      s.getTracks().forEach((t) => t.stop());
    }
    mediaStreamsRef.current = [];
    if (audioCtxRef.current) {
      try {
        await audioCtxRef.current.close();
      } catch {
        // ignore
      }
      audioCtxRef.current = null;
    }
  }, []);

  const startAudioCapture = useCallback(async () => {
    setErrorBanner(null);

    if (typeof window === "undefined" || !window.isSecureContext) {
      setErrorBanner(
        "Audio capture requires HTTPS or localhost. Open via localhost or an HTTPS tunnel."
      );
      return;
    }

    try {
      await updateSession(roomId, {
        glossary: glossary.trim(),
        source_lang: sourceLang,
        target_lang: targetLang,
      }).catch(() => null);
      setSavedGlossary(glossary.trim());

      const capturedStreams: MediaStream[] = [];

      if (inputSource === "meeting" || inputSource === "tab") {
        if (!navigator.mediaDevices?.getDisplayMedia) {
          setErrorBanner("Tab audio capture is not supported in this browser. Use Chrome or Edge.");
          return;
        }
        const displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });
        const audioTracks = displayStream.getAudioTracks();
        displayStream.getVideoTracks().forEach((t) => t.stop());
        if (audioTracks.length === 0) {
          setErrorBanner(
            "No tab audio was shared. Pick your Google Meet tab and check 'Also share tab audio'."
          );
          return;
        }
        capturedStreams.push(new MediaStream(audioTracks));
      }

      if (inputSource === "mic" || inputSource === "meeting") {
        const micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: selectedDeviceId ? { exact: selectedDeviceId } : undefined,
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
        capturedStreams.push(micStream);
        refreshDevices();
      }

      mediaStreamsRef.current = capturedStreams;

      const audioCtx = new AudioContext();
      audioCtxRef.current = audioCtx;
      if (audioCtx.state === "suspended") {
        await audioCtx.resume();
      }

      await audioCtx.audioWorklet.addModule("/pcm-processor.js");

      const workletNode = new AudioWorkletNode(audioCtx, "khemify-pcm-processor", {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
      });
      workletNodeRef.current = workletNode;

      const mixBus = audioCtx.createGain();
      mixBus.gain.value = capturedStreams.length > 1 ? 0.85 : 1.0;

      const createdNodes: AudioNode[] = [mixBus];
      for (const s of capturedStreams) {
        const srcNode = audioCtx.createMediaStreamSource(s);
        srcNode.connect(mixBus);
        createdNodes.push(srcNode);

        s.getAudioTracks().forEach((track) => {
          track.onended = () => {
            if (captureStateRef.current === "live") {
              setCaptureState("paused");
              captureStateRef.current = "paused";
              sendControl({ type: "control", action: "pause" });
              setErrorBanner("An audio source ended — resume or pick your input again.");
            }
          };
        });
      }
      sourceNodesRef.current = createdNodes;

      const silentGain = audioCtx.createGain();
      silentGain.gain.value = 0;

      mixBus.connect(workletNode);
      workletNode.connect(silentGain);
      silentGain.connect(audioCtx.destination);

      lastSoundAtRef.current = Date.now();
      workletNode.port.onmessage = (event: MessageEvent<{ pcm: ArrayBuffer; rms: number }>) => {
        const { pcm, rms } = event.data;
        rmsRef.current = captureStateRef.current === "live" ? rms : 0;

        if (captureStateRef.current !== "live") {
          return;
        }
        if (rms >= FLAT_RMS_THRESHOLD) {
          lastSoundAtRef.current = Date.now();
        }
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(pcm);
        }
      };

      shouldMaintainWsRef.current = true;
      setCaptureState("live");
      captureStateRef.current = "live";
      if (!sessionStartTs) {
        setSessionStartTs(Date.now());
      }

      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        connectWebSocket();
      } else {
        sendControl({ type: "control", action: "start" });
      }
    } catch (err) {
      await teardownAudio();
      setErrorBanner(
        err instanceof Error ? err.message : "Could not access the selected audio source."
      );
    }
  }, [
    connectWebSocket,
    glossary,
    inputSource,
    refreshDevices,
    roomId,
    selectedDeviceId,
    sendControl,
    sessionStartTs,
    sourceLang,
    targetLang,
    teardownAudio,
  ]);

  const handlePause = useCallback(() => {
    setCaptureState("paused");
    captureStateRef.current = "paused";
    setNoAudioAlert(false);
    rmsRef.current = 0;
    sendControl({ type: "control", action: "pause" });
  }, [sendControl]);

  const handleResume = useCallback(async () => {
    if (!audioCtxRef.current || mediaStreamsRef.current.length === 0) {
      await startAudioCapture();
      return;
    }
    if (audioCtxRef.current.state === "suspended") {
      await audioCtxRef.current.resume();
    }
    lastSoundAtRef.current = Date.now();
    setCaptureState("live");
    captureStateRef.current = "live";
    sendControl({ type: "control", action: "resume" });
  }, [sendControl, startAudioCapture]);

  const handleStop = useCallback(async () => {
    shouldMaintainWsRef.current = false;
    setCaptureState("ended");
    captureStateRef.current = "ended";
    setNoAudioAlert(false);
    sendControl({ type: "control", action: "stop" });
    await teardownAudio();

    try {
      const info = await stopSessionHttp(roomId);
      setFinalCount(info.final_count);
      setRoomStatus(info.status);
    } catch {
      // WS stop already sent
    }

    window.setTimeout(() => {
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsState("disconnected");
    }, 350);
  }, [roomId, sendControl, teardownAudio]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      shouldMaintainWsRef.current = false;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
      if (pipWindowRef.current && !pipWindowRef.current.closed) {
        pipWindowRef.current.close();
      }
      void teardownAudio();
    };
  }, [teardownAudio]);

  // Always-on-top Document PiP floating bar for Google Meet / Zoom / Slides
  const toggleFloatingBar = useCallback(async () => {
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.close();
      pipWindowRef.current = null;
      setPipContainer(null);
      return;
    }

    type DocumentPiP = {
      requestWindow: (opts?: { width?: number; height?: number }) => Promise<Window>;
    };
    const docPip = (window as unknown as { documentPictureInPicture?: DocumentPiP })
      .documentPictureInPicture;

    if (!docPip) {
      window.open(
        `/screen/${encodeURIComponent(roomId)}?mode=fullscreen`,
        `khemify-float-${roomId}`,
        "width=780,height=220,menubar=no,toolbar=no,location=no,status=no"
      );
      return;
    }

    try {
      const pipWin = await docPip.requestWindow({ width: 760, height: 168 });
      pipWindowRef.current = pipWin;
      pipWin.document.title = `Khemify Live — ${roomId}`;

      for (const el of Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))) {
        pipWin.document.head.appendChild(el.cloneNode(true));
      }
      pipWin.document.documentElement.className = document.documentElement.className;
      pipWin.document.documentElement.style.backgroundColor = "#111317";
      pipWin.document.body.style.margin = "0";
      pipWin.document.body.style.backgroundColor = "#111317";
      pipWin.document.body.style.overflow = "hidden";

      const mount = pipWin.document.createElement("div");
      mount.style.height = "100vh";
      pipWin.document.body.appendChild(mount);
      setPipContainer(mount);

      pipWin.addEventListener("pagehide", () => {
        pipWindowRef.current = null;
        setPipContainer(null);
      });
    } catch {
      // Dismissed
    }
  }, [roomId]);

  // Space shortcut to Pause / Resume
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON") {
        return;
      }
      if (captureStateRef.current === "live") {
        e.preventDefault();
        handlePause();
      } else if (captureStateRef.current === "paused") {
        e.preventDefault();
        void handleResume();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handlePause, handleResume]);

  async function handleSaveGlossary(alsoSaveWorkspace: boolean) {
    setSavingGlossary(true);
    try {
      const cleaned = glossary.trim();
      await updateSession(roomId, {
        glossary: cleaned,
        source_lang: sourceLang,
        target_lang: targetLang,
      });
      setSavedGlossary(cleaned);
      sendControl({
        type: "control",
        glossary: cleaned,
        source_lang: sourceLang,
        target_lang: targetLang,
      });
      if (alsoSaveWorkspace && cleaned) {
        await addDictionaryTerms(cleaned);
        setGlossarySyncedMsg("Synced live & saved to server dictionary");
      } else {
        setGlossarySyncedMsg("Synced live to room");
      }
      window.setTimeout(() => setGlossarySyncedMsg(null), 2000);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Failed to save glossary.");
    } finally {
      setSavingGlossary(false);
    }
  }

  async function copyRoomId() {
    try {
      await navigator.clipboard.writeText(roomId);
      setCopiedRoom(true);
      window.setTimeout(() => setCopiedRoom(false), 1500);
    } catch {
      // ignore
    }
  }

  async function handlePlatformChange(next: MeetingPlatform) {
    setPlatform(next);
    if (captureState !== "live") {
      setInputSource(getPlatformMeta(next).recommendedInput);
    }
    try {
      await updateSession(roomId, { platform: next });
    } catch {
      // ignore
    }
  }

  async function handleTitleBlur() {
    try {
      await updateSession(roomId, { title: meetingTitle.trim() });
    } catch {
      // ignore
    }
  }

  async function copyOverlayUrl() {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/screen/${encodeURIComponent(roomId)}?mode=overlay`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedOverlay(true);
      window.setTimeout(() => setCopiedOverlay(false), 1600);
    } catch {
      // ignore
    }
  }

  const platformMeta = getPlatformMeta(platform);
  const glossaryDirty = glossary.trim() !== savedGlossary;
  const termCount = countGlossaryTerms(glossary);
  const canExport = finalCount > 0 || captureState === "ended";
  const showNoAudioAlert = captureState === "live" && noAudioAlert;

  const connBadge = (() => {
    if (wsState === "reconnecting") {
      return { dot: "var(--desk-amber)", label: "Reconnecting" };
    }
    if (wsState === "connecting") {
      return { dot: "var(--desk-amber)", label: "Connecting" };
    }
    if (captureState === "live" && wsState === "connected") {
      return { dot: "var(--desk-green)", label: "Live" };
    }
    if (captureState === "paused") {
      return { dot: "var(--desk-amber)", label: "Paused" };
    }
    if (captureState === "ended") {
      return { dot: "var(--desk-subtle)", label: "Ended" };
    }
    return { dot: "var(--desk-subtle)", label: "Ready" };
  })();

  const previewPrimary = liveSubtitle?.translated_text
    ? windowSubtitleText(liveSubtitle.translated_text, 145)
    : "";
  const previewSource = liveSubtitle?.source_text
    ? windowSubtitleText(liveSubtitle.source_text, 145)
    : "";
  const prevPrimary = previousFinal?.translated_text
    ? windowSubtitleText(previousFinal.translated_text, 120)
    : "";
  const primaryIsKhmer =
    targetLang === "km" ||
    (targetLang === "same" && isKhmerDominant(previewPrimary));
  const currentTargetShort =
    TARGET_LANGUAGES.find((l) => l.code === targetLang)?.short ?? "EN";

  return (
    <div
      className="flex min-h-dvh flex-col pb-24 lg:flex-row lg:pb-0"
      style={{ backgroundColor: "var(--desk-vellum)", color: "var(--desk-ink)" }}
    >
      <AppSidebar
        activeNav="capture"
        activeRoomId={roomId}
        sourceLang={sourceLang}
        targetLang={targetLang}
        dictionaryCount={prefs.dictionary.length}
        gatewayOnline={wsState !== "reconnecting"}
        hasSessions={finalCount > 0}
        onOpenLanguages={() => setLangModalOpen(true)}
      />

      {/* Main Pure-White Rounded Capture Sheet */}
      <div
        className="flex flex-1 flex-col lg:mt-2 lg:rounded-tl-[16px]"
        style={{
          backgroundColor: "var(--desk-white)",
          borderTop: "1px solid var(--desk-rule)",
          borderLeft: "1px solid var(--desk-rule)",
        }}
      >
        <div className="mx-auto grid w-full max-w-[1180px] flex-1 grid-cols-1 gap-8 px-5 py-6 sm:px-9 sm:py-8 xl:grid-cols-[1fr_296px]">
          {/* Center Column: Room Header, Audio Input + Ruler, Recessed Stage, Transport */}
          <main className="flex min-w-0 flex-col gap-5">
            {/* Compact Top Room Strip with Editable Meeting Title, Platform, and Live Language Route */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  aria-label="Meeting title"
                  type="text"
                  value={meetingTitle}
                  onChange={(e) => setMeetingTitle(e.target.value)}
                  onBlur={() => void handleTitleBlur()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                  }}
                  placeholder={roomId}
                  className="max-w-[240px] rounded-[6px] border border-transparent bg-transparent px-1.5 py-0.5 text-[21px] font-semibold leading-7 tracking-tight transition-colors duration-120 hover:border-[#E6DCF5] focus:border-[#6A16D8] focus:bg-white focus:outline-none"
                  style={{ color: "var(--desk-ink)" }}
                />

                <button
                  type="button"
                  onClick={copyRoomId}
                  title="Copy room ID"
                  className="kh-tabular inline-flex min-h-[32px] items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium transition-colors duration-120 hover:bg-[#ECE3FA]"
                  style={{
                    backgroundColor: "var(--desk-stone)",
                    border: "1px solid var(--desk-rule)",
                    color: "var(--desk-muted)",
                  }}
                >
                  <span>{roomId}</span>
                  {copiedRoom ? <CheckIcon size={12} /> : <CopyIcon size={12} />}
                </button>

                <select
                  aria-label="Meeting platform"
                  value={platform}
                  onChange={(e) => void handlePlatformChange(e.target.value as MeetingPlatform)}
                  className="min-h-[32px] rounded-full px-3 text-[12px] font-semibold outline-none"
                  style={{
                    backgroundColor: "var(--desk-nav-hover)",
                    border: "1px solid var(--desk-rule-strong)",
                    color: "var(--desk-violet-deep)",
                  }}
                >
                  {MEETING_PLATFORMS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setLangModalOpen(true)}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition-colors duration-120 hover:bg-[#ECE3FA]"
                  style={{
                    backgroundColor: "var(--desk-vellum)",
                    border: "1px solid var(--desk-rule-strong)",
                    color: "var(--desk-violet-deep)",
                  }}
                  title="Change spoken and subtitle languages"
                >
                  <GlobeIcon size={13} />
                  <span>{formatLanguageRouteCompact(sourceLang, targetLang)}</span>
                  <ChevronDownIcon size={12} />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {platformMeta.displayAction === "overlay" ? (
                  <button
                    type="button"
                    onClick={() => void copyOverlayUrl()}
                    className="desk-btn desk-btn-gold min-h-[38px] px-3.5 text-[13px]"
                    style={{ minHeight: 38 }}
                  >
                    {copiedOverlay ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
                    <span>{copiedOverlay ? "Overlay URL copied" : "Copy OBS overlay URL"}</span>
                  </button>
                ) : (
                  <>
                    <Link
                      href={`/screen/${encodeURIComponent(roomId)}?mode=fullscreen`}
                      target="_blank"
                      rel="noreferrer"
                      className={`desk-btn min-h-[38px] px-3 text-[13px] ${
                        platformMeta.displayAction === "screen" ? "desk-btn-gold" : "desk-btn-outline"
                      }`}
                      style={{ minHeight: 38 }}
                    >
                      <span>Open screen</span>
                      <ExternalLinkIcon size={13} />
                    </Link>
                    <button
                      type="button"
                      onClick={() => void toggleFloatingBar()}
                      className={`desk-btn min-h-[38px] px-3.5 text-[13px] ${
                        pipContainer
                          ? "desk-btn-ink"
                          : platformMeta.displayAction === "float"
                            ? "desk-btn-gold"
                            : "desk-btn-outline"
                      }`}
                      style={{ minHeight: 38 }}
                      title="Pin an always-on-top floating subtitle bar over Google Meet, Zoom, or Teams"
                    >
                      <PipIcon size={14} />
                      <span>{pipContainer ? "Floating active" : "Float over apps"}</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Audio Input & 36-Segment Horizontal Ruler */}
            <section
              className="flex flex-col gap-3 rounded-[12px] p-4"
              style={{
                backgroundColor: "var(--desk-white)",
                border: "1px solid var(--desk-rule)",
              }}
            >
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                <div
                  className="inline-flex shrink-0 overflow-hidden rounded-[8px]"
                  role="radiogroup"
                  aria-label="Audio input mode"
                  style={{
                    border: "1px solid var(--desk-rule-strong)",
                    backgroundColor: "var(--desk-stone)",
                  }}
                >
                  {(
                    [
                      { id: "mic", label: "Mic", icon: <MicIcon size={14} /> },
                      { id: "meeting", label: "Meet (Mic + Tab)", icon: <MonitorAudioIcon size={14} /> },
                      { id: "tab", label: "Tab only", icon: null },
                    ] as const
                  ).map((opt) => {
                    const active = inputSource === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        disabled={captureState === "live"}
                        onClick={() => setInputSource(opt.id)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 px-3 text-[13px] font-semibold transition-colors duration-120 disabled:opacity-60"
                        style={{
                          backgroundColor: active ? "var(--desk-violet-deep)" : "transparent",
                          color: active ? "#FFFFFF" : "var(--desk-muted)",
                        }}
                      >
                        {opt.icon}
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>

                {inputSource !== "tab" && (
                  <div className="relative flex-1 min-w-0">
                    <select
                      aria-label="Microphone device"
                      value={selectedDeviceId}
                      disabled={captureState === "live"}
                      onChange={(e) => setSelectedDeviceId(e.target.value)}
                      className="desk-input min-h-[38px] w-full appearance-none pl-3 pr-9 text-[13px] leading-5 disabled:opacity-60"
                      style={{ minHeight: 38, fontFamily: "var(--font-brand)" }}
                    >
                      {devices.length === 0 ? (
                        <option value="">Default microphone</option>
                      ) : (
                        devices.map((d, idx) => (
                          <option key={d.deviceId || idx} value={d.deviceId}>
                            {d.label || `Microphone ${idx + 1}`}
                          </option>
                        ))
                      )}
                    </select>
                    <span
                      className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
                      style={{ color: "var(--desk-muted)" }}
                    >
                      <ChevronDownIcon size={15} />
                    </span>
                  </div>
                )}
              </div>

              <RmsMeterCanvas rmsRef={rmsRef} active={captureState === "live"} />

              {errorBanner ? (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-[8px] px-3 py-2 text-[13px] font-medium leading-5"
                  style={{
                    backgroundColor: "var(--desk-amber-bg)",
                    border: "1px solid var(--desk-amber)",
                    color: "var(--desk-amber-ink)",
                  }}
                >
                  <AlertTriangleIcon size={15} className="shrink-0" />
                  <span>{errorBanner}</span>
                </div>
              ) : showNoAudioAlert ? (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-[8px] px-3 py-2 text-[13px] font-semibold leading-5"
                  style={{
                    backgroundColor: "var(--desk-amber-bg)",
                    border: "1px solid var(--desk-amber)",
                    color: "var(--desk-amber-ink)",
                  }}
                >
                  <AlertTriangleIcon size={15} className="shrink-0" />
                  <span>No audio detected for 3s — check mic mute or selected input device.</span>
                </div>
              ) : captureState === "idle" ? (
                <p className="text-[12px] leading-5" style={{ color: "var(--desk-muted)" }}>
                  <strong style={{ color: "var(--desk-ink)" }}>{platformMeta.label}:</strong>{" "}
                  {platformMeta.guidance}
                </p>
              ) : null}
            </section>

            {/* Recessed Obsidian Live Program Stage */}
            <section className="flex flex-1 flex-col gap-2.5">
              <div className="flex items-center justify-between text-[13px]">
                <span className="font-semibold">Program preview</span>
                <span className="kh-tabular text-[12px]" style={{ color: "var(--desk-subtle)" }}>
                  {liveSubtitle
                    ? `${liveSubtitle.status === "final" ? "Final" : "Partial"} · ${formatLanguageRoute(sourceLang, targetLang)}`
                    : `${roomStatus} · ${formatLanguageRoute(sourceLang, targetLang)}`}
                </span>
              </div>

              <div
                className="flex min-h-[270px] flex-1 flex-col justify-end gap-5 rounded-[14px] p-6 sm:p-8"
                style={{ backgroundColor: "var(--stage-recessed)" }}
              >
                {prevPrimary && (
                  <p
                    className="stage-subtitle-line text-[18px] leading-[1.4] sm:text-[19px]"
                    lang={primaryIsKhmer ? "km" : undefined}
                    style={{
                      fontFamily: primaryIsKhmer
                        ? "var(--font-stage-khmer)"
                        : "var(--font-stage-latin)",
                      color: "var(--stage-previous)",
                    }}
                  >
                    {prevPrimary}
                  </p>
                )}

                {previewPrimary || previewSource ? (
                  <div className="flex flex-col gap-2.5">
                    <p
                      className="stage-subtitle-line text-[28px] font-semibold leading-[1.24] tracking-[-0.015em] sm:text-[34px]"
                      lang={primaryIsKhmer ? "km" : undefined}
                      style={{
                        fontFamily: primaryIsKhmer
                          ? "var(--font-stage-khmer)"
                          : "var(--font-stage-latin)",
                        color: "var(--stage-primary)",
                        opacity: liveSubtitle?.status === "final" ? 1 : 0.64,
                        paddingBlock: primaryIsKhmer ? 4 : 0,
                      }}
                    >
                      {previewPrimary || "…"}
                    </p>
                    {previewSource &&
                      targetLang !== "same" &&
                      previewSource !== previewPrimary && (
                        <p
                          className="stage-subtitle-line py-1 text-[17px] leading-[1.55] sm:text-[20px]"
                          lang={isKhmerDominant(previewSource) ? "km" : undefined}
                          style={{
                            fontFamily: "var(--font-stage-khmer)",
                            color: "var(--stage-secondary)",
                            opacity: liveSubtitle?.status === "final" ? 1 : 0.6,
                          }}
                        >
                          {previewSource}
                        </p>
                      )}
                  </div>
                ) : (
                  <p className="text-[15px] leading-6" style={{ color: "var(--stage-secondary)" }}>
                    Click Start capture below to stream live subtitles ({formatLanguageRoute(sourceLang, targetLang)}).
                  </p>
                )}
              </div>
            </section>

            {/* Transport Control Strip (Sticky dock on mobile) */}
            <section
              className="fixed inset-x-0 bottom-0 z-30 flex flex-wrap items-center justify-between gap-3 px-4 py-3 lg:static lg:rounded-[12px] lg:px-4 lg:py-3"
              style={{
                backgroundColor: "var(--desk-stone)",
                border: "1px solid var(--desk-rule)",
                paddingBottom: "max(12px, env(safe-area-inset-bottom))",
              }}
            >
              <div className="flex flex-1 flex-wrap items-center gap-2.5">
                {captureState === "idle" || captureState === "ended" ? (
                  <button
                    type="button"
                    onClick={() => void startAudioCapture()}
                    className="desk-btn desk-btn-primary min-w-[164px]"
                  >
                    <PlayIcon size={15} />
                    <span>{captureState === "ended" ? "Start new capture" : "Start capture"}</span>
                  </button>
                ) : captureState === "live" ? (
                  <>
                    <button
                      type="button"
                      onClick={handlePause}
                      className="desk-btn desk-btn-outline min-w-[116px]"
                    >
                      <PauseIcon size={15} />
                      <span>Pause</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleStop()}
                      className="desk-btn desk-btn-danger min-w-[116px]"
                    >
                      <StopIcon size={14} />
                      <span>Stop</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleResume()}
                      className="desk-btn desk-btn-primary min-w-[126px]"
                    >
                      <PlayIcon size={15} />
                      <span>Resume</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleStop()}
                      className="desk-btn desk-btn-danger min-w-[116px]"
                    >
                      <StopIcon size={14} />
                      <span>Stop</span>
                    </button>
                  </>
                )}

                {captureState === "ended" && canExport && (
                  <>
                    <a
                      href={getExportSrtUrl(roomId, bilingualExport)}
                      className="desk-btn desk-btn-gold"
                    >
                      <DownloadIcon size={15} />
                      <span>Download .srt</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => setBilingualExport((v) => !v)}
                      className="desk-btn desk-btn-outline px-3 text-[13px]"
                    >
                      {bilingualExport ? "Bilingual" : "Translated only"}
                    </button>
                  </>
                )}
              </div>

              <span
                className="kh-tabular hidden text-[12px] sm:inline"
                style={{ color: "var(--desk-subtle)" }}
              >
                Space pause / resume
              </span>
            </section>
          </main>

          {/* Right Khemify Day Summary, Language Route & Live Room Glossary Column */}
          <aside className="flex flex-col gap-4">
            {/* Card 1: Live Session Telemetry */}
            <section
              className="flex flex-col gap-3 rounded-[14px] p-5"
              style={{
                backgroundColor: "var(--desk-stone)",
                border: "1px solid var(--desk-rule)",
              }}
            >
              <div className="flex items-center justify-between">
                <div className="inline-flex items-center gap-2 text-[13px] font-semibold">
                  <span
                    className="inline-block h-2 w-2 rounded-full"
                    style={{ backgroundColor: connBadge.dot }}
                    aria-hidden="true"
                  />
                  <span>{connBadge.label}</span>
                </div>
                <span className="kh-tabular text-[12px]" style={{ color: "var(--desk-muted)" }}>
                  {latencyMs !== null ? `${latencyMs} ms` : "— ms"}
                </span>
              </div>

              <div className="flex items-baseline gap-2">
                <span className="font-editorial text-[32px] leading-9">
                  {formatTimer(elapsedSec)}
                </span>
                <span className="text-[13px]" style={{ color: "var(--desk-muted)" }}>
                  elapsed
                </span>
              </div>

              <div className="flex items-baseline gap-2">
                <span className="font-editorial text-[26px] leading-8">{finalCount}</span>
                <span className="text-[13px]" style={{ color: "var(--desk-muted)" }}>
                  {finalCount === 1 ? "line saved to .srt" : "lines saved to .srt"}
                </span>
              </div>

              <a
                href={canExport ? getExportSrtUrl(roomId, bilingualExport) : undefined}
                aria-disabled={!canExport}
                onClick={(e) => {
                  if (!canExport) e.preventDefault();
                }}
                className={`desk-btn desk-btn-outline mt-1 w-full min-h-[40px] text-[13px] ${
                  !canExport ? "pointer-events-none opacity-45" : ""
                }`}
                style={{ minHeight: 40 }}
              >
                <DownloadIcon size={14} />
                <span>Export .srt</span>
              </a>
            </section>

            {/* Card 2: Explicit Spoken -> Subtitles Route + Live Room Glossary */}
            <section
              className="flex flex-1 flex-col gap-4 rounded-[14px] p-5"
              style={{
                backgroundColor: "var(--desk-stone)",
                border: "1px solid var(--desk-rule)",
              }}
            >
              <div
                className="flex flex-col gap-2 rounded-[10px] p-3.5"
                style={{
                  backgroundColor: "var(--desk-white)",
                  border: "1px solid var(--desk-rule)",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium" style={{ color: "var(--desk-subtle)" }}>
                    Language route
                  </span>
                  <button
                    type="button"
                    onClick={handleQuickSwapLanguages}
                    className="inline-flex items-center gap-1 text-[12px] font-semibold"
                    style={{ color: "var(--desk-violet-deep)" }}
                    title="Swap English and Khmer direction"
                  >
                    <SwapIcon size={12} />
                    <span>Swap</span>
                  </button>
                </div>
                <div className="text-[14px] font-semibold">
                  {formatLanguageRoute(sourceLang, targetLang)}
                </div>
                <button
                  type="button"
                  onClick={() => setLangModalOpen(true)}
                  className="desk-btn desk-btn-outline mt-1 min-h-[36px] w-full text-[12px]"
                  style={{ minHeight: 36 }}
                >
                  Change languages
                </button>
              </div>

              <div className="flex flex-1 flex-col gap-1.5">
                <div className="flex items-baseline justify-between text-[13px]">
                  <label htmlFor="desk-glossary" className="font-semibold">
                    Room glossary
                  </label>
                  <span className="kh-tabular text-[12px]" style={{ color: "var(--desk-subtle)" }}>
                    {termCount} {termCount === 1 ? "term" : "terms"}
                  </span>
                </div>

                <textarea
                  id="desk-glossary"
                  value={glossary}
                  onChange={(e) => setGlossary(e.target.value)}
                  rows={7}
                  placeholder="Loaded from your Dictionary — add extra speaker names for this meeting..."
                  className="desk-input w-full flex-1 resize-y px-3 py-2.5 text-[13px]"
                />
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px]" style={{ color: "var(--desk-muted)" }}>
                    {glossarySyncedMsg
                      ? glossarySyncedMsg
                      : glossaryDirty
                        ? "Unsaved edits"
                        : "Synced to translator"}
                  </span>
                  <button
                    type="button"
                    disabled={!glossaryDirty || savingGlossary}
                    onClick={() => void handleSaveGlossary(false)}
                    className="desk-btn desk-btn-primary min-h-[38px] px-4 text-[13px]"
                    style={{ minHeight: 38 }}
                  >
                    {savingGlossary ? "Saving..." : "Apply live"}
                  </button>
                </div>
                {glossaryDirty && (
                  <button
                    type="button"
                    disabled={savingGlossary}
                    onClick={() => void handleSaveGlossary(true)}
                    className="self-start text-[12px] font-semibold underline underline-offset-2"
                    style={{ color: "var(--desk-violet-deep)" }}
                  >
                    Apply live &amp; save new terms to Workspace Dictionary
                  </button>
                )}
              </div>
            </section>
          </aside>
        </div>
      </div>

      {langModalOpen && (
        <LanguageModal
          open={langModalOpen}
          sourceLang={sourceLang}
          targetLang={targetLang}
          contextLabel={`Applies immediately to room "${roomId}" and saves as your workspace default.`}
          onClose={() => setLangModalOpen(false)}
          onSave={(s, t) => void applyLanguages(s, t)}
        />
      )}

      {/* Always-on-Top Floating Subtitle Bar (Document Picture-in-Picture Portal) */}
      {pipContainer &&
        createPortal(
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              height: "100vh",
              boxSizing: "border-box",
              padding: "12px 18px 14px",
              backgroundColor: "#111317",
              color: "#F5F7FA",
              fontFamily: "var(--font-brand)",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {captureState === "live" && wsState === "connected" ? (
                  <div className="flex items-end gap-[2.5px]" aria-hidden="true">
                    <span className="wave-bar wave-bar-live-1" style={{ backgroundColor: "#4ADE80" }} />
                    <span className="wave-bar wave-bar-live-2" style={{ backgroundColor: "#4ADE80" }} />
                    <span className="wave-bar wave-bar-live-3" style={{ backgroundColor: "#4ADE80" }} />
                    <span className="wave-bar wave-bar-live-4" style={{ backgroundColor: "#4ADE80" }} />
                  </div>
                ) : (
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 999,
                      backgroundColor: connBadge.dot,
                      display: "inline-block",
                    }}
                  />
                )}
                <span style={{ fontSize: 12, fontWeight: 600, color: "#F4F5F7" }}>
                  {connBadge.label}
                </span>
                <span className="kh-tabular" style={{ fontSize: 12, color: "#9CA3AF" }}>
                  {roomId} · {formatTimer(elapsedSec)}
                </span>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <button
                  type="button"
                  onClick={handleCycleTargetInPip}
                  title="Cycle subtitle output language (EN / KM / ZH / Same)"
                  style={{
                    minHeight: 28,
                    padding: "0 9px",
                    borderRadius: 6,
                    border: "1px solid rgba(255,255,255,0.16)",
                    backgroundColor: "rgba(143, 56, 246, 0.22)",
                    color: "#F6F0FF",
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Sub: {currentTargetShort}
                </button>
                {captureState === "live" ? (
                  <button
                    type="button"
                    onClick={handlePause}
                    style={{
                      minHeight: 28,
                      padding: "0 10px",
                      borderRadius: 6,
                      border: "1px solid rgba(255,255,255,0.16)",
                      backgroundColor: "rgba(255,255,255,0.06)",
                      color: "#F2B84B",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Pause
                  </button>
                ) : captureState === "paused" ? (
                  <button
                    type="button"
                    onClick={() => void handleResume()}
                    style={{
                      minHeight: 28,
                      padding: "0 10px",
                      borderRadius: 6,
                      border: "none",
                      backgroundColor: "#F2B84B",
                      color: "#1E0240",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Resume
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void startAudioCapture()}
                    style={{
                      minHeight: 28,
                      padding: "0 10px",
                      borderRadius: 6,
                      border: "none",
                      backgroundColor: "#F2B84B",
                      color: "#1E0240",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Start
                  </button>
                )}
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <p
                className="stage-subtitle-line"
                lang={primaryIsKhmer ? "km" : undefined}
                style={{
                  margin: 0,
                  fontFamily: primaryIsKhmer
                    ? "var(--font-stage-khmer)"
                    : "var(--font-stage-latin)",
                  fontSize: 21,
                  fontWeight: 600,
                  lineHeight: primaryIsKhmer ? 1.48 : 1.28,
                  color: "#F5F7FA",
                  opacity: liveSubtitle?.status === "final" ? 1 : 0.65,
                }}
              >
                {previewPrimary || "Listening for speech..."}
              </p>
              {previewSource &&
                targetLang !== "same" &&
                previewSource !== previewPrimary && (
                  <p
                    className="stage-subtitle-line"
                    lang={isKhmerDominant(previewSource) ? "km" : undefined}
                    style={{
                      margin: 0,
                      paddingBlock: 2,
                      fontFamily: "var(--font-stage-khmer)",
                      fontSize: 14,
                      fontWeight: 400,
                      lineHeight: 1.55,
                      color: "#9CA3AF",
                      opacity: liveSubtitle?.status === "final" ? 1 : 0.62,
                    }}
                  >
                    {previewSource}
                  </p>
                )}
            </div>
          </div>,
          pipContainer
        )}
    </div>
  );
}
