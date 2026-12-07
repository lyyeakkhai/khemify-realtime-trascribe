"use client";

import React, { useEffect, useRef, useState } from "react";
import { CheckIcon, SwapIcon, XIcon } from "@/components/Icons";
import {
  SOURCE_LANGUAGES,
  SourceLang,
  TARGET_LANGUAGES,
  TargetLang,
  formatLanguageRoute,
} from "@/lib/khemify";

interface LanguageModalProps {
  open: boolean;
  sourceLang: SourceLang;
  targetLang: TargetLang;
  onClose: () => void;
  onSave: (sourceLang: SourceLang, targetLang: TargetLang) => void;
  contextLabel?: string;
}

/**
 * Wispr Flow-inspired Languages dialog:
 * - Explicit separation of Spoken Input (with Auto-detect toggle) vs. Subtitle Output
 * - Clear live route preview + 1-click EN <-> KM swap
 * - Explicit "Save & apply" (closing without saving discards edits)
 */
export function LanguageModal({
  open,
  sourceLang,
  targetLang,
  onClose,
  onSave,
  contextLabel,
}: LanguageModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [draftSource, setDraftSource] = useState<SourceLang>(sourceLang);
  const [draftTarget, setDraftTarget] = useState<TargetLang>(targetLang);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open) {
      if (!el.open) {
        el.showModal();
      }
    } else if (el.open) {
      el.close();
    }
  }, [open]);

  if (!open) return null;

  const autoDetect = draftSource === "auto";

  function handleAutoToggle() {
    if (autoDetect) {
      setDraftSource("km-en");
    } else {
      setDraftSource("auto");
    }
  }

  function handleQuickSwap() {
    if (draftTarget === "km") {
      setDraftSource("km-en");
      setDraftTarget("en");
    } else {
      setDraftSource("en");
      setDraftTarget("km");
    }
  }

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          onClose();
        }
      }}
      className="m-auto w-[calc(100%-24px)] max-w-[660px] rounded-[16px] p-0 backdrop:bg-[#1E0240]/45"
      style={{
        backgroundColor: "var(--desk-white)",
        color: "var(--desk-ink)",
        border: "1px solid var(--desk-rule-strong)",
      }}
    >
      <div className="flex flex-col">
        {/* Header with Wispr-style Auto-detect toggle */}
        <div
          className="flex flex-wrap items-center justify-between gap-3 px-6 py-5"
          style={{ borderBottom: "1px solid var(--desk-rule)" }}
        >
          <div>
            <h2 className="text-[18px] font-semibold leading-6">Meeting languages</h2>
            <p className="mt-0.5 text-[13px]" style={{ color: "var(--desk-muted)" }}>
              {contextLabel || "Choose what is spoken in the room and which language appears on screen."}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] font-medium">
              <input
                type="checkbox"
                checked={autoDetect}
                onChange={handleAutoToggle}
                className="h-4 w-4 accent-[#6A16D8]"
              />
              <span>Auto-detect spoken</span>
            </label>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close languages dialog"
              className="grid h-9 w-9 place-items-center rounded-[8px] transition-colors duration-120 hover:bg-[#F6F2FC]"
              style={{ color: "var(--desk-muted)" }}
            >
              <XIcon size={16} />
            </button>
          </div>
        </div>

        {/* Two-Column Explicit Spoken -> Subtitle Selection */}
        <div className="grid grid-cols-1 gap-6 px-6 py-5 sm:grid-cols-2">
          {/* Spoken Input Column */}
          <div className="flex flex-col gap-2.5">
            <div className="text-[13px] font-semibold" style={{ color: "var(--desk-ink)" }}>
              Spoken in meeting
            </div>
            <div className="flex flex-col gap-2">
              {SOURCE_LANGUAGES.map((lang) => {
                const selected = draftSource === lang.code;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => setDraftSource(lang.code)}
                    className="flex items-start justify-between gap-3 rounded-[10px] px-3.5 py-2.5 text-left transition-colors duration-120"
                    style={{
                      backgroundColor: selected ? "var(--desk-vellum)" : "var(--desk-white)",
                      border: `1px solid ${
                        selected ? "var(--desk-violet-deep)" : "var(--desk-rule)"
                      }`,
                    }}
                  >
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[14px] font-semibold leading-5">{lang.label}</span>
                      <span className="text-[12px] leading-4" style={{ color: "var(--desk-muted)" }}>
                        {lang.hint}
                      </span>
                    </div>
                    <span
                      className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full"
                      style={
                        selected
                          ? { backgroundColor: "var(--desk-violet-deep)", color: "#FFFFFF" }
                          : { border: "1.5px solid var(--desk-rule-strong)", color: "transparent" }
                      }
                      aria-hidden="true"
                    >
                      <CheckIcon size={11} />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Subtitle Output Column */}
          <div className="flex flex-col gap-2.5">
            <div className="text-[13px] font-semibold" style={{ color: "var(--desk-ink)" }}>
              Subtitles shown on screen
            </div>
            <div className="flex flex-col gap-2">
              {TARGET_LANGUAGES.map((lang) => {
                const selected = draftTarget === lang.code;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => setDraftTarget(lang.code)}
                    className="flex items-start justify-between gap-3 rounded-[10px] px-3.5 py-2.5 text-left transition-colors duration-120"
                    style={{
                      backgroundColor: selected ? "var(--desk-vellum)" : "var(--desk-white)",
                      border: `1px solid ${
                        selected ? "var(--desk-violet-deep)" : "var(--desk-rule)"
                      }`,
                    }}
                  >
                    <div className="flex flex-col gap-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-[14px] font-semibold leading-5">{lang.label}</span>
                        <span
                          className="text-[12px]"
                          style={{
                            color: "var(--desk-muted)",
                            fontFamily: "var(--font-stage-khmer)",
                          }}
                        >
                          {lang.native}
                        </span>
                      </div>
                      <span className="text-[12px] leading-4" style={{ color: "var(--desk-muted)" }}>
                        {lang.hint}
                      </span>
                    </div>
                    <span
                      className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full"
                      style={
                        selected
                          ? { backgroundColor: "var(--desk-violet-deep)", color: "#FFFFFF" }
                          : { border: "1.5px solid var(--desk-rule-strong)", color: "transparent" }
                      }
                      aria-hidden="true"
                    >
                      <CheckIcon size={11} />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Live Route Preview & Explicit Save Footer */}
        <div
          className="flex flex-wrap items-center justify-between gap-3 px-6 py-4"
          style={{
            backgroundColor: "var(--desk-stone)",
            borderTop: "1px solid var(--desk-rule)",
          }}
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-[13px] font-semibold" style={{ color: "var(--desk-violet-deep)" }}>
              {formatLanguageRoute(draftSource, draftTarget)}
            </span>
            <button
              type="button"
              onClick={handleQuickSwap}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-[6px] px-2.5 text-[12px] font-semibold transition-colors duration-120 hover:bg-white"
              style={{
                border: "1px solid var(--desk-rule-strong)",
                color: "var(--desk-ink)",
              }}
              title="Swap between Khmer+English -> English and English -> Khmer"
            >
              <SwapIcon size={13} />
              <span>Swap EN / KM</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="desk-btn desk-btn-outline min-h-[40px] px-4 text-[13px]"
              style={{ minHeight: 40 }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onSave(draftSource, draftTarget);
                onClose();
              }}
              className="desk-btn desk-btn-primary min-h-[40px] px-5 text-[13px]"
              style={{ minHeight: 40 }}
            >
              Save &amp; apply
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
