import { useSyncExternalStore } from "react";
import type { OwnKey } from "./ai/client";
import { KEYED_PROVIDERS } from "./ai/providers";
import { emptyDraft, readLibrary, type Draft, type SavedPrompt } from "./library";
import { isTarget, readSections } from "./prompt/sections";
import { readValues } from "./prompt/variables";

const LIBRARY = "vp:library";
const DRAFT = "vp:draft";
const KEY = "vp:own-key";
const THEME = "vp:theme";

function read(area: () => Storage, name: string): string | null {
  try {
    return area().getItem(name);
  } catch {
    return null;
  }
}
const local = () => localStorage;
const session = () => sessionStorage;

// --- Library ----------------------------------------------------------------

const EMPTY: SavedPrompt[] = [];
let cache: { raw: string | null; prompts: SavedPrompt[] } = { raw: null, prompts: EMPTY };
const listeners = new Set<() => void>();

/** Always reads what is stored now, so two open tabs do not overwrite each other. */
export function loadLibrary(): SavedPrompt[] {
  const raw = read(local, LIBRARY);
  if (raw === cache.raw) return cache.prompts;
  let prompts = EMPTY;
  if (raw) {
    try {
      prompts = readLibrary(raw).prompts;
    } catch {
      // Keep unreadable data under another name instead of overwriting it.
      try { localStorage.setItem(`${LIBRARY}:damaged`, raw); } catch {}
    }
  }
  cache = { raw, prompts };
  return prompts;
}

/** Returns false when the browser refuses to store it, usually because space ran out. */
export function storeLibrary(prompts: SavedPrompt[]): boolean {
  try {
    localStorage.setItem(LIBRARY, JSON.stringify(prompts));
  } catch {
    return false;
  }
  listeners.forEach((listener) => listener());
  return true;
}

function subscribe(listener: () => void) {
  const onStorage = (e: StorageEvent) => { if (e.key === LIBRARY || e.key === null) listener(); };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export const useLibrary = () => useSyncExternalStore(subscribe, loadLibrary, () => EMPTY);

// --- Draft --------------------------------------------------------------------

export function loadDraft(): Draft {
  try {
    const raw = JSON.parse(read(local, DRAFT) ?? "null") as Record<string, unknown> | null;
    if (!raw) return emptyDraft();
    return {
      docId: typeof raw.docId === "string" ? raw.docId : null,
      title: typeof raw.title === "string" ? raw.title : "",
      folder: typeof raw.folder === "string" ? raw.folder : "",
      target: isTarget(raw.target) ? raw.target : "text",
      sections: readSections(raw.sections),
      values: readValues(raw.values),
    };
  } catch {
    return emptyDraft();
  }
}

export function storeDraft(draft: Draft): boolean {
  try {
    localStorage.setItem(DRAFT, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

// --- A visitor's own key --------------------------------------------------------

export function loadOwnKey(): { key: OwnKey | null; remembered: boolean } {
  for (const [area, remembered] of [[session, false], [local, true]] as const) {
    try {
      const raw = JSON.parse(read(area, KEY) ?? "null") as Partial<OwnKey> | null;
      if (raw && typeof raw.key === "string" && raw.key && KEYED_PROVIDERS.includes(raw.provider!)) {
        return { key: { provider: raw.provider!, key: raw.key, model: typeof raw.model === "string" ? raw.model : "" }, remembered };
      }
    } catch {}
  }
  return { key: null, remembered: false };
}

export function storeOwnKey(key: OwnKey | null, remember: boolean) {
  try {
    sessionStorage.removeItem(KEY);
    localStorage.removeItem(KEY);
    if (key) (remember ? localStorage : sessionStorage).setItem(KEY, JSON.stringify(key));
  } catch {}
}

// --- Theme ------------------------------------------------------------------------

export type Theme = "system" | "light" | "dark";

export function loadTheme(): Theme {
  const theme = read(local, THEME);
  return theme === "light" || theme === "dark" ? theme : "system";
}

export function storeTheme(theme: Theme) {
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  try {
    if (theme === "system") localStorage.removeItem(THEME);
    else localStorage.setItem(THEME, theme);
  } catch {}
}
