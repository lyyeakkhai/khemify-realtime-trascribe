"use client";

import React, { useState } from "react";
import Link from "next/link";
import { MarketingShell } from "@/components/landing/MarketingShell";

export function ContactView() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [organization, setOrganization] = useState("");
  const [platform, setPlatform] = useState("Google Meet");
  const [notes, setNotes] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const briefSummary = [
    `Khemify Live — Enterprise Deployment Inquiry`,
    `Name: ${name || "—"}`,
    `Work Email: ${email || "—"}`,
    `Organization: ${organization || "—"}`,
    `Primary Meeting Tool: ${platform}`,
    `Requirements: ${notes || "Live Khmer–English captions and custom ASR deployment"}`,
  ].join("\n");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    setSubmitted(true);
  }

  async function handleCopyBrief() {
    try {
      await navigator.clipboard.writeText(briefSummary);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 1800);
    } catch {
      setCopiedSummary(false);
    }
  }

  return (
    <MarketingShell>
      <section className="px-4 pb-14 pt-10 sm:px-6 lg:px-10 lg:pt-14">
        <div className="mx-auto max-w-[1200px]">
          <div className="max-w-[740px]">
            <h1 className="apple-display text-[38px] font-extrabold leading-[1.06] tracking-[-0.035em] text-[#1E0240] sm:text-[52px]">
              Start in the browser today, or deploy Khemify Live for your organization.
            </h1>
            <p className="mt-4 max-w-[64ch] text-[17px] leading-[1.6] text-[#52406E] sm:text-[19px]">
              Launch a live capture room immediately in Studio, or share your meeting volume and deployment preferences for dedicated Singapore hosting and custom Khmer ASR integration.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-[0.95fr_1.15fr]">
            {/* Left Pane: Immediate Self-Serve Paths */}
            <div className="apple-glass-pane flex flex-col justify-between rounded-[30px] p-6 sm:p-8">
              <div>
                <h2 className="apple-display text-[24px] font-bold tracking-[-0.02em] text-[#1E0240]">
                  Launch immediately
                </h2>
                <p className="mt-2.5 text-[15px] leading-[1.6] text-[#52406E]">
                  No sales wait required to test live audio capture, bilingual room screens, custom dictionaries, and `.srt` exports.
                </p>

                <div className="mt-6 divide-y divide-[#1E0240]/10">
                  <div className="pb-5">
                    <div className="text-[15px] font-bold text-[#1E0240]">Khemify Live Studio</div>
                    <p className="mt-1 text-[14px] leading-[1.55] text-[#52406E]">
                      Open the operator desk, test mic or browser tab capture, and preview live subtitles in your browser.
                    </p>
                    <Link
                      href="/studio"
                      className="mt-3 inline-flex min-h-[42px] items-center rounded-full px-5 text-[13px] font-bold text-[#1E0240]"
                      style={{ backgroundColor: "#F2B84B", border: "1px solid #1E0240" }}
                    >
                      Open Live Studio →
                    </Link>
                  </div>

                  <div className="py-5">
                    <div className="text-[15px] font-bold text-[#1E0240]">Dedicated Go Gateway + ASR</div>
                    <p className="mt-1 text-[14px] leading-[1.55] text-[#52406E]">
                      Deploy the pure-Go WebSocket gateway in Singapore (Railway or Fly.io) paired with Mistral Voxtral Realtime 3, Smean, or private Veaja v3 models.
                    </p>
                  </div>

                  <div className="pt-5">
                    <div className="text-[15px] font-bold text-[#1E0240]">Conference &amp; Event Production</div>
                    <p className="mt-1 text-[14px] leading-[1.55] text-[#52406E]">
                      Need multi-screen projection, OBS lower-thirds, and pre-loaded event glossaries for a summit in Phnom Penh? Tell us your dates on the right.
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-6 border-t border-[#1E0240]/10 pt-4 text-[13px] text-[#544270]">
                Direct deployment questions: <strong className="font-semibold text-[#1E0240]">hello@khemify.com</strong>
              </div>
            </div>

            {/* Right Pane: Enterprise Deployment Brief Form */}
            <div className="apple-glass-pane rounded-[30px] p-6 sm:p-8">
              <h2 className="apple-display text-[24px] font-bold tracking-[-0.02em] text-[#1E0240]">
                Request Enterprise &amp; Custom Setup
              </h2>
              <p className="mt-2 text-[14px] leading-[1.6] text-[#52406E]">
                Tell us your team’s meeting tools and languages. We prepare a tailored deployment brief you can send directly by email or copy in one click.
              </p>

              {!submitted ? (
                <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="contact-name" className="text-[13px] font-semibold text-[#1E0240]">
                        Your name
                      </label>
                      <input
                        id="contact-name"
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Sokha Chan"
                        className="min-h-[46px] rounded-[14px] bg-white/85 px-4 text-[15px] text-[#1E0240] border border-[#1E0240]/14 placeholder:text-[#7B6B99]"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="contact-email" className="text-[13px] font-semibold text-[#1E0240]">
                        Work email
                      </label>
                      <input
                        id="contact-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@company.com"
                        className="min-h-[46px] rounded-[14px] bg-white/85 px-4 text-[15px] text-[#1E0240] border border-[#1E0240]/14 placeholder:text-[#7B6B99]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="contact-org" className="text-[13px] font-semibold text-[#1E0240]">
                        Organization
                      </label>
                      <input
                        id="contact-org"
                        type="text"
                        value={organization}
                        onChange={(e) => setOrganization(e.target.value)}
                        placeholder="Company or institution"
                        className="min-h-[46px] rounded-[14px] bg-white/85 px-4 text-[15px] text-[#1E0240] border border-[#1E0240]/14 placeholder:text-[#7B6B99]"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="contact-platform" className="text-[13px] font-semibold text-[#1E0240]">
                        Primary meeting tool
                      </label>
                      <select
                        id="contact-platform"
                        value={platform}
                        onChange={(e) => setPlatform(e.target.value)}
                        className="min-h-[46px] rounded-[14px] bg-white/85 px-4 text-[15px] text-[#1E0240] border border-[#1E0240]/14"
                      >
                        <option value="Google Meet">Google Meet</option>
                        <option value="Zoom">Zoom</option>
                        <option value="Microsoft Teams">Microsoft Teams</option>
                        <option value="Boardroom / Conference Projector">Boardroom / Conference Projector</option>
                        <option value="OBS / Live Broadcast">OBS / Live Broadcast</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="contact-notes" className="text-[13px] font-semibold text-[#1E0240]">
                      Deployment notes (optional)
                    </label>
                    <textarea
                      id="contact-notes"
                      rows={4}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Estimated meeting hours, Khmer/English/Chinese needs, or on-premise requirements…"
                      className="rounded-[14px] bg-white/85 px-4 py-3 text-[15px] leading-[1.6] text-[#1E0240] border border-[#1E0240]/14 placeholder:text-[#7B6B99]"
                    />
                  </div>

                  <div className="pt-2">
                    <button
                      type="submit"
                      className="inline-flex min-h-[48px] w-full items-center justify-center rounded-full bg-[#1E0240] px-6 text-[15px] font-semibold text-white transition-transform active:scale-[0.99] sm:w-auto"
                    >
                      Prepare Deployment Brief
                    </button>
                  </div>
                </form>
              ) : (
                <div className="mt-6 flex flex-col gap-4">
                  <div className="apple-glass-lens rounded-[20px] p-5">
                    <div className="text-[14px] font-bold text-[#16A34A]">
                      Deployment brief ready to send
                    </div>
                    <pre className="mt-3 whitespace-pre-wrap text-[13px] leading-[1.65] text-[#1E0240]">
                      {briefSummary}
                    </pre>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <a
                      href={`mailto:hello@khemify.com?subject=${encodeURIComponent(
                        `Khemify Live Deployment — ${organization || name}`
                      )}&body=${encodeURIComponent(briefSummary)}`}
                      className="inline-flex min-h-[44px] items-center rounded-full bg-[#1E0240] px-6 text-[14px] font-semibold text-white"
                    >
                      Open in Email App
                    </a>
                    <button
                      type="button"
                      onClick={handleCopyBrief}
                      className="apple-glass-btn min-h-[44px] rounded-full px-5 text-[14px] font-semibold text-[#1E0240]"
                    >
                      {copiedSummary ? "Copied brief" : "Copy brief"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSubmitted(false)}
                      className="min-h-[44px] px-3 text-[14px] font-semibold text-[#544270] hover:text-[#1E0240]"
                    >
                      Edit details
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </MarketingShell>
  );
}
