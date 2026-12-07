import React from "react";
import Link from "next/link";

interface AuthFrameProps {
  mode: "sign-in" | "sign-up";
  children: React.ReactNode;
}

export function AuthFrame({ mode, children }: AuthFrameProps) {
  const isSignIn = mode === "sign-in";

  return (
    <div className="apple-glass-canvas min-h-dvh flex flex-col">
      {/* Minimal top bar back to marketing site */}
      <header className="px-4 pt-5 sm:px-6 lg:px-10">
        <div className="mx-auto flex max-w-[1120px] items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-2.5 min-h-[44px]" aria-label="Khemify Live Home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/app-icon.png"
              alt="Khemify"
              width={34}
              height={34}
              className="h-[34px] w-[34px] shrink-0 rounded-[9px]"
            />
            <span className="apple-display text-[18px] font-bold tracking-[-0.02em] text-[#1E0240]">
              Khemify
            </span>
            <span
              className="rounded-full px-2 py-0.5 text-[11px] font-semibold leading-none text-white"
              style={{ backgroundColor: "var(--desk-violet-deep)" }}
            >
              Live
            </span>
          </Link>

          <Link
            href="/"
            className="apple-glass-btn inline-flex min-h-[40px] items-center rounded-full px-4 text-[13px] font-semibold text-[#1E0240]"
          >
            Back to overview
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-8 sm:px-6 lg:px-10">
        <div className="mx-auto grid w-full max-w-[1040px] grid-cols-1 items-center gap-8 lg:grid-cols-[1.02fr_1fr] lg:gap-12">
          {/* Native Khemify Night Brand Anchor Panel */}
          <section
            className="hidden flex-col justify-between gap-8 rounded-[28px] p-9 text-white lg:flex"
            style={{
              backgroundColor: "var(--desk-header)",
              border: "1px solid var(--desk-header-border)",
              boxShadow: "0 28px 64px rgba(30, 2, 64, 0.24)",
            }}
          >
            <div className="flex flex-col gap-5">
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/brand/mark-night.png"
                  alt="Khemify Night Emblem"
                  width={44}
                  height={44}
                  className="h-11 w-11 shrink-0 rounded-[10px]"
                />
                <div>
                  <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-[#C6B4E2]">
                    Khemify Live Studio
                  </p>
                  <p
                    className="text-[14px] font-medium"
                    lang="km"
                    style={{
                      color: "var(--desk-gold)",
                      fontFamily: "var(--font-stage-khmer)",
                      lineHeight: "1.65",
                    }}
                  >
                    បកប្រែផ្ទាល់ភាសាខ្មែរ–អង់គ្លេស សម្រាប់កិច្ចប្រជុំទំនើប
                  </p>
                </div>
              </div>

              <h1 className="apple-display text-[32px] font-bold leading-[1.18] tracking-[-0.025em] text-[#F6F0FF]">
                {isSignIn
                  ? "Return to your live Khmer–English subtitle studio."
                  : "Create your workspace for real-time bilingual captions."}
              </h1>

              <p className="text-[15px] leading-[1.6] text-[#C6B4E2]">
                Capture code-switched Khmer and English speech from your microphone or Google Meet,
                broadcast optical-grade subtitles under 800 ms, and export timestamped{" "}
                <span className="kh-tabular text-[#F6F0FF]">.srt</span> transcripts.
              </p>
            </div>

            {/* Calibrated Matte-Obsidian Live Preview Strip */}
            <div className="apple-optical-stage rounded-[18px] p-5">
              <div className="mb-3 flex items-center justify-between text-[11px] uppercase tracking-[0.1em] text-[#9CA3AF]">
                <span className="inline-flex items-center gap-2">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: "var(--desk-green-header)" }}
                  />
                  Live Optical Stage
                </span>
                <span className="kh-tabular text-[#F2B84B]">KM ↔ EN · 640 ms</span>
              </div>
              <p
                className="text-[17px] font-semibold text-[#F5F7FA]"
                lang="km"
                style={{ fontFamily: "var(--font-stage-khmer)", lineHeight: "1.65" }}
              >
                សួស្តីក្រុមការងារ ថ្ងៃនេះយើងពិនិត្យផែនការ product launch សម្រាប់ត្រីមាសទី២។
              </p>
              <p className="mt-2 text-[14px] leading-[1.5] text-[#C6B4E2]">
                Hello team, today we are reviewing the Q2 product launch plan.
              </p>
            </div>
          </section>

          {/* Branded Clerk Auth Card Slot */}
          <section className="flex flex-col items-center justify-center">
            {children}
          </section>
        </div>
      </main>
    </div>
  );
}
