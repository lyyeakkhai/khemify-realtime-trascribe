"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AppSidebar } from "@/components/AppSidebar";
import { ArrowRightIcon, PlusIcon, SearchIcon, XIcon } from "@/components/Icons";
import { LanguageModal } from "@/components/LanguageModal";
import { isKhmerDominant } from "@/lib/khemify";
import { useWorkspacePreferences } from "@/lib/workspace";

export function DictionaryManager() {
  const { prefs, dictionaryLoaded, updateLanguages, addDictionaryTerms, removeDictionaryTerm } =
    useWorkspacePreferences();

  const [newTermInput, setNewTermInput] = useState("");
  const [bulkInput, setBulkInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [langModalOpen, setLangModalOpen] = useState(false);

  const filteredTerms = prefs.dictionary.filter((term) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return term.toLowerCase().includes(q);
  });

  async function handleAddSingle(e: React.FormEvent) {
    e.preventDefault();
    if (!newTermInput.trim()) return;
    setStatusError(null);
    setSaving(true);
    try {
      await addDictionaryTerms(newTermInput);
      setNewTermInput("");
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : "Could not save to server.");
    } finally {
      setSaving(false);
    }
  }

  async function handleBulkImport() {
    if (!bulkInput.trim()) return;
    setStatusError(null);
    setSaving(true);
    try {
      await addDictionaryTerms(bulkInput);
      setBulkInput("");
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : "Could not save to server.");
    } finally {
      setSaving(false);
    }
  }

  async function handleRemove(term: string) {
    setStatusError(null);
    try {
      await removeDictionaryTerm(term);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : "Could not remove term.");
    }
  }

  return (
    <div
      className="flex min-h-dvh flex-col lg:flex-row"
      style={{ backgroundColor: "var(--desk-vellum)", color: "var(--desk-ink)" }}
    >
      <AppSidebar
        activeNav="dictionary"
        activeRoomId="demo-01"
        sourceLang={prefs.sourceLang}
        targetLang={prefs.targetLang}
        dictionaryCount={prefs.dictionary.length}
        onOpenLanguages={() => setLangModalOpen(true)}
      />

      <div
        className="flex flex-1 flex-col lg:mt-2 lg:rounded-tl-[16px]"
        style={{
          backgroundColor: "var(--desk-white)",
          borderTop: "1px solid var(--desk-rule)",
          borderLeft: "1px solid var(--desk-rule)",
        }}
      >
        <div className="mx-auto grid w-full max-w-[1140px] flex-1 grid-cols-1 gap-8 px-5 py-7 sm:px-9 sm:py-9 xl:grid-cols-[1fr_300px]">
          {/* Center Column: Server-Persisted Workspace Dictionary */}
          <main className="flex min-w-0 flex-col gap-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-[26px] font-semibold leading-8 tracking-tight">Dictionary</h1>
                <p className="mt-1 text-[14px]" style={{ color: "var(--desk-muted)" }}>
                  Stored on your Khemify server (./data/dictionary.json). Terms saved here load automatically into every new meeting room.
                </p>
              </div>
              <Link
                href="/studio"
                className="desk-btn desk-btn-gold min-h-[40px] px-4 text-[13px]"
                style={{ minHeight: 40 }}
              >
                <span>Back to meetings</span>
                <ArrowRightIcon size={14} />
              </Link>
            </div>

            {statusError && (
              <div
                role="alert"
                className="rounded-[10px] px-4 py-3 text-[13px] font-medium"
                style={{
                  backgroundColor: "var(--desk-amber-bg)",
                  border: "1px solid var(--desk-amber)",
                  color: "var(--desk-amber-ink)",
                }}
              >
                {statusError}
              </div>
            )}

            {/* Quick Add Single Term Bar */}
            <form onSubmit={(e) => void handleAddSingle(e)} className="flex flex-wrap gap-2">
              <input
                type="text"
                value={newTermInput}
                onChange={(e) => setNewTermInput(e.target.value)}
                placeholder="Add speaker name, client company, acronym, or Khmer term..."
                className="desk-input min-w-[220px] flex-1 px-3.5 text-[14px]"
              />
              <button type="submit" disabled={saving || !newTermInput.trim()} className="desk-btn desk-btn-primary px-5">
                <PlusIcon size={16} />
                <span>{saving ? "Saving..." : "Add term"}</span>
              </button>
            </form>

            {/* Term Table */}
            <section className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-[14px] font-semibold">
                  Your saved terms{" "}
                  <span className="kh-tabular font-normal" style={{ color: "var(--desk-subtle)" }}>
                    ({filteredTerms.length})
                  </span>
                </span>

                <div className="relative w-full sm:w-[220px]">
                  <span
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                    style={{ color: "var(--desk-subtle)" }}
                  >
                    <SearchIcon size={14} />
                  </span>
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search terms..."
                    className="h-[36px] w-full rounded-[8px] pl-8 pr-3 text-[13px] outline-none"
                    style={{
                      backgroundColor: "var(--desk-stone)",
                      border: "1px solid var(--desk-rule)",
                      color: "var(--desk-ink)",
                    }}
                  />
                </div>
              </div>

              {!dictionaryLoaded ? (
                <div
                  className="rounded-[12px] px-5 py-8 text-[14px]"
                  style={{ border: "1px solid var(--desk-rule)", color: "var(--desk-muted)" }}
                >
                  Loading dictionary from server...
                </div>
              ) : filteredTerms.length === 0 ? (
                <div
                  className="rounded-[12px] px-5 py-8 text-[14px]"
                  style={{
                    border: "1px solid var(--desk-rule)",
                    color: "var(--desk-muted)",
                  }}
                >
                  {searchQuery
                    ? `No dictionary entries match "${searchQuery}".`
                    : "Your dictionary is currently empty — no hardcoded terms. Add your team names, client acronyms, or Khmer terms above."}
                </div>
              ) : (
                <ul
                  className="divide-y divide-[#EFE7FB] overflow-hidden rounded-[12px]"
                  style={{
                    backgroundColor: "var(--desk-white)",
                    border: "1px solid var(--desk-rule)",
                  }}
                >
                  {filteredTerms.map((term) => (
                    <li
                      key={term}
                      className="flex items-center justify-between gap-3 px-4 py-3 transition-colors duration-100 hover:bg-[#FBF8FF]"
                    >
                      <span
                        className="text-[14px] font-medium leading-6"
                        lang={isKhmerDominant(term) ? "km" : undefined}
                        style={{
                          fontFamily: isKhmerDominant(term)
                            ? "var(--font-stage-khmer)"
                            : "var(--font-brand)",
                        }}
                      >
                        {term}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleRemove(term)}
                        aria-label={`Remove ${term}`}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] transition-colors duration-120 hover:bg-[#ECE3FA]"
                        style={{ color: "var(--desk-muted)" }}
                      >
                        <XIcon size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </main>

          {/* Right Column: Bulk Paste & Sync Note */}
          <aside className="flex flex-col gap-4">
            <section
              className="flex flex-col gap-3 rounded-[14px] p-5"
              style={{
                backgroundColor: "var(--desk-stone)",
                border: "1px solid var(--desk-rule)",
              }}
            >
              <h2 className="text-[15px] font-semibold">Bulk paste list</h2>
              <p className="text-[13px] leading-5" style={{ color: "var(--desk-muted)" }}>
                Paste comma- or newline-separated names from a meeting agenda or attendee list.
              </p>
              <textarea
                value={bulkInput}
                onChange={(e) => setBulkInput(e.target.value)}
                rows={5}
                placeholder="Paste names or terms, one per line..."
                className="desk-input w-full resize-y px-3 py-2 text-[13px]"
              />
              <button
                type="button"
                disabled={saving || !bulkInput.trim()}
                onClick={() => void handleBulkImport()}
                className="desk-btn desk-btn-primary min-h-[40px] w-full text-[13px]"
                style={{ minHeight: 40 }}
              >
                {saving ? "Importing..." : "Import terms"}
              </button>
            </section>

            <section
              className="flex flex-col gap-2 rounded-[14px] p-5"
              style={{
                backgroundColor: "var(--desk-stone)",
                border: "1px solid var(--desk-rule)",
              }}
            >
              <h2 className="text-[14px] font-semibold">Real server persistence</h2>
              <p className="text-[13px] leading-5" style={{ color: "var(--desk-muted)" }}>
                Every term you add is stored in your Go server&apos;s <code className="kh-tabular">data/dictionary.json</code> and automatically attached to new rooms you create. You can still customize a single room&apos;s glossary live during a call.
              </p>
            </section>
          </aside>
        </div>
      </div>

      {langModalOpen && (
        <LanguageModal
          open={langModalOpen}
          sourceLang={prefs.sourceLang}
          targetLang={prefs.targetLang}
          onClose={() => setLangModalOpen(false)}
          onSave={updateLanguages}
        />
      )}
    </div>
  );
}
