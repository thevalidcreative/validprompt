export const SECTION_IDS = ["role", "task", "context", "examples", "rules", "output"] as const;
/** The editor enforces the same limit, so reading never cuts saved text short. */
export const MAX_SECTION = 100_000;
export type SectionId = (typeof SECTION_IDS)[number];
export type Sections = Record<SectionId, string>;

export const TARGET_IDS = ["text", "coding", "image", "video", "agent"] as const;
export type TargetId = (typeof TARGET_IDS)[number];

export interface SectionInfo {
  label: string;
  hint: string;
}

export interface Target {
  label: string;
  /** Shown under the picker. */
  about: string;
  /** Order in which sections appear in the editor and in the finished prompt. */
  order: readonly SectionId[];
  /** Image and video tools read a description, so their prompts carry no headings. */
  prose: boolean;
  sections: Record<SectionId, SectionInfo>;
}

const writtenOrder = ["task", "context", "role", "examples", "rules", "output"] as const;
const visualOrder = ["task", "context", "role", "output", "examples", "rules"] as const;

export const TARGETS: Record<TargetId, Target> = {
  text: {
    label: "Text",
    about: "Writing, analysis and everyday chat",
    order: writtenOrder,
    prose: false,
    sections: {
      task: { label: "Task", hint: "What should it produce? Start with a verb." },
      context: { label: "Context", hint: "Who is it for, and what does the model need to know?" },
      role: { label: "Role", hint: "Optional. A point of view or specialism, if it changes the answer." },
      examples: { label: "Examples", hint: "Optional. One good example, if the style is hard to describe." },
      rules: { label: "Rules", hint: "Limits that matter, with the reason for each." },
      output: { label: "Output format", hint: "Length, structure and tone." },
    },
  },
  coding: {
    label: "Coding",
    about: "Code assistants and editors",
    order: writtenOrder,
    prose: false,
    sections: {
      task: { label: "Task", hint: "The change you want and how it should behave." },
      context: { label: "Codebase", hint: "Language, framework, versions, files and the current behaviour." },
      role: { label: "Role", hint: "Optional. For example: reviewer, not author." },
      examples: { label: "Examples", hint: "Inputs with expected outputs, or a file whose style to follow." },
      rules: { label: "Constraints", hint: "What must not change, and why." },
      output: { label: "Done when", hint: "How to check the work: tests, commands, what to report." },
    },
  },
  image: {
    label: "Image",
    about: "Image generators",
    order: visualOrder,
    prose: true,
    sections: {
      task: { label: "Subject", hint: "What is in the picture, and what it will be used for." },
      context: { label: "Setting and light", hint: "Place, time of day, light and mood." },
      role: { label: "Style", hint: "Medium, technique, palette and texture." },
      output: { label: "Framing and format", hint: "Angle, crop, aspect ratio and empty space." },
      examples: { label: "References", hint: "Optional. What to borrow from a reference image." },
      rules: { label: "Keep or leave out", hint: "Exact text, details that must stay, things to exclude." },
    },
  },
  video: {
    label: "Video",
    about: "Video generators",
    order: visualOrder,
    prose: true,
    sections: {
      task: { label: "Subject and action", hint: "Who or what is on screen, and the one thing that happens." },
      context: { label: "Setting and light", hint: "Place, time of day, weather and mood." },
      role: { label: "Style", hint: "Film look, era, palette and texture." },
      output: { label: "Camera and timing", hint: "Shot size, movement, length, aspect ratio and sound." },
      examples: { label: "References", hint: "Optional. What to borrow from a reference clip." },
      rules: { label: "Keep or leave out", hint: "Details that must stay the same, things to exclude." },
    },
  },
  agent: {
    label: "Agent",
    about: "Tools that take actions for you",
    order: writtenOrder,
    prose: false,
    sections: {
      task: { label: "Goal", hint: "The result you want, not the steps to get there." },
      context: { label: "Context and tools", hint: "Where things are, and which tools or sources it may use." },
      role: { label: "Role", hint: "Optional. Whose behalf it acts on." },
      examples: { label: "Examples", hint: "Optional. A good finished result." },
      rules: { label: "Limits", hint: "What needs your approval first, and what is off limits." },
      output: { label: "Finish line", hint: "When to stop, how to verify, and what to report." },
    },
  },
};

export function emptySections(): Sections {
  return { role: "", task: "", context: "", examples: "", rules: "", output: "" };
}

export function isEmpty(sections: Sections): boolean {
  return SECTION_IDS.every((id) => !sections[id].trim());
}

export function sameSections(a: Sections, b: Sections): boolean {
  return SECTION_IDS.every((id) => a[id] === b[id]);
}

export function isTarget(value: unknown): value is TargetId {
  return typeof value === "string" && (TARGET_IDS as readonly string[]).includes(value);
}

export function isSection(value: unknown): value is SectionId {
  return typeof value === "string" && (SECTION_IDS as readonly string[]).includes(value);
}

/** Accepts unknown data and keeps only known sections holding text. */
export function readSections(value: unknown, maxLength = MAX_SECTION): Sections {
  const result = emptySections();
  if (typeof value !== "object" || value === null) return result;
  for (const id of SECTION_IDS) {
    const text = (value as Record<string, unknown>)[id];
    if (typeof text === "string") result[id] = text.slice(0, maxLength);
  }
  return result;
}
