import { describe, expect, it } from "vitest";
import {
  emptyDraft, exportLibrary, folders, hasUnsavedChanges, MAX_VERSIONS, mergeLibrary, openPrompt,
  readLibrary, savePrompt, searchLibrary,
} from "@/lib/library";
import { emptySections } from "@/lib/prompt/sections";
import { decodeShare, encodeShare, pickShared } from "@/lib/share";

const draft = (task: string, extra = {}) => ({ ...emptyDraft(), sections: { ...emptySections(), task }, ...extra });

describe("library", () => {
  it("adds a version only when the text changes", () => {
    const first = savePrompt([], draft("Write one thing."), 1);
    expect(first).toMatchObject({ created: true, draft: { title: "Write one thing" } });
    const renamed = savePrompt(first.library, { ...first.draft, title: "New name" }, 2);
    expect(renamed.newVersion).toBe(false);
    expect(renamed.library[0].versions).toHaveLength(1);
    const edited = savePrompt(renamed.library, { ...renamed.draft, sections: { ...emptySections(), task: "Two" } }, 3);
    expect(edited.library[0].versions.map((v) => v.sections.task)).toEqual(["Two", "Write one thing."]);
    expect(hasUnsavedChanges(edited.library, edited.draft)).toBe(false);
    expect(hasUnsavedChanges(edited.library, { ...edited.draft, folder: "x" })).toBe(true);
  });

  it("caps history", () => {
    let state = savePrompt([], draft("0"));
    for (let i = 1; i < MAX_VERSIONS + 5; i++) state = savePrompt(state.library, { ...state.draft, sections: { ...emptySections(), task: String(i) } });
    expect(state.library[0].versions).toHaveLength(MAX_VERSIONS);
  });

  it("searches text and folders", () => {
    const a = savePrompt([], draft("Write about rain", { folder: "Blog" })).library;
    const all = savePrompt(a, draft("Fix login", { folder: "Work" })).library;
    expect(folders(all)).toEqual(["Blog", "Work"]);
    expect(searchLibrary(all, "RAIN write", null)).toHaveLength(1);
    expect(searchLibrary(all, "", "Work")).toHaveLength(1);
    expect(searchLibrary(all, "rain", "Work")).toHaveLength(0);
  });

  it("imports its own export without duplicates, and never overwrites", () => {
    const { library } = savePrompt([], draft("Write one thing."));
    const again = mergeLibrary(library, readLibrary(exportLibrary(library)).prompts);
    expect(again).toMatchObject({ added: 0, unchanged: 1 });
    const changed = savePrompt(library, { ...openPrompt(library[0]), title: "Mine" }).library;
    const merged = mergeLibrary(changed, library);
    expect(merged.library.map((p) => p.title)).toEqual(["Write one thing (imported)", "Mine"]);
    expect(new Set(merged.library.map((p) => p.id)).size).toBe(2);
  });

  it("rejects other files and skips damaged entries", () => {
    expect(() => readLibrary("{}")).toThrow();
    expect(() => readLibrary("nope")).toThrow();
    expect(readLibrary(JSON.stringify([null, { versions: [] }, { versions: [{ target: "text", sections: { task: 5 } }] }]))).toMatchObject({
      skipped: 2, prompts: [{ title: "Untitled prompt" }],
    });
  });
});

describe("share links", () => {
  const source = { title: "Secret client", target: "text" as const, sections: { ...emptySections(), task: "Write ü 🙂", context: "Private" }, values: { a: "b" } };

  it("carry only what was ticked", async () => {
    const picked = pickShared(source, { sections: ["task"], title: false, values: false });
    const opened = await decodeShare(await encodeShare(picked));
    expect(opened).toEqual({ title: "", target: "text", sections: { ...emptySections(), task: "Write ü 🙂" }, values: {} });
  });
  it("carry everything when asked", async () => {
    expect(await decodeShare(await encodeShare(source))).toEqual(source);
  });
  it("refuse broken and oversized links", async () => {
    await expect(decodeShare("")).rejects.toThrow();
    await expect(decodeShare("!!!")).rejects.toThrow();
    await expect(decodeShare("AAAA")).rejects.toThrow();
    const bomb = await encodeShare({ ...source, sections: { ...emptySections(), task: "a".repeat(5_000_000) } });
    await expect(decodeShare(bomb)).rejects.toThrow("bad link");
  });
});
