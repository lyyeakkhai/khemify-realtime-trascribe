"use client";

import { useCallback, useEffect, useState } from "react";
import {
  MeetingPlatform,
  SourceLang,
  TargetLang,
  getDictionary,
  saveDictionary,
} from "@/lib/khemify";

const STORAGE_KEY = "khemify_live_prefs_v2";
const SYNC_EVENT = "khemify-workspace-updated";

export interface WorkspacePreferences {
  sourceLang: SourceLang;
  targetLang: TargetLang;
  defaultPlatform: MeetingPlatform;
  dictionary: string[];
}

// Clean empty defaults — ZERO hardcoded fake dictionary terms.
export const DEFAULT_PREFERENCES: WorkspacePreferences = {
  sourceLang: "km-en",
  targetLang: "en",
  defaultPlatform: "google_meet",
  dictionary: [],
};

export function parseTermsInput(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[\n,]+/)) {
    const clean = part.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export function dictionaryToGlossaryString(terms: string[]): string {
  return terms.join(", ");
}

function loadLocalPrefs(): Omit<WorkspacePreferences, "dictionary"> {
  if (typeof window === "undefined") {
    return {
      sourceLang: DEFAULT_PREFERENCES.sourceLang,
      targetLang: DEFAULT_PREFERENCES.targetLang,
      defaultPlatform: DEFAULT_PREFERENCES.defaultPlatform,
    };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        sourceLang: DEFAULT_PREFERENCES.sourceLang,
        targetLang: DEFAULT_PREFERENCES.targetLang,
        defaultPlatform: DEFAULT_PREFERENCES.defaultPlatform,
      };
    }
    const parsed = JSON.parse(raw) as Partial<WorkspacePreferences>;
    return {
      sourceLang: parsed.sourceLang || DEFAULT_PREFERENCES.sourceLang,
      targetLang: parsed.targetLang || DEFAULT_PREFERENCES.targetLang,
      defaultPlatform: parsed.defaultPlatform || DEFAULT_PREFERENCES.defaultPlatform,
    };
  } catch {
    return {
      sourceLang: DEFAULT_PREFERENCES.sourceLang,
      targetLang: DEFAULT_PREFERENCES.targetLang,
      defaultPlatform: DEFAULT_PREFERENCES.defaultPlatform,
    };
  }
}

function saveLocalPrefs(next: Omit<WorkspacePreferences, "dictionary">): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(SYNC_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Shared hook synchronizing:
 * - User's real Workspace Dictionary directly with Go backend (GET / PUT /api/dictionary -> ./data/dictionary.json)
 * - Preferred meeting languages & default platform across all views.
 */
export function useWorkspacePreferences() {
  const [prefs, setPrefs] = useState<WorkspacePreferences>(DEFAULT_PREFERENCES);
  const [dictionaryLoaded, setDictionaryLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const local = loadLocalPrefs();
      try {
        const serverDict = await getDictionary();
        if (!active) return;
        setPrefs({
          ...local,
          dictionary: Array.isArray(serverDict.terms) ? serverDict.terms : [],
        });
      } catch {
        if (!active) return;
        setPrefs((prev) => ({ ...prev, ...local }));
      } finally {
        if (active) setDictionaryLoaded(true);
      }
    };
    void load();
    const onSync = () => {
      void load();
    };
    window.addEventListener(SYNC_EVENT, onSync);
    window.addEventListener("storage", onSync);
    return () => {
      active = false;
      window.removeEventListener(SYNC_EVENT, onSync);
      window.removeEventListener("storage", onSync);
    };
  }, []);

  const updateLanguages = useCallback((sourceLang: SourceLang, targetLang: TargetLang) => {
    const local = loadLocalPrefs();
    const nextLocal = { ...local, sourceLang, targetLang };
    saveLocalPrefs(nextLocal);
    setPrefs((prev) => ({ ...prev, sourceLang, targetLang }));
  }, []);

  const updateDefaultPlatform = useCallback((defaultPlatform: MeetingPlatform) => {
    const local = loadLocalPrefs();
    const nextLocal = { ...local, defaultPlatform };
    saveLocalPrefs(nextLocal);
    setPrefs((prev) => ({ ...prev, defaultPlatform }));
  }, []);

  const addDictionaryTerms = useCallback(async (rawInput: string) => {
    const incoming = parseTermsInput(rawInput);
    if (incoming.length === 0) return;

    let currentTerms: string[] = [];
    try {
      const serverDict = await getDictionary();
      currentTerms = serverDict.terms || [];
    } catch {
      currentTerms = [];
    }

    const merged = parseTermsInput([...incoming, ...currentTerms].join("\n"));
    const saved = await saveDictionary(merged);
    setPrefs((prev) => ({ ...prev, dictionary: saved.terms }));
    window.dispatchEvent(new CustomEvent(SYNC_EVENT));
  }, []);

  const removeDictionaryTerm = useCallback(async (term: string) => {
    let currentTerms: string[] = [];
    try {
      const serverDict = await getDictionary();
      currentTerms = serverDict.terms || [];
    } catch {
      currentTerms = [];
    }

    const nextTerms = currentTerms.filter((t) => t !== term);
    const saved = await saveDictionary(nextTerms);
    setPrefs((prev) => ({ ...prev, dictionary: saved.terms }));
    window.dispatchEvent(new CustomEvent(SYNC_EVENT));
  }, []);

  return {
    prefs,
    dictionaryLoaded,
    updateLanguages,
    updateDefaultPlatform,
    addDictionaryTerms,
    removeDictionaryTerm,
  };
}
