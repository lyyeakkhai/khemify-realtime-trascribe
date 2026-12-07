"use client";

import React, { useEffect, useRef } from "react";

interface RmsMeterCanvasProps {
  /** Mutable ref carrying the latest raw linear RMS (0..1) from the AudioWorklet */
  rmsRef: React.RefObject<number>;
  active: boolean;
}

const SEGMENTS = 36;
const MIN_DB = -48;
const MAX_DB = 0;

// Proportional tick marks matching (-48 .. 0 dBFS)
const DB_TICKS: { label: string; pct: number; align: "left" | "center" | "right" }[] = [
  { label: "-48", pct: 0, align: "left" },
  { label: "-24", pct: 50, align: "center" },
  { label: "-12", pct: 75, align: "center" },
  { label: "-6", pct: 87.5, align: "center" },
  { label: "0 dB", pct: 100, align: "right" },
];

/**
 * Daylight architectural 36-segment LED audio ruler driven via requestAnimationFrame.
 * Asymmetric broadcast ballistics (fast attack, 24 dB/s release, sticky 600 ms peak hold)
 * with zero React re-renders during live streaming.
 */
export function RmsMeterCanvas({ rmsRef, active }: RmsMeterCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dbLabelRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let displayDb = MIN_DB;
    let peakSeg = -1;
    let peakHoldUntil = 0;
    let lastTs = performance.now();
    let lastLabelUpdate = 0;

    const render = (now: number) => {
      const dtSec = Math.min(0.1, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const rms = active ? rmsRef.current ?? 0 : 0;
      const rawDb = rms > 1e-6 ? Math.max(MIN_DB, Math.min(MAX_DB, 20 * Math.log10(rms))) : MIN_DB;

      if (rawDb > displayDb) {
        displayDb = displayDb + (rawDb - displayDb) * 0.82;
      } else {
        displayDb = Math.max(rawDb, displayDb - 24 * dtSec);
      }

      const norm = Math.max(0, Math.min(1, (displayDb - MIN_DB) / (MAX_DB - MIN_DB)));
      const litCount = Math.round(norm * SEGMENTS);

      if (litCount - 1 >= peakSeg && litCount > 0) {
        peakSeg = litCount - 1;
        peakHoldUntil = now + 600;
      } else if (now > peakHoldUntil && peakSeg >= 0) {
        peakSeg -= 1;
        peakHoldUntil = now + 75;
      }

      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const targetW = Math.max(1, Math.floor(rect.width * dpr));
      const targetH = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      const w = rect.width;
      const h = rect.height;

      // Flush white canvas — segments sit cleanly on the white capture sheet
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, w, h);

      const gap = 2;
      const segW = (w - gap * (SEGMENTS - 1)) / SEGMENTS;
      const segH = h;

      for (let i = 0; i < SEGMENTS; i++) {
        const x = i * (segW + gap);
        const segDb = MIN_DB + ((i + 1) / SEGMENTS) * (MAX_DB - MIN_DB);

        let litColor = "#16A34A"; // -48..-12 dB emerald green
        if (segDb > -3) {
          litColor = "#DC2626"; // -3..0 dB clip red
        } else if (segDb > -12) {
          litColor = "#D97706"; // -12..-3 dB warm amber
        }

        const isLit = i < litCount;
        const isPeak = i === peakSeg && peakSeg >= 0;

        ctx.fillStyle = isLit || isPeak ? litColor : "#EAE2F6";
        ctx.beginPath();
        ctx.roundRect(x, 0, Math.max(1, segW), Math.max(2, segH), 1.5);
        ctx.fill();
      }

      ctx.restore();

      if (dbLabelRef.current && now - lastLabelUpdate > 100) {
        lastLabelUpdate = now;
        dbLabelRef.current.textContent =
          !active || displayDb <= MIN_DB + 0.5 ? "-∞ dB" : `${displayDb.toFixed(0)} dB`;
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [active, rmsRef]);

  return (
    <div className="flex flex-1 items-center gap-4 min-w-0">
      <div className="flex flex-1 flex-col gap-1 min-w-0">
        <div className="h-[14px] w-full overflow-hidden">
          <canvas
            ref={canvasRef}
            aria-label="Live input audio level meter"
            className="block h-full w-full"
          />
        </div>
        <div
          className="kh-tabular relative h-3.5 w-full text-[10px] leading-3.5"
          style={{ color: "var(--desk-muted)" }}
        >
          {DB_TICKS.map((tick) => (
            <span
              key={tick.label}
              className="absolute top-0 whitespace-nowrap"
              style={{
                left: `${tick.pct}%`,
                transform:
                  tick.align === "center"
                    ? "translateX(-50%)"
                    : tick.align === "right"
                      ? "translateX(-100%)"
                      : "none",
              }}
            >
              {tick.label}
            </span>
          ))}
        </div>
      </div>

      <span
        ref={dbLabelRef}
        className="kh-tabular w-[58px] shrink-0 text-right text-[13px] font-semibold"
        style={{ color: "var(--desk-ink)" }}
      >
        -∞ dB
      </span>
    </div>
  );
}
