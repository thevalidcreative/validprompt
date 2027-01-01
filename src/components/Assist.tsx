"use client";

import { ERROR_TEXT, MAX_INPUT, type Change, type ErrorCode } from "@/lib/ai/protocol";
import type { Question } from "@/lib/prompt/questions";
import { isEmpty, TARGETS, type Sections, type TargetId } from "@/lib/prompt/sections";
import { DiffView } from "./Compare";
import { GrowingText } from "./ui";

// --- Start box --------------------------------------------------------------------

export type StartKind = "idea" | "existing";

interface StartProps {
  kind: StartKind;
  onKind: (kind: StartKind) => void;
  text: string;
  onText: (text: string) => void;
  hasAi: boolean;
  busy: boolean;
  aiNote: React.ReactNode;
  onWrite: () => void;
  onAsk: () => void;
  onImprove: () => void;
  onManual: () => void;
}

export function StartBox({ kind, onKind, text, onText, hasAi, busy, aiNote, onWrite, onAsk, onImprove, onManual }: StartProps) {
  const ready = Boolean(text.trim()) && !busy;
  const tooLong = text.length > MAX_INPUT;
  const main = (on: boolean) => `btn ${on ? "btn-main" : ""}`;
  return (
    <section aria-label="Start a prompt" className="rounded-lg border border-line bg-sheet p-4 sm:p-5">
      <div className="flex flex-wrap gap-x-5" role="radiogroup" aria-label="Starting point">
        {(["idea", "existing"] as const).map((id) => (
          <label key={id} className="flex min-h-10 items-center gap-2 font-semibold">
            <input type="radio" name="start" checked={kind === id} onChange={() => onKind(id)} />
            {id === "idea" ? "I have an idea" : "I have a prompt already"}
          </label>
        ))}
      </div>
      <GrowingText
        className="mt-2" rows={3} value={text} onValue={onText} maxLength={100_000} id="start-text"
        aria-label={kind === "idea" ? "Your idea" : "Your existing prompt"}
        placeholder={kind === "idea" ? "A reminder email for clients with unpaid invoices, friendly but firm" : "Paste the prompt you want to improve or organise"}
      />
      {tooLong && hasAi && <p className="mt-2 text-sm text-fix">The AI accepts up to {MAX_INPUT.toLocaleString()} characters. You have {text.length.toLocaleString()}. You can still split it into sections without AI.</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {kind === "idea" ? (
          <>
            {hasAi && <button type="button" className="btn btn-main" disabled={!ready || tooLong} onClick={onWrite}>Write it with AI</button>}
            {hasAi && <button type="button" className="btn" disabled={!ready || tooLong} onClick={onAsk}>Ask me questions first</button>}
            <button type="button" className={main(!hasAi)} disabled={!ready} onClick={onManual}>{hasAi ? "Start without AI" : "Start with questions"}</button>
          </>
        ) : (
          <>
            {hasAi && <button type="button" className="btn btn-main" disabled={!ready || tooLong} onClick={onImprove}>Improve it with AI</button>}
            <button type="button" className={main(!hasAi)} disabled={!ready} onClick={onManual}>Split into sections</button>
          </>
        )}
      </div>
      <p className="mt-3 text-sm text-muted">{aiNote}</p>
    </section>
  );
}

// --- Questions ------------------------------------------------------------------------

interface QuestionsProps {
  questions: Question[];
  fromAi: boolean;
  answers: string[];
  onAnswer: (index: number, value: string) => void;
  target: TargetId;
  hasAi: boolean;
  onAdd: () => void;
  onWrite: () => void;
  onClose: () => void;
}

export function QuestionsBox({ questions, fromAi, answers, onAnswer, target, hasAi, onAdd, onWrite, onClose }: QuestionsProps) {
  const any = answers.some((a) => a.trim());
  return (
    <section aria-label="Questions" className="rounded-lg border border-line bg-sheet p-4 sm:p-5">
      <h2 className="text-lg font-semibold">A few questions</h2>
      <p className="mt-1 text-sm text-muted">{fromAi ? "Written by AI for your idea." : `Standard questions for ${TARGETS[target].label.toLowerCase()} prompts.`} Skip any that do not matter.</p>
      <div className="mt-4 space-y-4">
        {questions.map((question, i) => (
          <div key={`${i}-${question.text}`}>
            <label htmlFor={`q-${i}`} className="mb-1 block font-medium">{question.text}</label>
            <GrowingText id={`q-${i}`} value={answers[i] ?? ""} maxLength={500} onValue={(value) => onAnswer(i, value)} />
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {hasAi && <button type="button" className="btn btn-main" onClick={onWrite}>Write it with AI</button>}
        <button type="button" className={`btn ${hasAi ? "" : "btn-main"}`} disabled={!any} onClick={onAdd}>Add answers to my sections</button>
        <button type="button" className="btn btn-quiet" onClick={onClose}>Skip the questions</button>
      </div>
    </section>
  );
}

// --- AI answer --------------------------------------------------------------------------

export interface Proposal {
  mode: "write" | "improve" | "ask";
  target: TargetId;
  status: "running" | "done" | "stopped" | ErrorCode;
  before: Sections;
  after: Sections;
  changes: Change[];
  sample: boolean;
}

interface ProposalProps {
  proposal: Proposal;
  onStop: () => void;
  onUse: () => void;
  onRetry: () => void;
  onDiscard: () => void;
  onSettings: () => void;
}

const NEEDS_KEY: ErrorCode[] = ["no_ai", "visitor_limit", "site_limit", "limiter_down", "key", "model"];

export function ProposalBox({ proposal, onStop, onUse, onRetry, onDiscard, onSettings }: ProposalProps) {
  const { status, mode, after, before, target, changes, sample } = proposal;
  const running = status === "running";
  const failed = !running && status !== "done" && status !== "stopped" ? status : null;
  const has = !isEmpty(after);
  const info = TARGETS[target];
  const heading = running ? (mode === "ask" ? "Thinking of questions" : mode === "improve" ? "Improving your prompt" : "Writing your prompt") : failed && !has ? "That did not work" : mode === "improve" ? "Suggested improvements" : "Suggested prompt";

  return (
    <section aria-label="AI suggestion" aria-busy={running} className="rounded-lg border-2 border-pine bg-sheet p-4 sm:p-5">
      <h2 className="text-lg font-semibold" role="status">{heading}</h2>
      {sample && <p className="mt-1 text-sm text-note">This site is in test mode. The text below is a fixed sample, not real AI.</p>}
      {failed && <p role="alert" className="mt-2 rounded-md bg-fix-wash p-3">{ERROR_TEXT[failed]}</p>}
      {status === "stopped" && <p className="mt-2 text-muted">You stopped it early, so this may be incomplete.</p>}

      {running && !has && <p className="writing mt-3 text-muted">Waiting for the first words</p>}
      {!running && changes.length > 0 && (
        <div className="mt-4">
          <h3 className="font-semibold">What changed, and why</h3>
          <ul className="mt-2 space-y-2">
            {changes.map((change, i) => <li key={i} className="border-l-2 border-pine pl-3"><span className="font-medium">{change.what}</span><span className="block text-sm text-muted">{change.why}</span></li>)}
          </ul>
        </div>
      )}
      {has && (
        <div className="mt-4">
          {mode === "improve" && !running ? <DiffView before={before} after={after} target={target} names={["Yours", "Suggested"]} /> : (
            <div className="space-y-4">
              {info.order.filter((id) => after[id]).map((id, i, shown) => (
                <div key={id}>
                  <h3 className="font-semibold">{info.sections[id].label}</h3>
                  <p className={`prompt-text mt-1 whitespace-pre-wrap [overflow-wrap:anywhere] ${running && i === shown.length - 1 ? "writing" : ""}`}>{after[id]}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {running ? <button type="button" className="btn" onClick={onStop}>Stop</button> : (
          <>
            {has && <button type="button" className="btn btn-main" onClick={onUse}>Use this</button>}
            {failed && NEEDS_KEY.includes(failed) && <button type="button" className="btn" onClick={onSettings}>Open settings</button>}
            <button type="button" className="btn" onClick={onRetry}>Try again</button>
            <button type="button" className="btn btn-quiet" onClick={onDiscard}>{has ? "Keep mine" : "Close"}</button>
          </>
        )}
      </div>
    </section>
  );
}
