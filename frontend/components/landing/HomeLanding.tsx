"use client";

import React, { useState } from "react";
import Link from "next/link";
import { MarketingShell } from "@/components/landing/MarketingShell";
import { RefractiveBridgeHero } from "@/components/landing/RefractiveBridgeHero";

const SUBSCRIPT_WORDS = [
  { km: "ស្ត្រី", gloss: "Stacked double coeng (្ + ត + ្ + រ)" },
  { km: "ក្រុមប្រឹក្សា", gloss: "Board / council with tall vowel + subscript" },
  { km: "គ្រប់គ្រង", gloss: "Management with deep baseline descent" },
  { km: "ស្ថានភាព", gloss: "Status with wide consonant cluster" },
];

export function HomeLanding() {
  const [safeLeading, setSafeLeading] = useState(true);

  return (
    <MarketingShell>
      {/* Viewport 1: Hero + Interactive Refractive Bilingual Bridge */}
      <RefractiveBridgeHero />

      {/* Band 2: Where You Meet — Asymmetric Optical Architecture (No Generic 3-Card Row) */}
      <section className="px-4 py-14 sm:px-6 lg:px-10 lg:py-20">
        <div className="mx-auto max-w-[1200px]">
          <div className="max-w-[660px]">
            <h2 className="apple-display text-[32px] font-bold leading-[1.12] tracking-[-0.03em] text-[#1E0240] sm:text-[42px]">
              Captions where your meeting already happens.
            </h2>
            <p className="mt-4 text-[17px] leading-[1.6] text-[#52406E]">
              Run Khemify Live inside Google Meet, float an always-on-top Document Picture-in-Picture bar over Zoom or Teams, or project fullscreen in a conference room without installing video infrastructure.
            </p>
          </div>

          <div className="mt-9 grid grid-cols-1 gap-6 lg:grid-cols-[1.35fr_1fr]">
            {/* Left Dominant Optical Pane: Real Google Meet Chrome Extension Simulation */}
            <div className="apple-glass-pane flex flex-col justify-between rounded-[30px] p-6 sm:p-8">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="apple-display text-[24px] font-bold tracking-[-0.02em] text-[#1E0240]">
                    Google Meet Chrome Extension
                  </h3>
                  <span className="kh-tabular rounded-full bg-[#1E0240]/8 px-3 py-1 text-[12px] font-semibold text-[#1E0240]">
                    Manifest V3 · tabCapture
                  </span>
                </div>
                <p className="mt-2.5 max-w-[54ch] text-[15px] leading-[1.6] text-[#52406E]">
                  Captures the active Google Meet tab through an isolated Offscreen AudioWorklet and renders a crisp Shadow DOM lower-third overlay directly inside <code className="kh-tabular text-[13px] font-semibold text-[#6A16D8]">meet.google.com</code>.
                </p>
              </div>

              {/* Architectural Lower-Third Preview Plate (Not a nested card grid) */}
              <div className="apple-optical-stage mt-7 rounded-[20px] p-5 sm:p-6">
                <div className="flex items-center justify-between text-[12px] text-white/60">
                  <span className="kh-tabular">meet.google.com / active-tab</span>
                  <span className="font-semibold text-[#F2B84B]">Shadow DOM Overlay</span>
                </div>
                <div className="mt-5 border-t border-white/10 pt-4">
                  <p className="text-[20px] font-semibold leading-[1.35] text-[#F5F7FA] sm:text-[22px]">
                    “Let’s confirm the Q3 Phnom Penh timeline with the operations team.”
                  </p>
                  <p
                    className="mt-2 text-[15px] leading-[1.65] text-white/70"
                    lang="km"
                    style={{ fontFamily: "var(--font-stage-khmer)" }}
                  >
                    សូមបញ្ជាក់កាលវិភាគ Q3 នៅភ្នំពេញជាមួយក្រុមប្រតិបត្តិការ។
                  </p>
                </div>
              </div>
            </div>

            {/* Right Quiet Architectural Column: Three Deployment Modes Separated by Hairlines */}
            <div className="apple-glass-pane flex flex-col justify-between rounded-[30px] p-6 sm:p-8">
              <div className="divide-y divide-[#1E0240]/10">
                <div className="pb-5">
                  <h3 className="apple-display text-[19px] font-bold text-[#1E0240]">
                    Floating Document PiP
                  </h3>
                  <p className="mt-1.5 text-[14px] leading-[1.6] text-[#52406E]">
                    Pop out a compact always-on-top subtitle bar over Zoom, Microsoft Teams, or Keynote slides with one-click output language switching.
                  </p>
                </div>

                <div className="py-5">
                  <h3 className="apple-display text-[19px] font-bold text-[#1E0240]">
                    Conference Room Screen &amp; OBS Overlay
                  </h3>
                  <p className="mt-1.5 text-[14px] leading-[1.6] text-[#52406E]">
                    Open any room URL in calibrated matte-obsidian fullscreen mode for projectors, or switch to transparent <code className="kh-tabular text-[13px] text-[#6A16D8]">?mode=overlay</code> for broadcast switchers.
                  </p>
                </div>

                <div className="pt-5">
                  <h3 className="apple-display text-[19px] font-bold text-[#1E0240]">
                    Wall-Clock Bilingual .srt Export
                  </h3>
                  <p className="mt-1.5 text-[14px] leading-[1.6] text-[#52406E]">
                    Pause and resume without losing timeline sync. Every finalized utterance streams asynchronously to a UTF-8 BOM `.srt` file ready for Excel, Premiere, or meeting minutes.
                  </p>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-[#1E0240]/10">
                <Link
                  href="/how-it-works"
                  className="inline-flex min-h-[44px] items-center text-[14px] font-bold text-[#6A16D8] hover:text-[#1E0240]"
                >
                  Inspect the full audio-to-subtitle architecture →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Band 3: Khmer Script Precision — Live Coeng Clearance Comparison */}
      <section className="px-4 py-12 sm:px-6 lg:px-10 lg:py-20">
        <div className="mx-auto max-w-[1200px]">
          <div className="apple-glass-pane rounded-[32px] p-6 sm:p-10">
            <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
              <div className="max-w-[620px]">
                <h2 className="apple-display text-[30px] font-bold leading-[1.12] tracking-[-0.03em] text-[#1E0240] sm:text-[40px]">
                  Engineered for Khmer subscripts, not retrofitted from English UI.
                </h2>
                <p className="mt-4 text-[16px] leading-[1.65] text-[#52406E]">
                  Khmer consonant stacks (<span lang="km" style={{ fontFamily: "var(--font-stage-khmer)" }}>ជើងអក្សរ</span> / <em>coeng</em>) and upper diacritics clip cleanly in half inside standard subtitle overlays that clamp line height. Khemify Live sets <strong className="font-semibold text-[#1E0240]">Kantumruy Pro</strong> with generous optical leading and semantic windowing so every glyph stays whole.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSafeLeading(true)}
                  aria-pressed={safeLeading}
                  className="min-h-[42px] rounded-full px-4 text-[13px] font-semibold transition-colors"
                  style={
                    safeLeading
                      ? { backgroundColor: "#1E0240", color: "#FFFFFF" }
                      : {
                          backgroundColor: "rgba(255,255,255,0.75)",
                          color: "#52406E",
                          border: "1px solid rgba(30,2,64,0.12)",
                        }
                  }
                >
                  Khemify Coeng-Safe (1.65)
                </button>
                <button
                  type="button"
                  onClick={() => setSafeLeading(false)}
                  aria-pressed={!safeLeading}
                  className="min-h-[42px] rounded-full px-4 text-[13px] font-semibold transition-colors"
                  style={
                    !safeLeading
                      ? { backgroundColor: "#DC2626", color: "#FFFFFF" }
                      : {
                          backgroundColor: "rgba(255,255,255,0.75)",
                          color: "#52406E",
                          border: "1px solid rgba(30,2,64,0.12)",
                        }
                  }
                >
                  Typical Clamped UI (1.1)
                </button>
              </div>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[1.15fr_1fr] lg:items-center">
              <div className="apple-glass-lens rounded-[24px] p-6 sm:p-8">
                <div className="flex items-center justify-between text-[12px] font-semibold text-[#6A16D8]">
                  <span>Optical Clearance Preview</span>
                  <span className="kh-tabular">
                    {safeLeading ? "line-height: 1.65 · unclipped" : "line-height: 1.05 · overflow clipped"}
                  </span>
                </div>
                <div
                  className="mt-5 rounded-[16px] bg-white px-5 py-4 border border-[#1E0240]/10"
                  style={{
                    overflow: safeLeading ? "visible" : "hidden",
                    maxHeight: safeLeading ? "none" : "86px",
                  }}
                >
                  <p
                    lang="km"
                    className="text-[28px] font-semibold text-[#1E0240] sm:text-[32px]"
                    style={{
                      fontFamily: "var(--font-stage-khmer)",
                      lineHeight: safeLeading ? 1.68 : 1.05,
                    }}
                  >
                    ក្រុមប្រឹក្សាភិបាលគ្រប់គ្រងស្ថានភាពគម្រោង និងស្ត្រីដឹកនាំនៅភ្នំពេញ។
                  </p>
                </div>
              </div>

              <dl className="divide-y divide-[#1E0240]/10">
                {SUBSCRIPT_WORDS.map((word) => (
                  <div key={word.km} className="flex items-baseline justify-between gap-4 py-3.5 first:pt-0 last:pb-0">
                    <dt
                      lang="km"
                      className="text-[22px] font-semibold text-[#1E0240]"
                      style={{ fontFamily: "var(--font-stage-khmer)", lineHeight: "1.6" }}
                    >
                      {word.km}
                    </dt>
                    <dd className="text-right text-[13px] text-[#544270]">{word.gloss}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="mt-7 flex flex-wrap items-center justify-between gap-4 border-t border-[#1E0240]/10 pt-6">
              <p className="text-[14px] text-[#52406E]">
                Pair Khmer–English speech with a live workspace dictionary so names, acronyms, and Cambodian organizations stay accurate.
              </p>
              <Link
                href="/languages"
                className="inline-flex min-h-[44px] items-center text-[14px] font-bold text-[#6A16D8] hover:text-[#1E0240]"
              >
                Explore Khmer &amp; Bilingual AI →
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Band 4: Native Khemify Night (#1E0240) Anchor with Seamless mark-night.png */}
      <section className="px-4 py-10 sm:px-6 lg:px-10">
        <div
          className="mx-auto max-w-[1200px] overflow-hidden rounded-[32px] px-7 py-10 text-white sm:px-12 sm:py-14"
          style={{
            backgroundColor: "#1E0240",
            border: "1px solid rgba(255, 255, 255, 0.14)",
            boxShadow: "0 28px 64px rgba(30, 2, 64, 0.24)",
          }}
        >
          <div className="flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-center">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              {/* Native Night Mark on Exact #1E0240 Ground */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/mark-night.png"
                alt="Khemify Emblem"
                width={84}
                height={84}
                className="h-[76px] w-[76px] shrink-0 object-contain sm:h-[84px] sm:w-[84px]"
              />
              <div>
                <h2 className="apple-display text-[30px] font-bold leading-[1.1] tracking-[-0.025em] text-white sm:text-[38px]">
                  Go live in under 15 seconds.
                </h2>
                <p
                  className="mt-2.5 text-[16px] leading-[1.65] text-[#F2B84B]"
                  lang="km"
                  style={{ fontFamily: "var(--font-stage-khmer)" }}
                >
                  បើកបន្ទប់បកប្រែផ្ទាល់ភ្លាមៗ ដោយគ្មានការដំឡើងស្មុគស្មាញ។
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/studio"
                className="inline-flex min-h-[48px] items-center rounded-full px-7 text-[15px] font-bold text-[#1E0240] transition-transform active:scale-[0.98]"
                style={{
                  backgroundColor: "#F2B84B",
                  boxShadow: "0 10px 26px rgba(242, 184, 75, 0.28)",
                }}
              >
                Open Live Studio
              </Link>
              <Link
                href="/contact"
                className="inline-flex min-h-[48px] items-center rounded-full px-6 text-[15px] font-semibold text-white transition-colors hover:bg-white/15"
                style={{
                  backgroundColor: "rgba(255, 255, 255, 0.10)",
                  border: "1px solid rgba(255, 255, 255, 0.22)",
                }}
              >
                Talk About Enterprise
              </Link>
            </div>
          </div>
        </div>
      </section>
    </MarketingShell>
  );
}
