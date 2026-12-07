"use client";

import React from "react";
import Link from "next/link";
import { Show, SignInButton, SignUpButton, UserButton } from "@clerk/nextjs";
import {
  BookIcon,
  CheckIcon,
  CircuitRule,
  GlobeIcon,
  HomeGridIcon,
  LayersIcon,
  MonitorAudioIcon,
  RecordCircleIcon,
} from "@/components/Icons";
import { SourceLang, TargetLang, formatLanguageRouteCompact } from "@/lib/khemify";

interface AppSidebarProps {
  activeNav: "home" | "capture" | "dictionary";
  activeRoomId: string;
  sourceLang: SourceLang;
  targetLang: TargetLang;
  dictionaryCount: number;
  gatewayOnline?: boolean;
  hasSessions?: boolean;
  onOpenLanguages: () => void;
}

export function AppSidebar({
  activeNav,
  activeRoomId,
  sourceLang,
  targetLang,
  dictionaryCount,
  gatewayOnline = true,
  hasSessions = false,
  onOpenLanguages,
}: AppSidebarProps) {
  const safeRoom = encodeURIComponent(activeRoomId || "demo-01");

  const checklist = [
    { label: "Gateway connected", done: gatewayOnline },
    { label: "Languages configured", done: true },
    { label: "Dictionary loaded", done: dictionaryCount > 0 },
    { label: "First .srt transcript", done: hasSessions },
  ];
  const doneCount = checklist.filter((c) => c.done).length;

  return (
    <aside
      className="flex w-full shrink-0 flex-col justify-between gap-4 px-3.5 py-4 lg:w-[256px] lg:min-h-dvh lg:py-5"
      style={{ backgroundColor: "var(--desk-vellum)" }}
    >
      <div className="flex flex-col gap-4">
        {/* Authentic Khemify Brand Lockup */}
        <div className="flex flex-col gap-3 px-2 pt-0.5">
          <Link href="/" className="flex items-center gap-2.5" title="Khemify Live Website">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/app-icon.png"
              alt="Khemify"
              width={34}
              height={34}
              className="h-[34px] w-[34px] shrink-0 rounded-[8px]"
            />
            <div className="flex flex-col">
              <div className="flex items-center gap-1.5">
                <span
                  className="text-[18px] font-bold leading-5 tracking-tight"
                  style={{ color: "var(--desk-ink)" }}
                >
                  Khemify
                </span>
                <span
                  className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white"
                  style={{ backgroundColor: "var(--desk-violet-deep)" }}
                >
                  Live
                </span>
              </div>
              <span
                className="text-[11px] leading-4"
                style={{
                  color: "var(--desk-muted)",
                  fontFamily: "var(--font-stage-khmer)",
                }}
              >
                Khmer–English captions
              </span>
            </div>
          </Link>

          <CircuitRule />
        </div>

        {/* Primary Workspace Navigation */}
        <nav aria-label="Primary navigation" className="flex flex-row gap-1 overflow-x-auto lg:flex-col">
          <Link
            href="/studio"
            className="flex min-h-[40px] shrink-0 items-center gap-2.5 rounded-[8px] px-3 text-[14px] transition-colors duration-120 hover:bg-[#ECE3FA]"
            style={{
              backgroundColor: activeNav === "home" ? "var(--desk-nav-hover)" : "transparent",
              color: activeNav === "home" ? "var(--desk-violet-deep)" : "var(--desk-ink)",
              fontWeight: activeNav === "home" ? 600 : 500,
            }}
          >
            <HomeGridIcon size={16} />
            <span>Studio</span>
          </Link>

          <Link
            href={`/capture/${safeRoom}`}
            className="flex min-h-[40px] shrink-0 items-center justify-between gap-2 rounded-[8px] px-3 text-[14px] transition-colors duration-120 hover:bg-[#ECE3FA]"
            style={{
              backgroundColor: activeNav === "capture" ? "var(--desk-nav-hover)" : "transparent",
              color: activeNav === "capture" ? "var(--desk-violet-deep)" : "var(--desk-ink)",
              fontWeight: activeNav === "capture" ? 600 : 500,
            }}
          >
            <span className="inline-flex items-center gap-2.5">
              <RecordCircleIcon size={16} />
              <span>Live capture</span>
            </span>
          </Link>

          <Link
            href="/dictionary"
            className="flex min-h-[40px] shrink-0 items-center justify-between gap-2 rounded-[8px] px-3 text-[14px] transition-colors duration-120 hover:bg-[#ECE3FA]"
            style={{
              backgroundColor: activeNav === "dictionary" ? "var(--desk-nav-hover)" : "transparent",
              color: activeNav === "dictionary" ? "var(--desk-violet-deep)" : "var(--desk-ink)",
              fontWeight: activeNav === "dictionary" ? 600 : 500,
            }}
          >
            <span className="inline-flex items-center gap-2.5">
              <BookIcon size={16} />
              <span>Dictionary</span>
            </span>
            <span
              className="kh-tabular shrink-0 whitespace-nowrap rounded-full px-2 py-1 text-[11px] leading-none"
              style={{
                backgroundColor: "var(--desk-white)",
                border: "1px solid var(--desk-rule)",
                color: "var(--desk-muted)",
              }}
            >
              {dictionaryCount}
            </span>
          </Link>

          <button
            type="button"
            onClick={onOpenLanguages}
            className="flex min-h-[40px] shrink-0 items-center justify-between gap-2 rounded-[8px] px-3 text-left text-[14px] font-medium transition-colors duration-120 hover:bg-[#ECE3FA]"
            style={{ color: "var(--desk-ink)" }}
            title="Change spoken and subtitle languages"
          >
            <span className="inline-flex shrink-0 items-center gap-2.5">
              <GlobeIcon size={16} />
              <span>Languages</span>
            </span>
            <span
              className="kh-tabular shrink-0 whitespace-nowrap rounded-full px-2 py-1 text-[11px] font-semibold leading-none"
              style={{
                backgroundColor: "var(--desk-white)",
                border: "1px solid var(--desk-rule)",
                color: "var(--desk-violet-deep)",
              }}
            >
              {formatLanguageRouteCompact(sourceLang, targetLang)}
            </span>
          </button>

          <div
            className="my-1.5 hidden lg:block"
            style={{ height: 1, backgroundColor: "var(--desk-rule)" }}
          />

          <Link
            href={`/screen/${safeRoom}?mode=fullscreen`}
            target="_blank"
            rel="noreferrer"
            className="flex min-h-[40px] shrink-0 items-center gap-2.5 rounded-[8px] px-3 text-[14px] font-medium transition-colors duration-120 hover:bg-[#ECE3FA]"
            style={{ color: "var(--desk-ink)" }}
          >
            <MonitorAudioIcon size={16} />
            <span>Room screen</span>
          </Link>

          <Link
            href={`/screen/${safeRoom}?mode=overlay`}
            target="_blank"
            rel="noreferrer"
            className="flex min-h-[40px] shrink-0 items-center gap-2.5 rounded-[8px] px-3 text-[14px] font-medium transition-colors duration-120 hover:bg-[#ECE3FA]"
            style={{ color: "var(--desk-ink)" }}
          >
            <LayersIcon size={16} />
            <span>Overlay mode</span>
          </Link>
        </nav>
      </div>

      {/* Account & Setup Readiness Footer */}
      <div className="flex flex-col gap-3">
        <div
          className="flex items-center justify-between gap-2 rounded-[12px] px-3 py-2.5"
          style={{
            backgroundColor: "var(--desk-white)",
            border: "1px solid var(--desk-rule)",
          }}
        >
          <Show when="signed-in">
            <UserButton
              showName
              appearance={{
                elements: {
                  rootBox: { width: "100%" },
                  userButtonTrigger: {
                    width: "100%",
                    justifyContent: "flex-start",
                    padding: "2px 4px",
                    borderRadius: "8px",
                  },
                  userButtonBox: {
                    flexDirection: "row-reverse",
                    justifyContent: "flex-end",
                    gap: "10px",
                    width: "100%",
                  },
                  userButtonOuterIdentifier: {
                    color: "#1E0240",
                    fontSize: "13px",
                    fontWeight: 600,
                    paddingLeft: 0,
                  },
                },
              }}
            />
          </Show>

          <Show when="signed-out">
            <div className="flex w-full items-center gap-2">
              <SignInButton>
                <button
                  type="button"
                  className="desk-btn desk-btn-outline flex-1 min-h-[36px] px-2.5 text-[12px]"
                >
                  Sign in
                </button>
              </SignInButton>
              <SignUpButton>
                <button
                  type="button"
                  className="desk-btn desk-btn-primary flex-1 min-h-[36px] px-2.5 text-[12px]"
                >
                  Sign up
                </button>
              </SignUpButton>
            </div>
          </Show>
        </div>

        {/* Compact Setup Readiness Card */}
        <div
          className="hidden flex-col gap-3 rounded-[12px] p-4 lg:flex"
          style={{
            backgroundColor: "var(--desk-white)",
            border: "1px solid var(--desk-rule)",
          }}
        >
          <div className="flex items-center justify-between text-[13px] font-semibold">
            <span>Workspace setup</span>
            <span className="kh-tabular text-[11px]" style={{ color: "var(--desk-violet-deep)" }}>
              {doneCount}/{checklist.length}
            </span>
          </div>

          <div
            className="h-1.5 w-full overflow-hidden rounded-full"
            style={{ backgroundColor: "var(--desk-rule)" }}
          >
            <div
              className="h-full rounded-full transition-all duration-200"
              style={{
                width: `${(doneCount / checklist.length) * 100}%`,
                backgroundColor: "var(--desk-violet)",
              }}
            />
          </div>

          <ul className="flex flex-col gap-2.5 pt-0.5 text-[13px]">
            {checklist.map((item) => (
              <li key={item.label} className="flex items-center gap-2.5">
                <span
                  className="grid h-4 w-4 shrink-0 place-items-center rounded-full"
                  style={
                    item.done
                      ? {
                          backgroundColor: "var(--desk-violet-deep)",
                          color: "#FFFFFF",
                        }
                      : {
                          border: "1.5px solid var(--desk-rule-strong)",
                          color: "transparent",
                        }
                  }
                  aria-hidden="true"
                >
                  <CheckIcon size={10} />
                </span>
                <span style={{ color: item.done ? "var(--desk-ink)" : "var(--desk-muted)" }}>
                  {item.label}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </aside>
  );
}
