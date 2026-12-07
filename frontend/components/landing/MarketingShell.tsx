"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Show, SignInButton, SignUpButton, UserButton } from "@clerk/nextjs";

const NAV_LINKS = [
  { href: "/", label: "Overview" },
  { href: "/how-it-works", label: "How It Works" },
  { href: "/languages", label: "Khmer & Languages" },
  { href: "/contact", label: "Enterprise" },
] as const;

export function MarketingShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="apple-glass-canvas min-h-dvh flex flex-col">
      {/* Floating Daylight Apple Glass Navigation Pill */}
      <header className="sticky top-0 z-40 px-4 pt-4 sm:px-6 lg:px-10">
        <div className="apple-glass-nav mx-auto flex h-[62px] max-w-[1200px] items-center justify-between rounded-full pl-3.5 pr-2.5 sm:pl-5 sm:pr-3">
          <Link href="/" className="flex items-center gap-2.5 min-h-[44px]" aria-label="Khemify Live Home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/app-icon.png"
              alt="Khemify"
              width={32}
              height={32}
              className="h-8 w-8 shrink-0 rounded-[9px]"
            />
            <span className="apple-display text-[17px] font-bold tracking-[-0.02em] text-[#1E0240]">
              Khemify
            </span>
            <span
              className="rounded-full px-2 py-0.5 text-[11px] font-semibold leading-none text-white"
              style={{ backgroundColor: "var(--desk-violet-deep)" }}
            >
              Live
            </span>
          </Link>

          <nav aria-label="Marketing navigation" className="hidden items-center gap-1 md:flex">
            {NAV_LINKS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="inline-flex min-h-[40px] items-center rounded-full px-4 text-[14px] font-medium transition-colors"
                  style={{
                    backgroundColor: active ? "rgba(106, 22, 216, 0.10)" : "transparent",
                    color: active ? "#6A16D8" : "#4A3A68",
                    fontWeight: active ? 600 : 500,
                  }}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <Show when="signed-out">
              <SignInButton>
                <button
                  type="button"
                  className="hidden min-h-[40px] cursor-pointer items-center rounded-full px-3.5 text-[13px] font-semibold text-[#4A3A68] transition-colors hover:bg-[#ECE3FA]/70 hover:text-[#1E0240] sm:inline-flex"
                >
                  Sign in
                </button>
              </SignInButton>
              <SignUpButton>
                <button
                  type="button"
                  className="inline-flex min-h-[42px] cursor-pointer items-center rounded-full px-4 sm:px-5 text-[13px] font-bold text-[#1E0240] transition-transform active:scale-[0.98]"
                  style={{
                    backgroundColor: "var(--desk-gold)",
                    border: "1px solid #1E0240",
                    boxShadow: "0 6px 18px rgba(242, 184, 75, 0.34)",
                  }}
                >
                  Get started
                </button>
              </SignUpButton>
            </Show>

            <Show when="signed-in">
              <Link
                href="/studio"
                className="inline-flex min-h-[42px] items-center rounded-full px-4 sm:px-5 text-[13px] font-bold text-[#1E0240] transition-transform active:scale-[0.98]"
                style={{
                  backgroundColor: "var(--desk-gold)",
                  border: "1px solid #1E0240",
                  boxShadow: "0 6px 18px rgba(242, 184, 75, 0.34)",
                }}
              >
                Open Live Studio
              </Link>
              <div className="flex items-center pl-1">
                <UserButton />
              </div>
            </Show>

            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[#1E0240] md:hidden"
              style={{ backgroundColor: "rgba(30, 2, 64, 0.06)" }}
              aria-expanded={menuOpen}
              aria-label="Toggle navigation menu"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                {menuOpen ? (
                  <>
                    <path d="M6 6l12 12" />
                    <path d="M18 6l-12 12" />
                  </>
                ) : (
                  <>
                    <path d="M4 7h16" />
                    <path d="M4 12h16" />
                    <path d="M4 17h16" />
                  </>
                )}
              </svg>
            </button>
          </div>
        </div>

        {/* Mobile Glass Drawer */}
        {menuOpen && (
          <div className="apple-glass-pane mx-auto mt-2.5 max-w-[1200px] rounded-[24px] p-3 md:hidden">
            <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
              {NAV_LINKS.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    className="flex min-h-[44px] items-center rounded-[14px] px-4 text-[15px] font-medium"
                    style={{
                      backgroundColor: active ? "rgba(106, 22, 216, 0.10)" : "transparent",
                      color: active ? "#6A16D8" : "#1E0240",
                      fontWeight: active ? 600 : 500,
                    }}
                  >
                    {item.label}
                  </Link>
                );
              })}
              <Link
                href="/dictionary"
                onClick={() => setMenuOpen(false)}
                className="flex min-h-[44px] items-center rounded-[14px] px-4 text-[15px] font-medium text-[#4A3A68]"
              >
                Dictionary
              </Link>
              <Show when="signed-out">
                <div
                  className="mt-2 flex items-center gap-2 pt-3"
                  style={{ borderTop: "1px solid rgba(30, 2, 64, 0.08)" }}
                >
                  <SignInButton>
                    <button
                      type="button"
                      onClick={() => setMenuOpen(false)}
                      className="desk-btn desk-btn-outline flex-1 rounded-full"
                    >
                      Sign in
                    </button>
                  </SignInButton>
                  <SignUpButton>
                    <button
                      type="button"
                      onClick={() => setMenuOpen(false)}
                      className="desk-btn desk-btn-gold flex-1 rounded-full"
                    >
                      Get started
                    </button>
                  </SignUpButton>
                </div>
              </Show>
            </nav>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      {/* Quiet Anchored Footer */}
      <footer className="px-4 pb-10 pt-14 sm:px-6 lg:px-10">
        <div className="apple-glass-pane mx-auto max-w-[1200px] rounded-[28px] px-6 py-8 sm:px-9">
          <div className="flex flex-col justify-between gap-8 md:flex-row md:items-start">
            <div className="max-w-[360px]">
              <Link href="/" className="inline-flex items-center gap-2.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/brand/app-icon.png"
                  alt="Khemify"
                  width={30}
                  height={30}
                  className="h-[30px] w-[30px] rounded-[8px]"
                />
                <span className="apple-display text-[17px] font-bold tracking-[-0.02em] text-[#1E0240]">
                  Khemify Live
                </span>
              </Link>
              <p className="mt-3 text-[14px] leading-[1.6] text-[#544270]">
                Real-time Khmer–English live subtitle studio built for Cambodian boardrooms, Google Meet calls, and conference displays.
              </p>
              <p
                className="mt-2.5 text-[14px] font-medium text-[#6A16D8]"
                lang="km"
                style={{ fontFamily: "var(--font-stage-khmer)", lineHeight: "1.7" }}
              >
                បកប្រែផ្ទាល់ភាសាខ្មែរ–អង់គ្លេស សម្រាប់កិច្ចប្រជុំទំនើប
              </p>
            </div>

            <div className="grid grid-cols-2 gap-8 sm:grid-cols-3">
              <div className="flex flex-col gap-2.5">
                <h2 className="text-[13px] font-bold text-[#1E0240]">Product</h2>
                <Link href="/" className="text-[14px] text-[#544270] hover:text-[#1E0240]">
                  Overview
                </Link>
                <Link href="/how-it-works" className="text-[14px] text-[#544270] hover:text-[#1E0240]">
                  How It Works
                </Link>
                <Link href="/languages" className="text-[14px] text-[#544270] hover:text-[#1E0240]">
                  Khmer &amp; Languages
                </Link>
                <Link href="/contact" className="text-[14px] text-[#544270] hover:text-[#1E0240]">
                  Enterprise
                </Link>
              </div>

              <div className="flex flex-col gap-2.5">
                <h2 className="text-[13px] font-bold text-[#1E0240]">Live Studio</h2>
                <Link href="/studio" className="text-[14px] text-[#544270] hover:text-[#1E0240]">
                  Open Studio
                </Link>
                <Link href="/capture/demo-01" className="text-[14px] text-[#544270] hover:text-[#1E0240]">
                  Capture Desk
                </Link>
                <Link href="/dictionary" className="text-[14px] text-[#544270] hover:text-[#1E0240]">
                  Custom Dictionary
                </Link>
                <Link href="/screen/demo-01?mode=fullscreen" className="text-[14px] text-[#544270] hover:text-[#1E0240]">
                  Room Screen
                </Link>
              </div>

              <div className="flex flex-col gap-2.5">
                <h2 className="text-[13px] font-bold text-[#1E0240]">Architecture</h2>
                <Link href="/how-it-works#pipeline" className="text-[14px] text-[#544270] hover:text-[#1E0240]">
                  Go WebSocket Gateway
                </Link>
                <Link href="/how-it-works#extension" className="text-[14px] text-[#544270] hover:text-[#1E0240]">
                  Google Meet Extension
                </Link>
                <Link href="/how-it-works#srt" className="text-[14px] text-[#544270] hover:text-[#1E0240]">
                  Bilingual .srt Export
                </Link>
              </div>
            </div>
          </div>

          <div
            className="mt-8 flex flex-col items-start justify-between gap-3 pt-5 text-[13px] text-[#6B5A89] sm:flex-row sm:items-center"
            style={{ borderTop: "1px solid rgba(30, 2, 64, 0.09)" }}
          >
            <span>Khemify Live · Pure-Go Gateway &amp; Bilingual Subtitle Studio</span>
            <span className="kh-tabular">16 kHz PCM · WebSocket · UTF-8 BOM .srt</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
