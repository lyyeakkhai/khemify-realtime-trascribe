"use client";

import React, { useState } from "react";
import Link from "next/link";
import { MarketingShell } from "@/components/landing/MarketingShell";

interface PipelineStage {
  id: string;
  step: string;
  title: string;
  timing: string;
  protocol: string;
  summary: string;
  detail: string;
}

const PIPELINE_STAGES: PipelineStage[] = [
  {
    id: "capture",
    step: "1",
    title: "Browser or Meet Audio Capture",
    timing: "30 ms frames",
    protocol: "AudioWorklet · 16 kHz PCM",
    summary: "Zero-copy downsampling directly in your browser or Chrome Extension.",
    detail:
      "Your laptop microphone or active Google Meet tab audio is resampled to 16 kHz, 16-bit signed little-endian mono PCM inside an AudioWorkletProcessor. Every 30 ms frame streams binary bytes straight over a persistent WebSocket.",
  },
  {
    id: "gateway",
    step: "2",
    title: "Pure-Go WebSocket Hub",
    timing: "< 5 ms routing",
    protocol: "Go · coder/websocket",
    summary: "Single static binary managing rooms, takeover safety, and clock sync.",
    detail:
      "Each room holds a wall-clock session timer, optional pure-Go RMS voice activity pre-roll, last-writer-wins operator takeover protection, and instant 3-cue replay whenever a new conference screen connects mid-meeting.",
  },
  {
    id: "asr",
    step: "3",
    title: "Streaming Speech Recognition",
    timing: "~350–480 ms",
    protocol: "Pluggable ASR Provider",
    summary: "Real-time Khmer–English partials with live vocabulary guidance.",
    detail:
      "The gateway forwards PCM frames to the configured streaming ASR engine (Mistral Voxtral Realtime 3, Smean, local Veaja v3, or deterministic mock mode for testing) while carrying active language hints and custom dictionary context.",
  },
  {
    id: "translate",
    step: "4",
    title: "Clause-Level Streaming Translation",
    timing: "~180–260 ms TTFT",
    protocol: "REST SSE · 3-line ContextRing",
    summary: "Streams partial and final translations without waiting for long pauses.",
    detail:
      "Hybrid clause triggers (600 ms pause, 5-word growth, or final segment boundary) send the latest utterance alongside the previous 3 lines of context and your room glossary so pronouns and brand names remain consistent.",
  },
  {
    id: "deliver",
    step: "5",
    title: "Room Screen, Overlay & .srt Export",
    timing: "< 800 ms target",
    protocol: "WS Broadcast + UTF-8 BOM .srt",
    summary: "Simultaneous live rendering and archival persistence.",
    detail:
      "Every subtitle cue fans out to connected fullscreen displays, transparent OBS lower-thirds, Document PiP bars, and Google Meet Shadow DOM overlays while an async buffered writer commits valid bilingual .srt files to disk.",
  },
];

const SAMPLE_SRT = `1
00:00:04,120 --> 00:00:08,640
Good morning Q3 team — today we are reviewing our Phnom Penh launch plan.
សួស្តីក្រុមការងារ Q3 ថ្ងៃនេះយើងពិភាក្សាអំពីផែនការ launch នៅភ្នំពេញ។

2
00:00:09,050 --> 00:00:13,400
Please send the final contract and project scope to the legal team before 5:00 PM.
សូមផ្ញើ contract និង scope ចុងក្រោយទៅ legal team មុនម៉ោង ៥ ល្ងាច។`;

export function HowItWorksView() {
  const [selectedId, setSelectedId] = useState<string>("capture");
  const [copiedSrt, setCopiedSrt] = useState(false);

  const selectedStage =
    PIPELINE_STAGES.find((stage) => stage.id === selectedId) ?? PIPELINE_STAGES[0];

  async function handleCopySrt() {
    try {
      await navigator.clipboard.writeText(SAMPLE_SRT);
      setCopiedSrt(true);
      setTimeout(() => setCopiedSrt(false), 1800);
    } catch {
      setCopiedSrt(false);
    }
  }

  return (
    <MarketingShell>
      {/* Header */}
      <section className="px-4 pb-10 pt-10 sm:px-6 lg:px-10 lg:pt-14">
        <div className="mx-auto max-w-[1200px]">
          <div className="max-w-[760px]">
            <h1 className="apple-display text-[38px] font-extrabold leading-[1.06] tracking-[-0.035em] text-[#1E0240] sm:text-[52px]">
              From spoken Khmer to live meeting subtitles in five clean stages.
            </h1>
            <p className="mt-4 max-w-[64ch] text-[17px] leading-[1.6] text-[#52406E] sm:text-[19px]">
              No heavy media servers, no video bots joining your call, and no post-meeting waiting. Click any stage below to inspect how audio moves through Khemify Live.
            </p>
          </div>
        </div>
      </section>

      {/* Interactive Pipeline Stage Explorer */}
      <section id="pipeline" className="px-4 py-6 sm:px-6 lg:px-10">
        <div className="mx-auto max-w-[1200px]">
          <div className="apple-glass-pane rounded-[32px] p-5 sm:p-8">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1.15fr]">
              {/* Left Stage Selector List */}
              <div className="flex flex-col gap-2" role="tablist" aria-label="Streaming pipeline stages">
                {PIPELINE_STAGES.map((stage) => {
                  const active = stage.id === selectedId;
                  return (
                    <button
                      key={stage.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedId(stage.id)}
                      className="flex min-h-[68px] items-center justify-between gap-4 rounded-[20px] px-5 py-3.5 text-left transition-all"
                      style={
                        active
                          ? {
                              backgroundColor: "#1E0240",
                              color: "#FFFFFF",
                              boxShadow: "0 14px 30px rgba(30, 2, 64, 0.18)",
                            }
                          : {
                              backgroundColor: "rgba(255, 255, 255, 0.72)",
                              color: "#1E0240",
                              border: "1px solid rgba(30, 2, 64, 0.08)",
                            }
                      }
                    >
                      <div className="flex items-center gap-3.5">
                        <span
                          className="kh-tabular grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] font-bold"
                          style={
                            active
                              ? { backgroundColor: "#F2B84B", color: "#1E0240" }
                              : { backgroundColor: "rgba(106, 22, 216, 0.10)", color: "#6A16D8" }
                          }
                        >
                          {stage.step}
                        </span>
                        <div>
                          <div className="text-[15px] font-bold">{stage.title}</div>
                          <div
                            className="text-[13px]"
                            style={{ color: active ? "rgba(255,255,255,0.74)" : "#544270" }}
                          >
                            {stage.protocol}
                          </div>
                        </div>
                      </div>
                      <span
                        className="kh-tabular shrink-0 text-[12px] font-semibold"
                        style={{ color: active ? "#F2B84B" : "#6A16D8" }}
                      >
                        {stage.timing}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Right Stage Detail Optical Plate */}
              <div className="apple-optical-stage flex flex-col justify-between rounded-[24px] p-6 sm:p-8">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-[#F2B84B]">
                    <span className="kh-tabular font-semibold">{selectedStage.protocol}</span>
                    <span className="kh-tabular rounded-full bg-white/10 px-3 py-1 font-semibold">
                      {selectedStage.timing}
                    </span>
                  </div>

                  <h2 className="apple-display mt-5 text-[28px] font-bold leading-[1.15] tracking-[-0.02em] text-white sm:text-[32px]">
                    {selectedStage.title}
                  </h2>

                  <p className="mt-3 text-[16px] font-medium leading-[1.55] text-white/90">
                    {selectedStage.summary}
                  </p>
                  <p className="mt-4 text-[15px] leading-[1.68] text-white/70">
                    {selectedStage.detail}
                  </p>
                </div>

                <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5">
                  <span className="kh-tabular text-[12px] text-white/60">
                    t0 ingest → t1 ASR → t2 translate → t3 screen
                  </span>
                  <Link
                    href="/studio"
                    className="inline-flex min-h-[40px] items-center rounded-full bg-[#F2B84B] px-5 text-[13px] font-bold text-[#1E0240]"
                  >
                    Test in Live Studio →
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Google Meet Chrome Extension + Bilingual .srt Preview */}
      <section className="px-4 py-12 sm:px-6 lg:px-10 lg:py-16">
        <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Google Meet Extension Setup */}
          <div id="extension" className="apple-glass-pane flex flex-col justify-between rounded-[30px] p-6 sm:p-8">
            <div>
              <h2 className="apple-display text-[26px] font-bold tracking-[-0.02em] text-[#1E0240] sm:text-[30px]">
                Real Google Meet overlay without adding a bot.
              </h2>
              <p className="mt-3 text-[15px] leading-[1.65] text-[#52406E]">
                Our Manifest V3 Chrome Extension captures audio from your active Google Meet tab and injects an isolated Shadow DOM subtitle bar directly over the call canvas.
              </p>

              <ol className="mt-6 space-y-4">
                <li className="flex gap-3.5">
                  <span className="kh-tabular grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#1E0240] text-[12px] font-bold text-[#F2B84B]">
                    1
                  </span>
                  <p className="text-[14px] leading-[1.6] text-[#3E2E5C]">
                    Open <code className="kh-tabular font-semibold text-[#6A16D8]">chrome://extensions</code>, turn on Developer Mode, and load the <code className="kh-tabular font-semibold">extension/</code> folder.
                  </p>
                </li>
                <li className="flex gap-3.5">
                  <span className="kh-tabular grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#1E0240] text-[12px] font-bold text-[#F2B84B]">
                    2
                  </span>
                  <p className="text-[14px] leading-[1.6] text-[#3E2E5C]">
                    Join any <code className="kh-tabular font-semibold text-[#6A16D8]">meet.google.com</code> meeting and click the Khemify toolbar icon.
                  </p>
                </li>
                <li className="flex gap-3.5">
                  <span className="kh-tabular grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#1E0240] text-[12px] font-bold text-[#F2B84B]">
                    3
                  </span>
                  <p className="text-[14px] leading-[1.6] text-[#3E2E5C]">
                    Choose your room and target subtitle language. Live captions float cleanly at the bottom of your call while recording your `.srt` transcript on the server.
                  </p>
                </li>
              </ol>
            </div>

            <div className="mt-7 border-t border-[#1E0240]/10 pt-5">
              <Link
                href="/studio"
                className="inline-flex min-h-[44px] items-center text-[14px] font-bold text-[#6A16D8] hover:text-[#1E0240]"
              >
                Open Studio to pair a room →
              </Link>
            </div>
          </div>

          {/* Authentic Bilingual .srt Output Preview */}
          <div id="srt" className="apple-glass-pane flex flex-col justify-between rounded-[30px] p-6 sm:p-8">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="apple-display text-[26px] font-bold tracking-[-0.02em] text-[#1E0240] sm:text-[30px]">
                  Instant bilingual .srt export.
                </h2>
                <button
                  type="button"
                  onClick={handleCopySrt}
                  className="apple-glass-btn min-h-[38px] rounded-full px-4 text-[13px] font-semibold text-[#1E0240]"
                >
                  {copiedSrt ? "Copied sample" : "Copy .srt sample"}
                </button>
              </div>
              <p className="mt-3 text-[15px] leading-[1.65] text-[#52406E]">
                Written with a UTF-8 BOM header so Khmer characters open cleanly in Microsoft Excel, Premiere Pro, DaVinci Resolve, and VLC without garbled encoding.
              </p>

              <pre
                className="apple-optical-stage mt-5 overflow-x-auto rounded-[18px] p-5 text-[13px] leading-[1.7] text-[#F5F7FA]"
                style={{ fontFamily: "var(--font-telemetry), var(--font-stage-khmer)" }}
              >
                {SAMPLE_SRT}
              </pre>
            </div>

            <div className="mt-6 flex items-center justify-between text-[13px] text-[#544270]">
              <span className="kh-tabular">GET /api/sessions/&#123;roomId&#125;/export.srt</span>
              <span>Bilingual or target-only</span>
            </div>
          </div>
        </div>
      </section>
    </MarketingShell>
  );
}
