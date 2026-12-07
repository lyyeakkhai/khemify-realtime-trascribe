"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { sanitizeRoomSlug } from "@/lib/khemify";

type ScenarioKey = "board" | "standup" | "meet";
type TargetPreviewLang = "en" | "km" | "zh";

interface DemoScenario {
  key: ScenarioKey;
  label: string;
  platform: string;
  timestamp: string;
  latencyMs: number;
  spokenKm: string;
  glossaryTerms: string[];
  outputs: Record<TargetPreviewLang, string>;
  outputsNoGlossary: Record<TargetPreviewLang, string>;
}

const DEMO_SCENARIOS: DemoScenario[] = [
  {
    key: "board",
    label: "Board Review",
    platform: "Conference Room Screen",
    timestamp: "00:04:12",
    latencyMs: 640,
    spokenKm:
      "សួស្តីក្រុមការងារ Q3 ថ្ងៃនេះយើងពិភាក្សាអំពីផែនការ launch នៅ Phnom Penh និង timeline របស់យើង។",
    glossaryTerms: ["Q3", "Phnom Penh", "Launch"],
    outputs: {
      en: "Good morning Q3 team — today we are reviewing our Phnom Penh launch plan and delivery timeline.",
      km: "សួស្តីក្រុមការងារ Q3 ថ្ងៃនេះយើងពិភាក្សាអំពីផែនការ launch នៅ Phnom Penh និង timeline របស់យើង។",
      zh: "Q3 团队早上好——今天我们将讨论金边的发布计划与交付时间表。",
    },
    outputsNoGlossary: {
      en: "Good morning cute three team — today we are reviewing our pen launch plan and delivery timeline.",
      km: "សួស្តីក្រុមការងារ Q3 ថ្ងៃនេះយើងពិភាក្សាអំពីផែនការ launch នៅភ្នំពេញ និង timeline របស់យើង។",
      zh: "团队早上好——今天我们将讨论发布计划与交付时间表。",
    },
  },
  {
    key: "meet",
    label: "Google Meet Call",
    platform: "Google Meet Extension Overlay",
    timestamp: "00:11:38",
    latencyMs: 590,
    spokenKm:
      "សូមផ្ញើ contract និង scope ចុងក្រោយទៅ legal team មុនម៉ោងប្រាំល្ងាចនេះផង។",
    glossaryTerms: ["Contract", "Legal Team", "Scope"],
    outputs: {
      en: "Please send the final contract and project scope to the legal team before 5:00 PM today.",
      km: "សូមផ្ញើ contract និង scope ចុងក្រោយទៅ legal team មុនម៉ោងប្រាំល្ងាចនេះផង។",
      zh: "请在今天下午五点前将最终合同与项目范围发送给法务团队。",
    },
    outputsNoGlossary: {
      en: "Please send the final contact and scoop to the team before 5:00 PM today.",
      km: "សូមផ្ញើ contract និង scope ចុងក្រោយទៅ legal team មុនម៉ោងប្រាំល្ងាចនេះផង។",
      zh: "请在今天下午五点前将最终文件发送给团队。",
    },
  },
  {
    key: "standup",
    label: "Product Standup",
    platform: "Floating Document PiP",
    timestamp: "00:02:05",
    latencyMs: 680,
    spokenKm:
      "ក្រុមវិស្វករបានបញ្ចប់ WebSocket streaming ហើយ ឥឡូវ latency ក្រោមប្រាំបីរយមីលីវិនាទី។",
    glossaryTerms: ["WebSocket", "Streaming", "800 ms"],
    outputs: {
      en: "Engineering finished the WebSocket streaming pipeline — end-to-end latency is now under 800 milliseconds.",
      km: "ក្រុមវិស្វករបានបញ្ចប់ WebSocket streaming ហើយ ឥឡូវ latency ក្រោមប្រាំបីរយមីលីវិនាទី។",
      zh: "工程团队已完成 WebSocket 流式传输管线，端到端延迟现已低于 800 毫秒。",
    },
    outputsNoGlossary: {
      en: "Engineering finished the web socket steaming pipeline — latency is now under 800 milliseconds.",
      km: "ក្រុមវិស្វករបានបញ្ចប់ WebSocket streaming ហើយ ឥឡូវ latency ក្រោមប្រាំបីរយមីលីវិនាទី។",
      zh: "工程团队已完成流式传输管线，延迟现已低于 800 毫秒。",
    },
  },
];

const WAVE_HEIGHTS = [16, 28, 42, 24, 36, 44, 20, 38, 30, 18, 40, 26, 34, 22, 38, 24, 30, 18];

export function RefractiveBridgeHero() {
  const router = useRouter();
  const [scenarioKey, setScenarioKey] = useState<ScenarioKey>("board");
  const [targetLang, setTargetLang] = useState<TargetPreviewLang>("en");
  const [glossaryEnabled, setGlossaryEnabled] = useState(true);
  const [quickRoom, setQuickRoom] = useState("");

  const activeScenario =
    DEMO_SCENARIOS.find((item) => item.key === scenarioKey) ?? DEMO_SCENARIOS[0];
  const activeOutput = glossaryEnabled
    ? activeScenario.outputs[targetLang]
    : activeScenario.outputsNoGlossary[targetLang];

  function handleQuickLaunch(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = sanitizeRoomSlug(quickRoom.trim());
    if (cleaned) {
      router.push(`/capture/${encodeURIComponent(cleaned)}`);
    } else {
      router.push("/studio");
    }
  }

  return (
    <section className="px-4 pb-12 pt-8 sm:px-6 sm:pt-12 lg:px-10 lg:pt-14">
      <div className="mx-auto max-w-[1200px]">
        {/* Editorial Hero Statement + Direct Working Action */}
        <div className="mx-auto max-w-[840px] text-center">
          <h1 className="apple-display text-[40px] font-extrabold leading-[1.04] tracking-[-0.035em] text-[#1E0240] sm:text-[54px] lg:text-[64px]">
            Live Khmer–English subtitles built for real meetings.
          </h1>
          <p className="mx-auto mt-5 max-w-[64ch] text-[17px] leading-[1.58] text-[#52406E] sm:text-[19px]">
            Capture code-switched speech from your laptop mic or Google Meet, refract clean bilingual captions onto a room screen or floating bar in under 800 ms, and export timestamped .srt transcripts.
          </p>

          {/* Direct Room Launch Form + Secondary Link */}
          <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <form
              onSubmit={handleQuickLaunch}
              className="apple-glass-nav flex w-full max-w-[450px] items-center gap-2 rounded-full p-1.5 pl-4"
            >
              <label htmlFor="hero-room-input" className="sr-only">
                Room name
              </label>
              <input
                id="hero-room-input"
                type="text"
                value={quickRoom}
                onChange={(e) => setQuickRoom(e.target.value)}
                placeholder="Name a live room (e.g. q3-board)…"
                className="min-w-0 flex-1 bg-transparent text-[14px] text-[#1E0240] placeholder:text-[#6B5A89] focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex min-h-[42px] shrink-0 items-center rounded-full px-5 text-[14px] font-semibold text-white transition-transform active:scale-[0.98]"
                style={{
                  backgroundColor: "#1E0240",
                  boxShadow: "0 10px 24px rgba(30, 2, 64, 0.22)",
                }}
              >
                Start Live Room
              </button>
            </form>

            <Link
              href="/how-it-works"
              className="apple-glass-btn inline-flex min-h-[48px] items-center rounded-full px-6 text-[14px] font-semibold text-[#1E0240]"
            >
              See How It Works
            </Link>
          </div>
        </div>

        {/* Dominant Focal Object: The Refractive Bilingual Bridge */}
        <div className="apple-glass-pane mt-10 rounded-[32px] p-3.5 sm:p-5">
          {/* Interactive Scenario Controls Strip */}
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2.5 px-1">
            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Interactive meeting scenarios">
              {DEMO_SCENARIOS.map((item) => {
                const selected = item.key === scenarioKey;
                return (
                  <button
                    key={item.key}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setScenarioKey(item.key)}
                    className="min-h-[38px] rounded-full px-4 text-[13px] font-semibold transition-colors"
                    style={
                      selected
                        ? {
                            backgroundColor: "#1E0240",
                            color: "#FFFFFF",
                          }
                        : {
                            backgroundColor: "rgba(255, 255, 255, 0.72)",
                            color: "#4D3C6B",
                            border: "1px solid rgba(30, 2, 64, 0.09)",
                          }
                    }
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 text-[12px] font-medium text-[#544270]">
              <span className="rounded-full bg-white/80 px-3 py-1.5 border border-[#1E0240]/10">
                Interactive preview
              </span>
              <button
                type="button"
                onClick={() => setGlossaryEnabled((prev) => !prev)}
                aria-pressed={glossaryEnabled}
                className="min-h-[34px] rounded-full px-3.5 text-[12px] font-semibold transition-colors"
                style={
                  glossaryEnabled
                    ? {
                        backgroundColor: "rgba(106, 22, 216, 0.12)",
                        color: "#6A16D8",
                        border: "1px solid rgba(106, 22, 216, 0.25)",
                      }
                    : {
                        backgroundColor: "rgba(255, 255, 255, 0.75)",
                        color: "#544270",
                        border: "1px solid rgba(30, 2, 64, 0.12)",
                      }
                }
              >
                Glossary Lock: {glossaryEnabled ? "On" : "Off"}
              </button>
            </div>
          </div>

          {/* Three-Zone Optical Bridge */}
          <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[1fr_186px_1.18fr]">
            {/* Left Frosted Audio Input Lens */}
            <div className="apple-glass-lens flex flex-col justify-between rounded-[22px] p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2 text-[12px] font-semibold text-[#6A16D8]">
                <span>Spoken Input · Khmer + English</span>
                <span className="kh-tabular">16 kHz PCM</span>
              </div>

              <p
                className="my-6 text-[22px] font-semibold leading-[1.7] text-[#1E0240] sm:text-[25px]"
                lang="km"
                style={{ fontFamily: "var(--font-stage-khmer)" }}
              >
                «{activeScenario.spokenKm}»
              </p>

              <div className="flex items-end justify-between gap-4">
                <div className="flex h-10 items-end gap-[5px]" aria-hidden="true">
                  {WAVE_HEIGHTS.map((height, idx) => (
                    <span
                      key={idx}
                      className="glass-wave-bar w-[5px] rounded-full"
                      style={{
                        height: `${height}px`,
                        backgroundColor: idx % 5 === 0 ? "#F2B84B" : "#6A16D8",
                        opacity: 0.78,
                        animationDelay: `${idx * 75}ms`,
                      }}
                    />
                  ))}
                </div>
                <span className="kh-tabular text-[12px] font-medium text-[#5B4A78]">
                  30 ms AudioWorklet
                </span>
              </div>
            </div>

            {/* Center Refractive Optical Core */}
            <div className="apple-glass-prism flex flex-row items-center justify-between gap-3 rounded-[22px] px-4 py-4 lg:flex-col lg:py-6 lg:text-center">
              <div className="text-left lg:text-center">
                <div className="text-[12px] font-semibold text-[#6A16D8]">Pipeline Target</div>
                <div className="kh-tabular mt-1 text-[28px] font-semibold tracking-[-0.03em] text-[#1E0240] lg:text-[32px]">
                  {activeScenario.latencyMs}ms
                </div>
                <div className="text-[12px] text-[#544270]">Go WS + SSE</div>
              </div>

              <div className="flex flex-wrap justify-end gap-1.5 lg:w-full lg:flex-col">
                {activeScenario.glossaryTerms.map((term) => (
                  <span
                    key={term}
                    className="rounded-[12px] px-2.5 py-1.5 text-[12px] font-semibold transition-opacity"
                    style={{
                      backgroundColor: glossaryEnabled
                        ? "rgba(255, 255, 255, 0.88)"
                        : "rgba(255, 255, 255, 0.42)",
                      color: glossaryEnabled ? "#1E0240" : "#7B6B99",
                      border: "1px solid rgba(30, 2, 64, 0.08)",
                      textDecoration: glossaryEnabled ? "none" : "line-through",
                    }}
                  >
                    {term}
                  </span>
                ))}
              </div>
            </div>

            {/* Right Dark Obsidian Room-Screen Optical Plate */}
            <div className="apple-optical-stage flex flex-col justify-between rounded-[22px] p-5 sm:p-7">
              <div className="flex items-center justify-between gap-2 text-[12px] font-semibold text-[#F2B84B]">
                <span>{activeScenario.platform}</span>
                <span className="kh-tabular">{activeScenario.timestamp}</span>
              </div>

              <div className="my-6">
                <p
                  className="text-[24px] font-semibold leading-[1.32] tracking-[-0.02em] text-[#F5F7FA] sm:text-[29px]"
                  lang={targetLang}
                  style={
                    targetLang === "km"
                      ? { fontFamily: "var(--font-stage-khmer)", lineHeight: "1.65" }
                      : undefined
                  }
                >
                  “{activeOutput}”
                </p>
                {targetLang !== "km" && (
                  <p
                    className="mt-3.5 text-[16px] leading-[1.65] text-white/70"
                    lang="km"
                    style={{ fontFamily: "var(--font-stage-khmer)" }}
                  >
                    {activeScenario.spokenKm}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Subtitle output language">
                  {(
                    [
                      { id: "en", label: "English" },
                      { id: "km", label: "Khmer" },
                      { id: "zh", label: "Chinese" },
                    ] as const
                  ).map((langOption) => {
                    const active = targetLang === langOption.id;
                    return (
                      <button
                        key={langOption.id}
                        type="button"
                        onClick={() => setTargetLang(langOption.id)}
                        className="min-h-[34px] rounded-full px-3.5 text-[12px] font-semibold transition-colors"
                        style={
                          active
                            ? { backgroundColor: "#F2B84B", color: "#1E0240" }
                            : {
                                backgroundColor: "rgba(255, 255, 255, 0.10)",
                                color: "#F5F7FA",
                                border: "1px solid rgba(255, 255, 255, 0.16)",
                              }
                        }
                      >
                        {langOption.label}
                      </button>
                    );
                  })}
                </div>

                <Link
                  href="/screen/demo-01?mode=fullscreen"
                  className="text-[12px] font-semibold text-white/80 underline underline-offset-4 hover:text-white"
                >
                  Open Room Screen →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
