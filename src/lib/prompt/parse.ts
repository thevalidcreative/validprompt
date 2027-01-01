import { emptySections, TARGETS, TARGET_IDS, type SectionId, type Sections } from "./sections";

const NAMES: Record<string, SectionId> = {
  role: "role", persona: "role", "act as": "role", style: "role",
  task: "task", goal: "task", objective: "task", instruction: "task", instructions: "task",
  request: "task", subject: "task", prompt: "task",
  context: "context", background: "context", audience: "context", input: "context", setting: "context",
  example: "examples", examples: "examples", references: "examples",
  rules: "rules", rule: "rules", constraints: "rules", requirements: "rules", limits: "rules",
  guidelines: "rules", avoid: "rules",
  output: "output", "output format": "output", output_format: "output", format: "output",
  "response format": "output", tone: "output", length: "output",
};
for (const target of TARGET_IDS) {
  for (const [id, info] of Object.entries(TARGETS[target].sections)) {
    NAMES[info.label.toLowerCase()] ??= id as SectionId;
  }
}

const TAG_LINE = /^\s*<(\/?)([a-z_ ]+)>\s*$/i;
const HEADING = /^\s*(?:#{1,6}\s+(.+?)|\*\*(.+?)\*\*|([A-Za-z][A-Za-z _]{2,24}:))\s*:?\s*$/;
const INLINE = /^\s*(?:\*\*)?([A-Za-z][A-Za-z _]{2,24})(?:\*\*:|:\*\*|:)\s+(\S.*)$/;

const lookup = (name: string) => NAMES[name.replace(/[:*]/g, "").trim().toLowerCase()];

/**
 * Splits an existing prompt into sections by reading its own headings, labels
 * or XML tags. Text without a recognised label goes to the task, so nothing is lost.
 */
export function splitPrompt(text: string): Sections {
  const lines: Record<SectionId, string[]> = {
    role: [], task: [], context: [], examples: [], rules: [], output: [],
  };
  let current: SectionId = "task";
  let openTag: string | null = null;

  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    const tag = TAG_LINE.exec(line);
    if (tag) {
      const name = tag[2].toLowerCase();
      if (!tag[1] && !openTag && lookup(name)) {
        openTag = name;
        current = lookup(name);
        continue;
      }
      if (tag[1] && openTag === name) {
        openTag = null;
        current = "task";
        continue;
      }
    }
    if (!openTag) {
      const heading = HEADING.exec(line);
      const headed = heading && lookup(heading[1] ?? heading[2] ?? heading[3]);
      if (headed) {
        current = headed;
        continue;
      }
      const inline = INLINE.exec(line);
      const labelled = inline && lookup(inline[1]);
      if (inline && labelled) {
        current = labelled;
        lines[current].push(inline[2]);
        continue;
      }
    }
    lines[current].push(line);
  }

  const result = emptySections();
  for (const id of Object.keys(lines) as SectionId[]) {
    result[id] = lines[id].join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  return result;
}
