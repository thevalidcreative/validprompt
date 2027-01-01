import { SECTION_IDS, TARGETS, type SectionId, type Sections, type TargetId } from "./sections";
import { findVariables, type Values } from "./variables";

export interface Finding {
  rule: string;
  /** "fix": likely to cause a wrong answer. "consider": a judgement call. */
  level: "fix" | "consider";
  section: SectionId;
  /** Where the words are in the section. Missing when something is absent. */
  start?: number;
  end?: number;
  quote?: string;
  message: string;
  advice: string;
}

export interface CheckInput {
  target: TargetId;
  sections: Sections;
  values?: Values;
}

interface Hit {
  section: SectionId;
  start: number;
  end: number;
  quote: string;
}

const NEGATED = /(?:\bnot|n['’]t|\bno|\bnever|\bavoid|\bwithout|\bless|\bthan)\s+(?:\w+\s+){0,2}$/i;

const VAGUE: [RegExp, string][] = [
  [/\b(?:good|great|nice|amazing|awesome|perfect)\b(?!\s+(?:morning|evening|friday))/gi, "Say what makes it good: accurate, short, funny, easy to scan?"],
  [/\bhigh[- ]quality\b/gi, "Name the quality you will judge it by."],
  [/\b(?:engaging|compelling|impactful|catchy)\b/gi, "Describe the reaction you want from the reader."],
  [/\b(?:some|several|a few|various|a couple of)\b/gi, "Give a number."],
  [/\b(?:etc\.?|and so on|and more)(?=[\s,.)]|$)/gi, "List the rest, or say how to choose them."],
  [/\b(?:appropriate|suitable|relevant|as needed|if necessary)\b/gi, "Say what counts, so the model does not have to guess."],
  [/\bmake it (?:better|pop|nicer|more interesting)\b/gi, "Say what is wrong now and what it should do instead."],
  [/\b(?:soon|asap|recent|latest)\b/gi, "Give a date or a range."],
];

const CONFLICTS: { a: RegExp; b: RegExp; message: string }[] = [
  {
    a: /\b(?:brief|concise|short|succinct|terse)\b/gi,
    b: /\b(?:comprehensive|in[- ]depth|exhaustive|thorough|very detailed|as detailed as possible)\b/gi,
    message: "One part asks for short, another asks for thorough.",
  },
  {
    a: /\b(?:formal(?:ly)?)\b/gi,
    b: /\b(?:casual(?:ly)?|informal(?:ly)?|slang|chatty)\b/gi,
    message: "The tone is formal in one place and casual in another.",
  },
  {
    a: /\b(?:only (?:valid )?json|json only)\b/gi,
    b: /\b(?:explain your|explanation|walk me through|commentary)\b/gi,
    message: "It asks for only JSON and also for an explanation.",
  },
  {
    a: /\b(?:no|avoid|without|don['’]t use) (?:bullet(?:s| points| lists)?|lists)\b/gi,
    b: /\b(?:as|use|in|with) (?:a )?(?:bullet(?:s|ed list| points| list)|numbered list)\b/gi,
    message: "Lists are ruled out in one place and requested in another.",
  },
  {
    a: /\b(?:simple words|plain (?:english|language)|for beginners|non[- ]technical)\b/gi,
    b: /\b(?:technical jargon|expert[- ]level|for experts)\b/gi,
    message: "It is written for beginners and for experts.",
  },
];

const UNIT = "(words?|sentences?|paragraphs?|characters?|bullets?|items?|lines?|minutes?|seconds?)";
const AT_MOST = new RegExp(`\\b(?:under|below|at most|no more than|maximum(?: of)?|max|up to|fewer than|less than|within)\\s+(\\d[\\d,]*)\\s+${UNIT}`, "gi");
const AT_LEAST = new RegExp(`\\b(?:at least|(?<!no )more than|over|minimum(?: of)?|no fewer than|no less than)\\s+(\\d[\\d,]*)\\s+${UNIT}`, "gi");

const SECRET = /\b(?:sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|AIza[0-9A-Za-z_-]{30,}|xox[abprs]-[A-Za-z0-9-]{10,})|-----BEGIN [A-Z ]*PRIVATE KEY-----/g;
const PLACEHOLDER = /\[(?:insert|your|add|enter|name|topic|company|todo)\b[^\]\n]{0,60}\]|\b(?:TODO|TBD|XXX)\b|\blorem ipsum\b/gi;
const STEP_BY_STEP = /\bthink (?:step[- ]by[- ]step|carefully|hard(?:er)?|deeply)\b|\blet['’]?s think\b|\btake a deep breath\b/gi;
const FLATTERY = /\b(?:world[- ]class|world['’]s (?:best|greatest|leading)|best[- ]in[- ]the[- ]world|(?:10x|rockstar|genius|legendary) \w+)\b|\bI(?:['’]ll| will) (?:tip|pay) you\b/gi;
const SHOUT = /\b(?:CRITICAL|IMPORTANT|MUST|NEVER|ALWAYS|ABSOLUTELY|WARNING|DO NOT)\b/g;
const MISSING_MATERIAL = /\b(?:the )?(?:(?:text|article|email|code|document|data|notes|transcript|content)\s+(?:below|above|attached|provided|pasted)|(?:attached|following|provided|pasted)\s+(?:text|article|email|code|document|data|notes|transcript|content))\b/gi;

export function checkPrompt({ target, sections, values = {} }: CheckInput): Finding[] {
  const info = TARGETS[target];
  const order = info.order;
  const findings: Finding[] = [];
  const label = (id: SectionId) => info.sections[id].label;

  const hits = (pattern: RegExp, where: readonly SectionId[] = order): Hit[] =>
    where.flatMap((section) =>
      [...sections[section].matchAll(pattern)].map((m) => ({
        section,
        start: m.index,
        end: m.index + m[0].length,
        quote: m[0],
      })),
    );
  const wanted = (hit: Hit) => !NEGATED.test(sections[hit.section].slice(Math.max(0, hit.start - 40), hit.start));
  const add = (rule: string, level: Finding["level"], at: Hit | SectionId, message: string, advice: string) =>
    findings.push({ rule, level, ...(typeof at === "string" ? { section: at } : at), message, advice });

  if (SECTION_IDS.every((id) => !sections[id].trim())) return [];

  // --- Likely to cause a wrong answer ---------------------------------------

  for (const hit of hits(SECRET)) {
    add("secret", "fix", { ...hit, quote: `${hit.quote.slice(0, 6)}…` }, "This looks like a password or API key.", "Remove it, and replace the key if the prompt was ever shared.");
  }

  if (!sections.task.trim()) {
    add("no-task", "fix", "task", `${label("task")} is empty.`, info.sections.task.hint);
  } else if (sections.task.trim().split(/\s+/).length < 4) {
    add("thin-task", "fix", "task", `${label("task")} is only a few words long.`, "Add what you want back and what it is for.");
  }

  for (const hit of hits(PLACEHOLDER)) {
    add("placeholder", "fix", hit, "A placeholder was left in.", "Fill it in, or turn it into a variable such as {{topic}}.");
  }

  // Examples may legitimately contain anything, so they are left out of conflict checks.
  const instructions = order.filter((id) => id !== "examples");
  for (const { a, b, message } of CONFLICTS) {
    const first = hits(a, instructions).find(wanted);
    const second = hits(b, instructions).find(wanted);
    if (first && second) {
      add("conflict", "fix", second, message, `“${first.quote}” is in ${label(first.section)}. Keep one, or say when each applies.`);
    }
  }

  const limits = (pattern: RegExp) =>
    hits(pattern, instructions).map((hit) => {
      const [, amount, unit] = new RegExp(pattern.source, "i").exec(hit.quote)!;
      return { ...hit, amount: Number(amount.replaceAll(",", "")), unit: unit.toLowerCase().replace(/s$/, "") };
    });
  // The lookbehind in AT_LEAST needs its surroundings, so the amounts are re-read without it.
  const most = limits(AT_MOST);
  const least = hits(AT_LEAST, instructions).map((hit) => {
    const [, amount, unit] = /(\d[\d,]*)\s+(\w+)$/.exec(hit.quote)!;
    return { ...hit, amount: Number(amount.replaceAll(",", "")), unit: unit.toLowerCase().replace(/s$/, "") };
  });
  for (const low of least) {
    const high = most.find((m) => m.unit === low.unit && m.amount < low.amount);
    if (high) {
      add("conflict", "fix", { section: low.section, start: low.start, end: low.end, quote: low.quote }, "The length limits cannot both be met.", `“${high.quote}” is in ${label(high.section)}. Keep one.`);
    }
  }

  if (!info.prose && !sections.context.trim() && !findVariables(sections).length) {
    const [hit] = hits(MISSING_MATERIAL);
    if (hit) add("missing-material", "fix", hit, "It refers to material that is not in the prompt.", `Paste it into ${label("context")}, or add a variable such as {{text}}.`);
  }

  // --- Judgement calls ------------------------------------------------------

  const empty = findVariables(sections).filter((name) => !values[name]?.trim());
  if (empty.length) {
    const section = order.find((id) => new RegExp(`\\{\\{\\s*${empty[0].replace(/[-]/g, "\\-")}\\s*\\}\\}`, "u").test(sections[id])) ?? "task";
    add("variable", "consider", section, `${empty.length === 1 ? "A variable has" : `${empty.length} variables have`} no value yet: ${empty.join(", ")}.`, `Fill ${empty.length === 1 ? "it" : "them"} in under Variables before you copy.`);
  }

  if (!info.prose) {
    for (const [pattern, advice] of VAGUE) {
      for (const hit of hits(pattern, instructions).filter(wanted).slice(0, 2)) {
        add("vague", "consider", hit, `“${hit.quote}” can mean different things.`, advice);
      }
    }
    for (const hit of hits(STEP_BY_STEP)) {
      add("outdated", "consider", hit, "Current reasoning models already do this.", "Remove it. Describe the result you want instead.");
    }
  }

  for (const hit of hits(FLATTERY)) {
    add("flattery", "consider", hit, "Praise and rewards do not add information.", "Name the knowledge that matters, such as “UK employment law”.");
  }

  const shouts = hits(SHOUT, instructions);
  if (shouts.length >= 2) {
    add("shouting", "consider", shouts[0], `${shouts.length} instructions are in capitals.`, "Use normal case and give the reason. Newer models can overreact to emphasis.");
  }

  const seen = new Map<string, SectionId>();
  for (const section of instructions) {
    for (const match of sections[section].matchAll(/[^.!?\n]+/g)) {
      const key = match[0].toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim();
      if (key.split(" ").length < 4) continue;
      const before = seen.get(key);
      if (before) {
        const start = match.index + (match[0].length - match[0].trimStart().length);
        add("repeat", "consider", { section, start, end: match.index + match[0].length, quote: match[0].trim() }, `This is already in ${label(before)}.`, "Say it once.");
      } else {
        seen.set(key, section);
      }
    }
  }

  const ruleLines = sections.rules.split(/\n|(?<=[.!?])\s+/).map((l) => l.replace(/^[\s\-*\d.)]+/, "")).filter(Boolean);
  if (!info.prose && ruleLines.length >= 2 && ruleLines.every((l) => /^(?:don['’]t|do not|never|no|avoid)\b/i.test(l))) {
    add("only-negative", "consider", "rules", "Every rule says what not to do.", "Add what to do instead, so the model has something to aim for.");
  }

  if (!sections.output.trim()) {
    const why: Record<TargetId, string> = {
      text: "Length, structure and tone are left to chance.",
      coding: "There is no way to tell when the work is finished.",
      image: "Framing and aspect ratio are left to chance.",
      video: "Camera movement and length are left to chance.",
      agent: "It has no finish line, so it may stop early or keep going.",
    };
    add("no-output", target === "agent" ? "fix" : "consider", "output", why[target], info.sections.output.hint);
  }
  if (!sections.context.trim()) {
    add("no-context", "consider", "context", `${label("context")} is empty.`, info.sections.context.hint);
  }
  if (target === "agent" && !sections.rules.trim()) {
    add("no-limits", "fix", "rules", "It does not say which actions need your approval.", "List what it may do alone, and what it must ask about, such as sending, deleting or paying.");
  }
  if (target === "coding" && sections.output.trim() && !/\b(?:test|check|run|build|lint|verify|compile|output|pass)/i.test(sections.output)) {
    add("no-verify", "consider", "output", "It does not say how to check the work.", "Name a test, a command or an expected result.");
  }

  return findings.sort((x, y) => Number(x.level === "consider") - Number(y.level === "consider"));
}
