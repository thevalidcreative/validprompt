"use client";

import { useMemo, useState } from "react";
import type { Draft, SavedPrompt } from "@/lib/library";
import { diffSections, type Piece } from "@/lib/prompt/diff";
import type { Sections, TargetId } from "@/lib/prompt/sections";
import { Dialog, formatTime } from "./ui";

function Side({ pieces, kind }: { pieces: Piece[]; kind: "before" | "after" }) {
  const Tag = kind === "before" ? "del" : "ins";
  const text = pieces.map((p) => p.text).join("");
  return (
    <div className="prompt-text min-w-0 whitespace-pre-wrap rounded-md border border-line bg-sheet p-3 [overflow-wrap:anywhere]">
      {text.trim() ? pieces.map((p, i) => (p.changed ? <Tag key={i}>{p.text}</Tag> : <span key={i}>{p.text}</span>)) : <span className="text-muted">Empty</span>}
    </div>
  );
}

export function DiffView({ before, after, target, names }: { before: Sections; after: Sections; target: TargetId; names: [string, string] }) {
  const sections = useMemo(() => diffSections(before, after, target), [before, after, target]);
  if (!sections.length) return <p className="text-muted">Both are empty.</p>;
  return (
    <div className="space-y-5">
      {sections.every((s) => s.same) && <p>These two are identical.</p>}
      {sections.map((s) => (
        <section key={s.id} aria-label={s.label}>
          <h3 className="mb-1.5 font-semibold">{s.label}{s.same && <span className="font-normal text-muted">, no change</span>}</h3>
          {s.same ? <Side pieces={s.after} kind="after" /> : (
            <div className="grid gap-3 md:grid-cols-2">
              <div className="min-w-0"><p className="mb-1 text-sm text-muted">{names[0]}</p><Side pieces={s.before} kind="before" /></div>
              <div className="min-w-0"><p className="mb-1 text-sm text-muted">{names[1]}</p><Side pieces={s.after} kind="after" /></div>
            </div>
          )}
        </section>
      ))}
    </div>
  );
}

interface Option {
  id: string;
  label: string;
  target: TargetId;
  sections: Sections;
}

export const EDITOR = "editor";

export function CompareDialog({ draft, library, initial, onClose }: { draft: Draft; library: SavedPrompt[]; initial: string | null; onClose: () => void }) {
  const open = library.find((p) => p.id === draft.docId);
  const groups: { label: string; options: Option[] }[] = [
    { label: "Editor", options: [{ id: EDITOR, label: "What is in the editor now", target: draft.target, sections: draft.sections }] },
    { label: "Versions of this prompt", options: (open?.versions ?? []).map((v, i, all) => ({ id: v.id, label: `${i === 0 ? "Latest save" : `Version ${all.length - i}`}, ${formatTime(v.at)}`, target: v.target, sections: v.sections })) },
    { label: "Other saved prompts", options: library.filter((p) => p !== open).map((p) => ({ id: p.id, label: p.title, target: p.versions[0].target, sections: p.versions[0].sections })) },
  ].filter((g) => g.options.length);
  const all = groups.flatMap((g) => g.options);

  const [left, setLeft] = useState(initial ?? all[1]?.id ?? EDITOR);
  const [right, setRight] = useState(EDITOR);
  const find = (id: string) => all.find((o) => o.id === id) ?? all[0];
  const a = find(left);
  const b = find(right);

  const picker = (label: string, value: string, set: (id: string) => void) => (
    <label className="min-w-0 flex-1">
      <span className="mb-1 block font-semibold">{label}</span>
      <select className="field" value={value} onChange={(e) => set(e.target.value)}>
        {groups.map((g) => (
          <optgroup key={g.label} label={g.label}>
            {g.options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </optgroup>
        ))}
      </select>
    </label>
  );

  return (
    <Dialog title="Compare two versions" onClose={onClose} wide>
      <div className="mb-5 flex flex-col gap-3 sm:flex-row">
        {picker("Before", a.id, setLeft)}
        {picker("After", b.id, setRight)}
      </div>
      <DiffView before={a.sections} after={b.sections} target={b.target} names={["Before", "After"]} />
    </Dialog>
  );
}
