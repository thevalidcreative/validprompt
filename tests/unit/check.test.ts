import { describe, expect, it } from "vitest";
import { checkPrompt } from "@/lib/prompt/check";
import { emptySections, type Sections, type TargetId } from "@/lib/prompt/sections";
import { COLLECTIONS, starterSections } from "@/lib/prompt/starters";

const check = (sections: Partial<Sections>, target: TargetId = "text", values = {}) =>
  checkPrompt({ target, sections: { ...emptySections(), ...sections }, values });
const rules = (...args: Parameters<typeof check>) => check(...args).map((f) => f.rule);

const solid = {
  task: "Write a product update for existing customers.",
  context: "Readers use the app weekly.",
  output: "120 words in two paragraphs.",
};

describe("checkPrompt", () => {
  it("has nothing to say about an empty or a clear prompt", () => {
    expect(check({})).toEqual([]);
    expect(check(solid)).toEqual([]);
  });

  it("points at the exact words", () => {
    const task = "Write a good product update for existing customers.";
    const [finding] = check({ ...solid, task });
    expect(finding.rule).toBe("vague");
    expect(task.slice(finding.start, finding.end)).toBe("good");
  });

  it("finds conflicts across sections", () => {
    expect(rules({ ...solid, rules: "Be concise.", output: "A comprehensive report." })).toContain("conflict");
    expect(rules({ ...solid, rules: "Use a formal tone.", output: "Casual, 90 words." })).toContain("conflict");
    expect(rules({ ...solid, rules: "Avoid bullet points.", output: "Answer as a bullet list." })).toContain("conflict");
  });

  it("does not call a negated instruction a conflict", () => {
    expect(rules({ ...solid, rules: "Be concise, not comprehensive." })).not.toContain("conflict");
    expect(rules({ ...solid, rules: "Formal, without slang." })).not.toContain("conflict");
  });

  it("compares length limits with the same unit only", () => {
    expect(rules({ ...solid, rules: "Use at least 500 words.", output: "Under 100 words." })).toContain("conflict");
    expect(rules({ ...solid, rules: "Use at least 50 words.", output: "No more than 100 words." })).not.toContain("conflict");
    expect(rules({ ...solid, rules: "At least 3 paragraphs.", output: "At most 2 sentences each." })).not.toContain("conflict");
  });

  it("finds leftovers and missing material", () => {
    expect(rules({ ...solid, context: "Our company is [insert company]." })).toContain("placeholder");
    expect(rules({ task: "Summarise the text below for a manager." })).toContain("missing-material");
    expect(rules({ task: "Summarise the text below for a manager: {{text}}" })).not.toContain("missing-material");
  });

  it("finds a key without repeating it", () => {
    const key = "sk-abcdefghijklmnopqrstuvwxyz123456";
    const finding = check({ ...solid, context: `Use ${key} to log in.` }).find((f) => f.rule === "secret")!;
    expect(finding.level).toBe("fix");
    expect(JSON.stringify(finding)).not.toContain(key);
  });

  it("flags habits newer models do not need", () => {
    expect(rules({ ...solid, rules: "Think step by step." })).toContain("outdated");
    expect(rules({ ...solid, role: "You are a world-class copywriter." })).toContain("flattery");
    expect(rules({ ...solid, rules: "You MUST cite sources. NEVER guess." })).toContain("shouting");
    expect(rules({ ...solid, rules: "Don't use jargon.\nNever mention price." })).toContain("only-negative");
    expect(rules({ ...solid, rules: "Write a product update for existing customers." })).toContain("repeat");
  });

  it("expects limits and a finish line from agents", () => {
    const found = check({ task: "Sort my inbox into folders by client." }, "agent");
    expect(found.filter((f) => f.level === "fix").map((f) => f.rule)).toEqual(expect.arrayContaining(["no-limits", "no-output"]));
  });

  it("reports variables until they are filled", () => {
    expect(rules({ ...solid, context: "For {{reader}}." })).toContain("variable");
    expect(rules({ ...solid, context: "For {{reader}}." }, "text", { reader: "nurses" })).not.toContain("variable");
  });

  it("lists problems before suggestions", () => {
    const levels = check({ task: "Write a good post [insert topic] now." }).map((f) => f.level);
    expect(levels).toEqual([...levels].sort((a, b) => (a === b ? 0 : a === "fix" ? -1 : 1)));
  });

  it("stays quick on long input", () => {
    const start = performance.now();
    check({ ...solid, context: "at least no avoid the following ".repeat(3_000) });
    expect(performance.now() - start).toBeLessThan(1_500);
  });
});

describe("starters", () => {
  const all = COLLECTIONS.flatMap((c) => c.starters);
  it("have unique ids", () => expect(new Set(all.map((s) => s.id)).size).toBe(all.length));
  it.each(all.map((s) => [s.title, s] as const))("%s passes its own check", (_, starter) => {
    const findings = checkPrompt({ target: starter.target, sections: starterSections(starter) });
    expect(findings.filter((f) => f.rule !== "variable")).toEqual([]);
  });
});
