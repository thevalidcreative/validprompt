import type { Question } from "../prompt/questions";
import { emptySections, isSection, type SectionId, type Sections, type TargetId } from "../prompt/sections";

export const MODES = ["write", "improve", "ask"] as const;
export type Mode = (typeof MODES)[number];

export interface AssistRequest {
  mode: Mode;
  target: TargetId;
  /** The idea, or the prompt to improve. */
  input: string;
  /** Questions already answered, as "question: answer" lines. */
  answers?: string;
}

export const MAX_INPUT = 8_000;
export const MAX_ANSWERS = 3_000;
/** A second stop, in case a provider ignores its own output limit. */
export const MAX_OUTPUT_CHARS = 24_000;

export type ErrorCode =
  | "invalid" | "too_long" | "origin" | "no_ai" | "visitor_limit" | "site_limit"
  | "limiter_down" | "key" | "busy" | "timeout" | "model" | "provider" | "cut_off" | "network";

export const ERROR_TEXT: Record<ErrorCode, string> = {
  invalid: "That request was not understood. Reload the page and try again.",
  too_long: `That is too long for the AI. Keep it under ${MAX_INPUT.toLocaleString("en")} characters.`,
  origin: "This request came from another site, so it was refused.",
  no_ai: "This site has no AI connected. Add your own key in Settings, or keep going without AI.",
  visitor_limit: "You have used today's free AI requests. They reset at midnight UTC. You can add your own key in Settings, or keep going without AI.",
  site_limit: "This site has used its AI budget for today. It resets at midnight UTC. You can add your own key in Settings, or keep going without AI.",
  limiter_down: "The usage counter is not responding, so the site's AI is paused. Your own key still works.",
  key: "The AI provider did not accept the key.",
  busy: "The AI provider is busy or out of credit. Wait a minute and try again.",
  timeout: "The AI took too long to answer. Try again, or shorten the text.",
  model: "The AI provider does not offer the chosen model to this key.",
  provider: "The AI provider returned an error. Try again in a minute.",
  cut_off: "The answer was cut off at the length limit. What arrived is below.",
  network: "Could not reach the AI. Check your connection and try again.",
};

/** One JSON object per line. */
export type StreamEvent =
  | { type: "text"; text: string }
  | { type: "done"; left?: number }
  | { type: "error"; code: ErrorCode };

export class AssistError extends Error {
  constructor(readonly code: ErrorCode) {
    super(ERROR_TEXT[code]);
    this.name = "AssistError";
  }
}

export interface Change {
  what: string;
  why: string;
}

export interface AssistResult {
  sections: Sections;
  changes: Change[];
  questions: Question[];
}

const MARKER = /^@@\s*([a-z]+)\s*$/;

/** Reads the model's answer, including a half-finished one while it streams. */
export function parseAnswer(text: string): AssistResult {
  const lines: Record<SectionId, string[]> = { role: [], task: [], context: [], examples: [], rules: [], output: [] };
  const changes: Change[] = [];
  const questions: Question[] = [];
  let current: SectionId | "changes" | "questions" | "skip" = "task";

  const all = text.replace(/\r\n?/g, "\n").split("\n");
  // A marker that is still arriving would otherwise flash up as text.
  if (/^@@?[a-z ]*$/.test(all.at(-1)!) && !MARKER.test(all.at(-1)!)) all.pop();

  for (const line of all) {
    const name = MARKER.exec(line.trim())?.[1];
    if (name) {
      current = isSection(name) || name === "changes" || name === "questions" ? name : "skip";
      continue;
    }
    if (current === "changes") {
      const [what, why] = line.replace(/^\s*[-*]\s*/, "").split(/\s*::\s*/);
      if (what?.trim() && why?.trim()) changes.push({ what: what.trim(), why: why.trim() });
    } else if (current === "questions") {
      const match = /^\s*[-*]?\s*([a-z]+)\s*::\s*(.+)$/.exec(line);
      if (match && isSection(match[1]) && questions.length < 5) questions.push({ section: match[1], text: match[2].trim() });
    } else if (current !== "skip") {
      lines[current].push(line);
    }
  }

  const sections = emptySections();
  for (const id of Object.keys(lines) as SectionId[]) sections[id] = lines[id].join("\n").trim();
  return { sections, changes, questions };
}
