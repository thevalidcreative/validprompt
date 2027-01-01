"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { runAssist } from "@/lib/ai/client";
import { AssistError, MAX_ANSWERS, MAX_INPUT, parseAnswer, type Mode } from "@/lib/ai/protocol";
import {
  emptyDraft, exportLibrary, folders, hasUnsavedChanges, mergeLibrary, openPrompt, readLibrary, savePrompt,
  type Draft, type SavedPrompt,
} from "@/lib/library";
import { checkPrompt, type Finding } from "@/lib/prompt/check";
import { compile, formatsFor, type FormatId } from "@/lib/prompt/compile";
import { splitPrompt } from "@/lib/prompt/parse";
import { applyAnswers, standardQuestions, type Question } from "@/lib/prompt/questions";
import { emptySections, isEmpty, MAX_SECTION, TARGETS, TARGET_IDS, type SectionId, type Sections, type TargetId } from "@/lib/prompt/sections";
import { starterSections } from "@/lib/prompt/starters";
import { findVariables } from "@/lib/prompt/variables";
import { decodeShare, type SharedPrompt } from "@/lib/share";
import { loadDraft, loadLibrary, loadOwnKey, loadTheme, storeDraft, storeLibrary, storeOwnKey, storeTheme, useLibrary } from "@/lib/storage";
import { ProposalBox, QuestionsBox, StartBox, type Proposal, type StartKind } from "./Assist";
import { CompareDialog } from "./Compare";
import { SettingsDialog, SharedDialog, ShareDialog, ShortcutsDialog } from "./dialogs";
import { LibraryPanel } from "./LibraryPanel";
import { CheckPanel, CopyPanel, VersionsPanel } from "./SidePanel";
import { copyText, download, GrowingText, Icon, Logo, type IconName } from "./ui";

type View = "library" | "write" | "check" | "copy" | "versions";
type SideTab = "check" | "copy" | "versions";
type SiteStatus = "loading" | "unreachable" | { ai: boolean; sample: boolean; dailyLimit: number };
type Open = null | { kind: "settings" | "share" | "shortcuts" } | { kind: "compare"; from: string | null } | { kind: "shared"; shared: SharedPrompt | "broken" };
interface Toast { text: string; undo?: () => void }
interface Ask { questions: Question[]; answers: string[]; fromAi: boolean; input: string }

const NAV: [View, string, IconName][] = [
  ["library", "Library", "library"], ["write", "Write", "write"], ["check", "Check", "check"], ["copy", "Copy", "copy"], ["versions", "Versions", "versions"],
];
const SAVE_FAILED = "Your browser could not save this. Its storage may be full or turned off. Export your library to keep a copy.";

export default function Workspace() {
  const library = useLibrary();
  const [draft, setDraft] = useState<Draft>(loadDraft);
  const [view, setView] = useState<View>("write");
  const [side, setSide] = useState<SideTab>("check");
  const [libraryTab, setLibraryTab] = useState<"mine" | "starters">(() => (loadLibrary().length ? "mine" : "starters"));
  const [open, setOpen] = useState<Open>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [format, setFormat] = useState<FormatId>("markdown");
  const [theme, setTheme] = useState(loadTheme);
  const [own, setOwn] = useState(loadOwnKey);
  const [site, setSite] = useState<SiteStatus>("loading");
  const [left, setLeft] = useState<number | null>(null);

  const [startKind, setStartKind] = useState<StartKind>("idea");
  const [startText, setStartText] = useState("");
  const [ask, setAsk] = useState<Ask | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const running = useRef<AbortController | null>(null);
  const retry = useRef<() => void>(() => {});

  const searchRef = useRef<HTMLInputElement>(null);
  const writeRef = useRef<HTMLDivElement>(null);
  const [mod] = useState(() => (/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl"));

  const findings = useMemo(() => checkPrompt(draft), [draft]);
  const variables = useMemo(() => findVariables(draft.sections), [draft.sections]);
  const saved = library.find((p) => p.id === draft.docId);
  const unsaved = hasUnsavedChanges(library, draft);
  const blank = isEmpty(draft.sections);
  const info = TARGETS[draft.target];
  const ownKey = own.key;
  const siteHasAi = typeof site === "object" && site.ai;
  const hasAi = Boolean(ownKey) || siteHasAi;
  const busy = proposal?.status === "running";

  // --- Draft -------------------------------------------------------------------

  const edit = (change: Partial<Draft>) => setDraft((d) => ({ ...d, ...change }));
  const setSection = (id: SectionId, text: string) => setDraft((d) => ({ ...d, sections: { ...d.sections, [id]: text } }));

  useEffect(() => {
    // Waiting for a pause keeps typing smooth in very long prompts.
    const store = () => storeDraft(draft);
    const timer = setTimeout(store, 250);
    window.addEventListener("pagehide", store);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pagehide", store);
    };
  }, [draft]);

  const closeAssist = () => {
    running.current?.abort();
    running.current = null;
    setProposal(null);
    setAsk(null);
  };

  /** Replaces the editor's content. Unsaved work can always be brought back. */
  const replace = (next: Draft, message: string) => {
    const before = draft;
    closeAssist();
    setDraft(next);
    setStartText("");
    setView("write");
    writeRef.current?.scrollTo({ top: 0 });
    setToast(unsaved ? { text: `${message} Your unsaved text was replaced.`, undo: () => setDraft(before) } : message ? { text: message } : null);
  };

  const save = () => {
    if (blank) return setToast({ text: "Write something first, then save it." });
    const result = savePrompt(loadLibrary(), draft);
    if (!storeLibrary(result.library)) return setToast({ text: SAVE_FAILED });
    setDraft(result.draft);
    setLibraryTab("mine");
    setToast({ text: result.created ? "Saved to your library." : result.newVersion ? "Saved as a new version." : "Saved." });
  };

  const removePrompt = (prompt: SavedPrompt) => {
    if (!storeLibrary(loadLibrary().filter((p) => p.id !== prompt.id))) return setToast({ text: SAVE_FAILED });
    setToast({
      text: `Deleted “${prompt.title}”.`,
      undo: () => { if (!storeLibrary([prompt, ...loadLibrary().filter((p) => p.id !== prompt.id)])) setToast({ text: SAVE_FAILED }); },
    });
  };

  const importFile = async (file: File) => {
    try {
      const { prompts, skipped } = readLibrary(await file.text());
      const result = mergeLibrary(loadLibrary(), prompts);
      if (!storeLibrary(result.library)) return setToast({ text: SAVE_FAILED });
      const parts = [`Imported ${result.added} ${result.added === 1 ? "prompt" : "prompts"}.`];
      if (result.unchanged) parts.push(`${result.unchanged} already here.`);
      if (skipped) parts.push(`${skipped} could not be read.`);
      setToast({ text: parts.join(" ") });
    } catch {
      setToast({ text: "That file is not a ValidPrompt library. Choose a .json file made with Export." });
    }
  };

  const afterCopy = (ok: boolean) => setToast({ text: ok ? "Copied." : "Your browser blocked copying. Select the text and copy it yourself." });
  const copyNow = async () => {
    const text = compile(draft, formatsFor(draft.target).includes(format) ? format : "markdown");
    if (!text) return setToast({ text: "There is nothing to copy yet." });
    afterCopy(await copyText(text));
  };

  const show = (finding: Finding) => {
    setView("write");
    // The editor may have been hidden on a small screen until now.
    requestAnimationFrame(() => {
      const field = document.getElementById(`section-${finding.section}`) as HTMLTextAreaElement | null;
      if (!field) return;
      field.focus({ preventScroll: true });
      if (finding.start !== undefined) field.setSelectionRange(finding.start, finding.end!);
      field.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
  };

  // --- AI ------------------------------------------------------------------------

  const run = async (mode: Mode, input: string, before: Sections, answers = "") => {
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    retry.current = () => run(mode, input, before, answers);
    const target = draft.target;
    const base: Proposal = { mode, target, status: "running", before, after: emptySections(), changes: [], sample: !ownKey && typeof site === "object" && site.sample };
    setProposal(base);

    let text = "";
    let status: Proposal["status"] = "done";
    try {
      if (input.length > MAX_INPUT || answers.length > MAX_ANSWERS) throw new AssistError("too_long");
      const result = await runAssist({
        request: { mode, target, input, answers }, ownKey, signal: controller.signal,
        onText: (soFar) => {
          text = soFar;
          if (running.current === controller && mode !== "ask") setProposal({ ...base, after: parseAnswer(soFar).sections });
        },
      });
      if (result.left !== undefined) setLeft(result.left);
    } catch (error) {
      status = controller.signal.aborted ? "stopped" : error instanceof AssistError ? error.code : "provider";
      if (status === "visitor_limit") setLeft(0);
    }
    // Another request or a different prompt has taken over.
    if (running.current !== controller) return;
    running.current = null;

    const answer = parseAnswer(text);
    if (mode === "ask") {
      if (status === "stopped") return setProposal(null);
      if (status === "done") {
        setProposal(null);
        const fromAi = answer.questions.length > 0;
        const questions = fromAi ? answer.questions : standardQuestions(target);
        return setAsk({ questions, answers: questions.map(() => ""), fromAi, input });
      }
      return setProposal({ ...base, status });
    }
    if (status === "stopped" && isEmpty(answer.sections)) return setProposal(null);
    if (status === "done" && isEmpty(answer.sections)) status = "provider";
    setProposal({ ...base, status, after: answer.sections, changes: answer.changes });
  };

  const acceptProposal = () => {
    if (!proposal) return;
    const before = draft;
    closeAssist();
    setStartText("");
    setDraft({ ...draft, target: proposal.target, sections: proposal.after });
    setToast({ text: "The suggestion is in the editor. Save to keep it.", undo: () => setDraft(before) });
  };

  const startManual = () => {
    const text = startText.trim();
    if (startKind === "existing") {
      edit({ sections: splitPrompt(text) });
      setStartText("");
      return;
    }
    edit({ sections: { ...emptySections(), task: text } });
    setStartText("");
    askStandard(text);
  };
  const askStandard = (input: string) => {
    const questions = standardQuestions(draft.target);
    setAsk({ questions, answers: questions.map(() => ""), fromAi: false, input });
  };
  const currentText = () => compile({ target: draft.target, sections: draft.sections }, "markdown");

  const mainAction = () => {
    if (busy || ask || proposal) return;
    if (!blank) return hasAi ? void run("improve", currentText(), draft.sections) : undefined;
    if (!startText.trim()) return;
    if (!hasAi) return startManual();
    if (startKind === "idea") void run("write", startText.trim(), emptySections());
    else void run("improve", startText.trim(), splitPrompt(startText));
  };

  // --- Page-wide effects --------------------------------------------------------------

  useEffect(() => {
    let current = true;
    fetch("/api/status")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((status: SiteStatus) => current && setSite(status))
      .catch(() => current && setSite("unreachable"));
    return () => { current = false; };
  }, []);

  const readLink = useCallback(async () => {
    const code = /^#p=(.+)$/.exec(location.hash)?.[1];
    if (!code) return;
    // Remove it from the address bar, so a reload does not open it again.
    history.replaceState(null, "", location.pathname + location.search);
    const shared = await decodeShare(code).catch(() => "broken" as const);
    setOpen({ kind: "shared", shared });
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address bar is outside React
    void readLink();
    window.addEventListener("hashchange", readLink);
    return () => window.removeEventListener("hashchange", readLink);
  }, [readLink]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]") || e.isComposing) return;
      const command = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;
      const alt = e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey;
      const action =
        command && e.key.toLowerCase() === "s" ? save
        : command && e.key === "Enter" ? mainAction
        : command && e.key === "/" ? () => setOpen({ kind: "shortcuts" })
        : command && e.key.toLowerCase() === "k" ? () => {
            setView("library");
            setLibraryTab("mine");
            requestAnimationFrame(() => searchRef.current?.focus());
          }
        : alt && e.code === "KeyC" ? copyNow
        : alt && e.code === "KeyN" ? () => replace(emptyDraft(draft.target), "")
        : null;
      if (!action) return;
      e.preventDefault();
      void action();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    // Messages with an Undo stay until they are used, closed or replaced.
    if (!toast || toast.undo) return;
    const timer = setTimeout(() => setToast(null), 6_000);
    return () => clearTimeout(timer);
  }, [toast]);

  // --- Text that depends on the AI's state ------------------------------------------------

  const settingsLink = (label: string) => <button type="button" className="link" onClick={() => setOpen({ kind: "settings" })}>{label}</button>;
  const aiNote: React.ReactNode =
    ownKey ? "Using your own key. Text goes from your browser straight to the provider."
    : site === "loading" ? "Checking whether AI is available…"
    : site === "unreachable" ? <>The site’s AI cannot be reached. Everything else works. {settingsLink("Use your own key")}</>
    : !site.ai ? <>This site has no AI connected. Everything else works. {settingsLink("Use your own key")}</>
    : site.sample ? "Test mode: AI answers are fixed sample text."
    : left === 0 ? <>No free AI requests left today. They reset at midnight UTC. {settingsLink("Use your own key")}</>
    : <>{left === null ? `${site.dailyLimit} free AI requests a day.` : `${left} free AI ${left === 1 ? "request" : "requests"} left today.`} Text you send goes through this site to its AI provider, so leave out anything confidential.</>;
  const siteAiSummary =
    site === "loading" ? "Checking…" : site === "unreachable" ? "It cannot be reached right now."
    : !site.ai ? "No AI is connected to this site." : site.sample ? "Test mode: answers are fixed sample text." : `Available, with ${site.dailyLimit} requests a day for each visitor.`;

  const go = (next: View) => {
    setView(next);
    if (next !== "library" && next !== "write") setSide(next);
  };
  const markFor = (id: SectionId) => {
    const mine = findings.filter((f) => f.section === id);
    return mine.length ? { count: mine.length, fix: mine.some((f) => f.level === "fix") } : null;
  };

  return (
    <div className="flex h-dvh flex-col" data-view={view}>
      <header className="flex h-14 shrink-0 items-center gap-1 border-b border-line px-3 sm:px-4">
        <Logo />
        <div className="ml-auto flex items-center gap-1">
          <button type="button" className="btn btn-quiet max-sm:w-10 max-sm:px-0" onClick={() => replace(emptyDraft(draft.target), "")} aria-label="New prompt"><Icon name="plus" /><span className="max-sm:hidden">New</span></button>
          <button type="button" className="btn btn-quiet max-sm:w-10 max-sm:px-0" onClick={() => setOpen({ kind: "share" })} disabled={blank} aria-label="Share"><Icon name="share" /><span className="max-sm:hidden">Share</span></button>
          <button type="button" className="btn btn-quiet btn-icon max-lg:hidden" onClick={() => setOpen({ kind: "shortcuts" })} aria-label="Keyboard shortcuts"><Icon name="keyboard" /></button>
          <button type="button" className="btn btn-quiet btn-icon" onClick={() => setOpen({ kind: "settings" })} aria-label="Settings"><Icon name="gear" /></button>
          <button type="button" className="btn btn-main ml-1" onClick={save}><Icon name="save" />Save</button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside data-pane="library" aria-label="Library" className="flex min-h-0 w-full flex-col lg:w-64 lg:border-r lg:border-line xl:w-72">
          <LibraryPanel
            library={library} openId={draft.docId} searchRef={searchRef} tab={libraryTab} onTab={setLibraryTab}
            onOpen={(prompt) => (prompt.id === draft.docId ? setView("write") : replace(openPrompt(prompt), ""))}
            onDelete={removePrompt}
            onStarter={(starter) => replace({ ...emptyDraft(starter.target), title: starter.title, sections: starterSections(starter) }, "")}
            onExport={() => download(`validprompt-library-${new Date().toISOString().slice(0, 10)}.json`, exportLibrary(library), "application/json")}
            onImport={importFile}
          />
        </aside>

        <main data-pane="write" ref={writeRef} className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
          <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-5 sm:px-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <label className="min-w-0 flex-1">
                <span className="sr-only">Title</span>
                <input className="w-full border-b border-line bg-transparent pb-1 text-2xl font-semibold" placeholder="Untitled prompt" maxLength={120} value={draft.title} onChange={(e) => edit({ title: e.target.value })} />
              </label>
              <label className="sm:w-44">
                <span className="sr-only">Folder</span>
                <input className="w-full border-b border-line bg-transparent pb-1.5" list="folders" placeholder="Folder (optional)" maxLength={60} value={draft.folder} onChange={(e) => edit({ folder: e.target.value })} />
                <datalist id="folders">{folders(library).map((name) => <option key={name} value={name} />)}</datalist>
              </label>
            </div>

            <fieldset>
              <legend className="mb-1.5 text-sm text-muted">{info.about}{!blank && (unsaved ? ". Unsaved changes" : ". Saved")}</legend>
              <div className="flex overflow-hidden rounded-md border border-field bg-sheet">
                {TARGET_IDS.map((id: TargetId) => (
                  <label key={id} className={`relative flex min-h-10 min-w-0 flex-1 items-center justify-center border-r border-line px-1 font-semibold last:border-r-0 has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-pine ${draft.target === id ? "bg-ink text-paper" : "hover:bg-pine-wash"}`}>
                    <input type="radio" name="target" className="absolute opacity-0" disabled={busy} checked={draft.target === id} onChange={() => { edit({ target: id }); setAsk(null); }} />
                    {TARGETS[id].label}
                  </label>
                ))}
              </div>
            </fieldset>

            {proposal ? (
              <ProposalBox
                proposal={proposal} onUse={acceptProposal} onRetry={() => retry.current()} onSettings={() => setOpen({ kind: "settings" })}
                onStop={() => running.current?.abort()} onDiscard={() => setProposal(null)}
              />
            ) : ask ? (
              <QuestionsBox
                {...ask} target={draft.target} hasAi={hasAi}
                onAnswer={(i, value) => setAsk({ ...ask, answers: ask.questions.map((_, n) => (n === i ? value : ask.answers[n])) })}
                onAdd={() => {
                  const sections = blank ? { ...emptySections(), task: ask.input } : draft.sections;
                  edit({ sections: applyAnswers(sections, ask.questions, ask.answers) });
                  setAsk(null);
                  setStartText("");
                }}
                onWrite={() => {
                  const answers = ask.questions.flatMap((q, i) => (ask.answers[i]?.trim() ? [`${q.text} ${ask.answers[i].trim()}`] : [])).join("\n");
                  void run("write", ask.input, draft.sections, answers);
                }}
                onClose={() => {
                  if (blank) edit({ sections: { ...emptySections(), task: ask.input } });
                  setAsk(null);
                  setStartText("");
                }}
              />
            ) : blank ? (
              <StartBox
                kind={startKind} onKind={setStartKind} text={startText} onText={setStartText} hasAi={hasAi} busy={busy} aiNote={aiNote}
                onWrite={() => run("write", startText.trim(), emptySections())}
                onAsk={() => run("ask", startText.trim(), emptySections())}
                onImprove={() => run("improve", startText.trim(), splitPrompt(startText))}
                onManual={startManual}
              />
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                {hasAi && <button type="button" className="btn btn-main" onClick={() => run("improve", currentText(), draft.sections)}>Improve with AI</button>}
                <button type="button" className="btn" onClick={() => (hasAi ? run("ask", currentText(), draft.sections) : askStandard(currentText()))}>Ask me questions</button>
                <p className="min-w-56 flex-1 text-sm text-muted">{aiNote}</p>
              </div>
            )}

            <div className="divide-y divide-line rounded-lg border border-line bg-sheet">
              {info.order.map((id) => {
                const mark = markFor(id);
                return (
                  <div key={id} className="grid sm:grid-cols-[9.5rem_1fr]">
                    <div className="flex items-center justify-between gap-2 px-3 pt-3 sm:flex-col sm:px-4 sm:items-start sm:justify-start sm:border-r sm:border-line sm:pb-3">
                      <label htmlFor={`section-${id}`} className="font-semibold">{info.sections[id].label}</label>
                      {mark && (
                        <button type="button" onClick={() => go("check")} className={`rounded px-2 py-0.5 text-sm font-semibold max-sm:min-h-8 ${mark.fix ? "bg-fix-wash text-fix" : "bg-note-wash text-note"}`}>
                          {mark.count} {mark.count === 1 ? "note" : "notes"}
                        </button>
                      )}
                    </div>
                    <GrowingText
                      bare id={`section-${id}`} rows={id === "task" ? 3 : 2} maxLength={MAX_SECTION}
                      className="min-w-0 sm:min-h-20" placeholder={info.sections[id].hint}
                      value={draft.sections[id]} onValue={(text) => setSection(id, text)}
                    />
                  </div>
                );
              })}
            </div>

            <section aria-label="Variables">
              <h2 className="font-semibold">Variables</h2>
              {variables.length ? (
                <>
                  <p className="text-sm text-muted">Filled in when you copy. The template keeps the names.</p>
                  <div className="mt-3 grid gap-4 sm:grid-cols-2">
                    {variables.map((name) => (
                      <div key={name} className="min-w-0">
                        <label htmlFor={`var-${name}`} className="mb-1 block font-mono text-sm font-semibold">{name}</label>
                        <GrowingText id={`var-${name}`} maxLength={MAX_SECTION} value={Object.hasOwn(draft.values, name) ? draft.values[name] : ""} onValue={(value) => edit({ values: { ...draft.values, [name]: value } })} />
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-sm text-muted">To reuse a prompt, put the parts that change in double braces, like <code className="font-mono">{"{{client_name}}"}</code>. They appear here to fill in.</p>
              )}
            </section>
          </div>
        </main>

        <aside data-pane="side" aria-label="Check, copy and versions" className="flex min-h-0 w-full flex-col overflow-y-auto lg:w-80 lg:border-l lg:border-line xl:w-96">
          <div className="sticky top-0 z-10 flex bg-paper max-lg:hidden" role="group" aria-label="Panel">
            {(["check", "copy", "versions"] as const).map((id) => (
              <button key={id} type="button" aria-pressed={side === id} onClick={() => go(id)} className={`flex-1 border-b-2 py-2.5 font-semibold ${side === id ? "border-pine" : "border-line text-muted hover:text-ink"}`}>
                {{ check: findings.length ? `Check (${findings.length})` : "Check", copy: "Copy", versions: "Versions" }[id]}
              </button>
            ))}
          </div>
          {side === "check" && <CheckPanel findings={findings} draft={draft} onShow={show} />}
          {side === "copy" && <CopyPanel draft={draft} format={format} onFormat={setFormat} onCopied={afterCopy} />}
          {side === "versions" && (
            <VersionsPanel
              saved={saved} canCompare={library.length > 0}
              onCompare={(version) => setOpen({ kind: "compare", from: version.id })}
              onCompareAny={() => setOpen({ kind: "compare", from: null })}
              onRestore={(version) => replace({ ...draft, target: version.target, sections: version.sections }, "Restored. Save to keep it as the latest version.")}
            />
          )}
        </aside>
      </div>

      {/* Part of the layout, so a message never covers a button. */}
      {toast && (
        <div className="flex shrink-0 items-center gap-2 bg-ink py-1 pl-4 pr-1.5 text-paper">
          <p className="min-w-0 flex-1 py-1 lg:text-center">{toast.text}</p>
          {toast.undo && <button type="button" className="min-h-9 rounded px-3 font-semibold underline underline-offset-4 focus-visible:outline-paper" onClick={() => { toast.undo!(); setToast(null); }}>Undo</button>}
          <button type="button" className="grid size-9 shrink-0 place-items-center rounded focus-visible:outline-paper" aria-label="Dismiss" onClick={() => setToast(null)}><Icon name="close" size={16} /></button>
        </div>
      )}
      <p className="sr-only" role="status">{toast?.text}</p>

      <nav aria-label="Sections of the app" className="flex shrink-0 border-t border-line bg-sheet pb-[env(safe-area-inset-bottom)] lg:hidden">
        {NAV.map(([id, label, icon]) => (
          <button key={id} type="button" aria-current={view === id ? "page" : undefined} onClick={() => go(id)} className={`relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 border-t-2 text-xs font-semibold ${view === id ? "border-pine text-pine" : "border-transparent text-muted"}`}>
            <Icon name={icon} size={20} />
            {label}{id === "check" && findings.length > 0 && ` (${findings.length})`}
          </button>
        ))}
      </nav>

      {open?.kind === "settings" && (
        <SettingsDialog
          theme={theme} onTheme={(next) => { storeTheme(next); setTheme(next); }} siteAi={siteAiSummary} onClose={() => setOpen(null)}
          ownKey={ownKey} remembered={own.remembered} onKey={(key, remember) => { storeOwnKey(key, remember); setOwn({ key, remembered: Boolean(key) && remember }); }}
        />
      )}
      {open?.kind === "share" && <ShareDialog draft={draft} onClose={() => setOpen(null)} />}
      {open?.kind === "shortcuts" && <ShortcutsDialog mod={mod} onClose={() => setOpen(null)} />}
      {open?.kind === "compare" && <CompareDialog draft={draft} library={library} initial={open.from} onClose={() => setOpen(null)} />}
      {open?.kind === "shared" && (
        <SharedDialog
          shared={open.shared} onClose={() => setOpen(null)}
          onOpen={(shared) => { setOpen(null); replace({ ...emptyDraft(shared.target), title: shared.title, sections: shared.sections, values: shared.values }, ""); }}
        />
      )}
    </div>
  );
}
