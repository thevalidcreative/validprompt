"use client";

import type { Draft, SavedPrompt, Version } from "@/lib/library";
import type { Finding } from "@/lib/prompt/check";
import { compile, FORMATS, formatsFor, type FormatId } from "@/lib/prompt/compile";
import { isEmpty, TARGETS } from "@/lib/prompt/sections";
import { copyText, download, formatTime } from "./ui";

export function CheckPanel({ findings, draft, onShow }: { findings: Finding[]; draft: Draft; onShow: (finding: Finding) => void }) {
  const fixes = findings.filter((f) => f.level === "fix").length;
  const empty = isEmpty(draft.sections);
  const labels = TARGETS[draft.target].sections;
  return (
    <div className="p-4">
      <h2 className="text-lg font-semibold">
        {empty ? "Prompt check" : !findings.length ? "Nothing to flag" : [fixes && `${fixes} to fix`, findings.length - fixes && `${findings.length - fixes} to consider`].filter(Boolean).join(", ")}
      </h2>
      <p className="mt-1 text-sm text-muted">
        {empty
          ? "As you write, this finds vague words, conflicts and missing details. It runs on your device and uses no AI."
          : !findings.length
            ? "The check found no vague words, conflicts or gaps. It cannot tell whether your facts are right."
            : "Choose one to see it in the text. These are fixed rules, so skip any that do not fit."}
      </p>
      <ul className="mt-4 space-y-2.5">
        {findings.map((f, i) => (
          <li key={`${f.rule}-${f.section}-${f.start ?? ""}-${i}`}>
            <button type="button" onClick={() => onShow(f)} className={`w-full rounded-md p-3 text-left ${f.level === "fix" ? "bg-fix-wash" : "bg-note-wash"}`}>
              <span className={`block text-sm font-semibold ${f.level === "fix" ? "text-fix" : "text-note"}`}>
                {f.level === "fix" ? "Fix" : "Consider"} in {labels[f.section].label}
              </span>
              <span className="mt-0.5 block font-medium">{f.message}</span>
              <span className="mt-0.5 block text-sm">{f.advice}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface CopyProps {
  draft: Draft;
  format: FormatId;
  onFormat: (format: FormatId) => void;
  onCopied: (ok: boolean) => void;
}

export function CopyPanel({ draft, format, onFormat, onCopied }: CopyProps) {
  const allowed = formatsFor(draft.target);
  const shown = allowed.includes(format) ? format : "markdown";
  const text = compile(draft, shown);
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const saveFile = () => {
    const [ext, type] = shown === "json" ? ["json", "application/json"] : shown === "xml" ? ["xml.txt", "text/plain"] : shown === "markdown" ? ["md", "text/markdown"] : shown.endsWith("-js") ? ["mjs", "text/javascript"] : shown.endsWith("-python") ? ["py", "text/plain"] : shown.endsWith("-curl") ? ["sh", "text/plain"] : ["txt", "text/plain"];
    const name = (draft.title || "prompt").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "prompt";
    download(`${name}.${ext}`, text, type);
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col p-4">
      <label htmlFor="format" className="text-lg font-semibold">Copy as</label>
      <select id="format" className="field mt-2" value={shown} onChange={(e) => onFormat(e.target.value as FormatId)}>
        {allowed.map((id) => <option key={id} value={id}>{FORMATS[id]}</option>)}
      </select>
      {text ? (
        <>
          <div className="mt-3 flex gap-2">
            <button type="button" className="btn btn-main flex-1" onClick={async () => onCopied(await copyText(text))}>Copy prompt</button>
            <button type="button" className="btn" onClick={saveFile}>Save file</button>
          </div>
          <p className="mt-3 text-sm text-muted">{words.toLocaleString()} words, {text.length.toLocaleString()} characters</p>
          <pre tabIndex={0} aria-label="Finished prompt" className="prompt-text mt-2 min-h-40 flex-1 overflow-auto whitespace-pre-wrap rounded-md border border-line bg-sheet p-3 [overflow-wrap:anywhere]">{text}</pre>
        </>
      ) : (
        <p className="mt-4 text-muted">Your finished prompt appears here once you write something.</p>
      )}
    </div>
  );
}

interface VersionsProps {
  saved: SavedPrompt | undefined;
  onCompare: (version: Version) => void;
  onRestore: (version: Version) => void;
  onCompareAny: () => void;
  canCompare: boolean;
}

export function VersionsPanel({ saved, onCompare, onRestore, onCompareAny, canCompare }: VersionsProps) {
  return (
    <div className="p-4">
      <h2 className="text-lg font-semibold">Versions</h2>
      <p className="mt-1 text-sm text-muted">
        {saved ? "Each time you save changed text, the older text is kept here. The newest 50 are kept." : "Save this prompt to start keeping its versions."}
      </p>
      {canCompare && <button type="button" className="btn mt-3" onClick={onCompareAny}>Compare any two prompts</button>}
      {saved && (
        <ol className="mt-4 space-y-3">
          {saved.versions.map((version, i) => (
            <li key={version.id} className="border-l-2 border-line pl-3">
              <p className="font-semibold">{i === 0 ? "Latest save" : `Version ${saved.versions.length - i}`}</p>
              <p className="text-sm text-muted">{formatTime(version.at)}</p>
              <p className="line-clamp-2 text-sm">{version.sections.task || "No task text"}</p>
              <div className="mt-1.5 flex gap-4 text-sm">
                <button type="button" className="link min-h-8" onClick={() => onCompare(version)}>Compare with editor</button>
                <button type="button" className="link min-h-8" onClick={() => onRestore(version)}>Restore</button>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
