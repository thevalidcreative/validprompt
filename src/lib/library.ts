import { emptySections, isTarget, readSections, sameSections, type Sections, type TargetId } from "./prompt/sections";
import { readValues, type Values } from "./prompt/variables";

export interface Draft {
  /** Set when the draft belongs to a saved prompt. */
  docId: string | null;
  title: string;
  folder: string;
  target: TargetId;
  sections: Sections;
  values: Values;
}

export interface Version {
  id: string;
  at: number;
  target: TargetId;
  sections: Sections;
}

export interface SavedPrompt {
  id: string;
  title: string;
  folder: string;
  createdAt: number;
  updatedAt: number;
  values: Values;
  /** Newest first. The first entry is the current text. */
  versions: Version[];
}

export const MAX_VERSIONS = 50;
export const MAX_PROMPTS = 2_000;
const EXPORT_KIND = "validprompt-library";

export const newId = () => crypto.randomUUID();

export function emptyDraft(target: TargetId = "text"): Draft {
  return { docId: null, title: "", folder: "", target, sections: emptySections(), values: {} };
}

export function suggestTitle(draft: Draft): string {
  const words = draft.sections.task.trim().split(/\s+/).slice(0, 7).join(" ").replace(/[.,:;]+$/, "");
  return words.slice(0, 60) || "Untitled prompt";
}

export function savePrompt(
  library: SavedPrompt[],
  draft: Draft,
  now = Date.now(),
): { library: SavedPrompt[]; draft: Draft; created: boolean; newVersion: boolean } {
  const title = draft.title.trim() || suggestTitle(draft);
  const folder = draft.folder.trim();
  const version: Version = { id: newId(), at: now, target: draft.target, sections: draft.sections };
  const existing = library.find((p) => p.id === draft.docId);

  if (!existing) {
    const prompt: SavedPrompt = {
      id: newId(), title, folder, createdAt: now, updatedAt: now, values: draft.values, versions: [version],
    };
    return { library: [prompt, ...library], draft: { ...draft, docId: prompt.id, title, folder }, created: true, newVersion: true };
  }

  const latest = existing.versions[0];
  const newVersion = latest.target !== draft.target || !sameSections(latest.sections, draft.sections);
  const updated: SavedPrompt = {
    ...existing, title, folder, updatedAt: now, values: draft.values,
    versions: newVersion ? [version, ...existing.versions].slice(0, MAX_VERSIONS) : existing.versions,
  };
  return {
    library: [updated, ...library.filter((p) => p.id !== updated.id)],
    draft: { ...draft, title, folder }, created: false, newVersion,
  };
}

export function openPrompt(prompt: SavedPrompt): Draft {
  const { target, sections } = prompt.versions[0];
  return { docId: prompt.id, title: prompt.title, folder: prompt.folder, target, sections, values: prompt.values };
}

export function hasUnsavedChanges(library: SavedPrompt[], draft: Draft): boolean {
  const saved = library.find((p) => p.id === draft.docId);
  if (!saved) return Object.values(draft.sections).some((text) => text.trim());
  const now = openPrompt(saved);
  return (
    now.target !== draft.target || now.title !== draft.title || now.folder !== draft.folder ||
    !sameSections(now.sections, draft.sections) || JSON.stringify(now.values) !== JSON.stringify(draft.values)
  );
}

export function folders(library: SavedPrompt[]): string[] {
  return [...new Set(library.map((p) => p.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

/** Every word must appear somewhere in the title, folder or text. */
export function searchLibrary(library: SavedPrompt[], query: string, folder: string | null): SavedPrompt[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return library.filter((p) => {
    if (folder !== null && p.folder !== folder) return false;
    if (!words.length) return true;
    const text = [p.title, p.folder, ...Object.values(p.versions[0].sections)].join("\n").toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

export function exportLibrary(library: SavedPrompt[], now = new Date()): string {
  return JSON.stringify({ kind: EXPORT_KIND, version: 1, exportedAt: now.toISOString(), prompts: library }, null, 2);
}

const readTime = (value: unknown, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;

function readPrompt(value: unknown, now: number): SavedPrompt | null {
  if (typeof value !== "object" || value === null) return null;
  const raw = value as Record<string, unknown>;
  if (!Array.isArray(raw.versions)) return null;
  const versions = raw.versions.slice(0, MAX_VERSIONS).flatMap((v: unknown): Version[] => {
    if (typeof v !== "object" || v === null) return [];
    const entry = v as Record<string, unknown>;
    if (!isTarget(entry.target)) return [];
    return [{
      id: typeof entry.id === "string" && entry.id ? entry.id.slice(0, 64) : newId(),
      at: readTime(entry.at, now), target: entry.target, sections: readSections(entry.sections),
    }];
  });
  if (!versions.length) return null;
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id.slice(0, 64) : newId(),
    title: (typeof raw.title === "string" && raw.title.trim().slice(0, 120)) || "Untitled prompt",
    folder: typeof raw.folder === "string" ? raw.folder.trim().slice(0, 60) : "",
    createdAt: readTime(raw.createdAt, now),
    updatedAt: readTime(raw.updatedAt, now),
    values: readValues(raw.values),
    versions,
  };
}

/** Reads stored or imported data. Damaged entries are skipped and counted. */
export function readLibrary(json: string): { prompts: SavedPrompt[]; skipped: number } {
  const data: unknown = JSON.parse(json);
  const list =
    Array.isArray(data) ? data
    : typeof data === "object" && data !== null && (data as { kind?: unknown }).kind === EXPORT_KIND
      ? (data as { prompts?: unknown }).prompts
      : null;
  if (!Array.isArray(list)) throw new Error("This is not a ValidPrompt library file.");
  const now = Date.now();
  const prompts = list.slice(0, MAX_PROMPTS).flatMap((entry) => readPrompt(entry, now) ?? []);
  return { prompts, skipped: list.length - prompts.length };
}

/** Importing never overwrites: a prompt already here with different text is added as a copy. */
export function mergeLibrary(current: SavedPrompt[], incoming: SavedPrompt[]) {
  const byId = new Map(current.map((p) => [p.id, p]));
  const added: SavedPrompt[] = [];
  let unchanged = 0;
  for (const prompt of incoming) {
    const mine = byId.get(prompt.id);
    if (mine && JSON.stringify(mine) === JSON.stringify(prompt)) {
      unchanged++;
      continue;
    }
    const entry = mine ? { ...prompt, id: newId(), title: `${prompt.title} (imported)` } : prompt;
    byId.set(entry.id, entry);
    added.push(entry);
  }
  return { library: [...added, ...current], added: added.length, unchanged };
}
