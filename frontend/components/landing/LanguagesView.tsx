"use client";

import React, { useState } from "react";
import Link from "next/link";
import { MarketingShell } from "@/components/landing/MarketingShell";

interface CodeSwitchSample {
  id: string;
  label: string;
  spokenLabel: string;
  input: string;
  en: string;
  km: string;
  zh: string;
  preservedTerms: string[];
}

const CODE_SWITCH_SAMPLES: CodeSwitchSample[] = [
  {
    id: "mixed",
    label: "Khmer + English Mix",
    spokenLabel: "Auto-detect · KM+EN",
    input: "យើងត្រូវ update API endpoint និង verify latency នៅលើ production server មុនថ្ងៃចន្ទ។",
    en: "We need to update the API endpoint and verify latency on the production server before Monday.",
    km: "យើងត្រូវ update API endpoint និង verify latency នៅលើ production server មុនថ្ងៃចន្ទ។",
    zh: "我们需要在周一之前更新 API 端点并在生产服务器上验证延迟。",
    preservedTerms: ["API endpoint", "latency", "production server"],
  },
  {
    id: "khmer",
    label: "Formal Khmer",
    spokenLabel: "Khmer · KM",
    input: "សូមស្វាគមន៍ភ្ញៀវកិត្តិយសទាំងអស់ដែលបានអញ្ជើញចូលរួមក្នុងកិច្ចប្រជុំប្រចាំត្រីមាស។",
    en: "Welcome to all distinguished guests joining today’s quarterly leadership meeting.",
    km: "សូមស្វាគមន៍ភ្ញៀវកិត្តិយសទាំងអស់ដែលបានអញ្ជើញចូលរួមក្នុងកិច្ចប្រជុំប្រចាំត្រីមាស។",
    zh: "欢迎各位尊贵的来宾出席今天的季度领导会议。",
    preservedTerms: ["Quarterly leadership meeting"],
  },
  {
    id: "english",
    label: "English to Khmer",
    spokenLabel: "English · EN",
    input: "Once the client signs off on the design system, we will deploy to Singapore.",
    en: "Once the client signs off on the design system, we will deploy to Singapore.",
    km: "នៅពេលអតិថិជនអនុម័តប្រព័ន្ធរចនា យើងនឹងដាក់ឱ្យដំណើរការនៅសិង្ហបុរី។",
    zh: "一旦客户批准设计系统，我们将部署到新加坡。",
    preservedTerms: ["Singapore", "design system"],
  },
];

const LANGUAGE_MATRIX = [
  {
    direction: "Spoken input",
    modes: "Auto-detect (Khmer + English), Khmer (km), English (en), Chinese (zh)",
    behavior: "Forwards real-time language hints to streaming ASR and keeps code-switched English words intact inside Khmer sentences.",
  },
  {
    direction: "Subtitle output",
    modes: "English (en), Khmer (km), Chinese (zh), Same language (transcribe only)",
    behavior: "Switch target output mid-meeting from the Capture Desk or floating Document PiP bar without dropping the audio stream.",
  },
  {
    direction: "Workspace Dictionary",
    modes: "Server-persisted glossary (GET/PUT /api/dictionary) + per-room glossary",
    behavior: "Injects company names, staff names, legal terms, and technical acronyms directly into live translation prompts and ASR context bias.",
  },
];

export function LanguagesView() {
  const [sampleId, setSampleId] = useState("mixed");
  const [target, setTarget] = useState<"en" | "km" | "zh">("en");

  const current =
    CODE_SWITCH_SAMPLES.find((item) => item.id === sampleId) ?? CODE_SWITCH_SAMPLES[0];

  return (
    <MarketingShell>
      {/* Header */}
      <section className="px-4 pb-10 pt-10 sm:px-6 lg:px-10 lg:pt-14">
        <div className="mx-auto max-w-[1200px]">
          <div className="max-w-[780px]">
            <h1 className="apple-display text-[38px] font-extrabold leading-[1.06] tracking-[-0.035em] text-[#1E0240] sm:text-[52px]">
              Khmer–English code-switching treated as a first-class language.
            </h1>
            <p className="mt-4 max-w-[65ch] text-[17px] leading-[1.6] text-[#52406E] sm:text-[19px]">
              Real Cambodian business meetings switch between Khmer and English mid-sentence. Khemify Live pairs code-switch aware transcription with a 3-line rolling context ring and custom glossary lock.
            </p>
          </div>
        </div>
      </section>

      {/* Interactive Code-Switch Lab */}
      <section className="px-4 py-6 sm:px-6 lg:px-10">
        <div className="mx-auto max-w-[1200px]">
          <div className="apple-glass-pane rounded-[32px] p-5 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2" role="tablist" aria-label="Spoken language sample">
                {CODE_SWITCH_SAMPLES.map((sample) => {
                  const active = sample.id === sampleId;
                  return (
                    <button
                      key={sample.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSampleId(sample.id)}
                      className="min-h-[40px] rounded-full px-4 text-[13px] font-semibold transition-colors"
                      style={
                        active
                          ? { backgroundColor: "#1E0240", color: "#FFFFFF" }
                          : {
                              backgroundColor: "rgba(255,255,255,0.75)",
                              color: "#4D3C6B",
                              border: "1px solid rgba(30,2,64,0.10)",
                            }
                      }
                    >
                      {sample.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5" role="group" aria-label="Target subtitle language">
                {(
                  [
                    { id: "en", label: "Sub: English" },
                    { id: "km", label: "Sub: Khmer" },
                    { id: "zh", label: "Sub: Chinese" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTarget(opt.id)}
                    className="min-h-[38px] rounded-full px-3.5 text-[12px] font-semibold transition-colors"
                    style={
                      target === opt.id
                        ? {
                            backgroundColor: "#F2B84B",
                            color: "#1E0240",
                            border: "1px solid #1E0240",
                          }
                        : {
                            backgroundColor: "rgba(255,255,255,0.75)",
                            color: "#4D3C6B",
                            border: "1px solid rgba(30,2,64,0.10)",
                          }
                    }
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="apple-glass-lens rounded-[24px] p-6">
                <div className="flex items-center justify-between text-[12px] font-semibold text-[#6A16D8]">
                  <span>{current.spokenLabel}</span>
                  <span>Interactive preview</span>
                </div>
                <p
                  lang={sampleId === "english" ? "en" : "km"}
                  className="mt-5 text-[23px] font-semibold leading-[1.68] text-[#1E0240] sm:text-[26px]"
                  style={
                    sampleId === "english"
                      ? undefined
                      : { fontFamily: "var(--font-stage-khmer)" }
                  }
                >
                  “{current.input}”
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-[#1E0240]/10 pt-4">
                  <span className="text-[12px] font-semibold text-[#544270]">Preserved terms:</span>
                  {current.preservedTerms.map((term) => (
                    <span
                      key={term}
                      className="rounded-full bg-[#ECE3FA] px-3 py-1 text-[12px] font-semibold text-[#6A16D8]"
                    >
                      {term}
                    </span>
                  ))}
                </div>
              </div>

              <div className="apple-optical-stage flex flex-col justify-between rounded-[24px] p-6 sm:p-7">
                <div className="flex items-center justify-between text-[12px] font-semibold text-[#F2B84B]">
                  <span>Rendered Subtitle Line</span>
                  <span className="kh-tabular">Kantumruy Pro · 1.65</span>
                </div>
                <p
                  lang={target}
                  className="my-6 text-[24px] font-semibold text-[#F5F7FA] sm:text-[28px]"
                  style={
                    target === "km"
                      ? { fontFamily: "var(--font-stage-khmer)", lineHeight: "1.68" }
                      : { lineHeight: "1.34" }
                  }
                >
                  “{current[target]}”
                </p>
                <div className="flex items-center justify-between border-t border-white/10 pt-4 text-[13px] text-white/70">
                  <span>Zero CSS line-clamp clipping</span>
                  <Link href="/dictionary" className="font-semibold text-[#F2B84B] hover:underline">
                    Manage Dictionary →
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Supported Language Matrix — Clean Architectural Table */}
      <section className="px-4 py-12 sm:px-6 lg:px-10 lg:py-16">
        <div className="mx-auto max-w-[1200px]">
          <div className="apple-glass-pane rounded-[30px] p-6 sm:p-9">
            <h2 className="apple-display text-[28px] font-bold tracking-[-0.025em] text-[#1E0240] sm:text-[34px]">
              Language routing &amp; live glossary controls
            </h2>

            <div className="mt-7 divide-y divide-[#1E0240]/10">
              {LANGUAGE_MATRIX.map((row) => (
                <div
                  key={row.direction}
                  className="grid grid-cols-1 gap-3 py-5 first:pt-0 last:pb-0 md:grid-cols-[200px_1fr_1.2fr] md:gap-8"
                >
                  <div className="text-[16px] font-bold text-[#1E0240]">{row.direction}</div>
                  <div className="text-[14px] font-semibold text-[#6A16D8]">{row.modes}</div>
                  <p className="text-[14px] leading-[1.6] text-[#52406E]">{row.behavior}</p>
                </div>
              ))}
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-[#1E0240]/10 pt-6">
              <p className="text-[14px] text-[#52406E]">
                Add your organization’s names, products, and acronyms once — they sync directly to your Go gateway in <code className="kh-tabular font-semibold text-[#6A16D8]">dictionary.json</code>.
              </p>
              <Link
                href="/dictionary"
                className="inline-flex min-h-[44px] items-center rounded-full bg-[#1E0240] px-6 text-[14px] font-semibold text-white"
              >
                Open Live Dictionary
              </Link>
            </div>
          </div>
        </div>
      </section>
    </MarketingShell>
  );
}
