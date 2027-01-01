import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { parseAnswer } from "@/lib/ai/protocol";
import { compile, formatsFor } from "@/lib/prompt/compile";
import { diffSections, diffText } from "@/lib/prompt/diff";
import { splitPrompt } from "@/lib/prompt/parse";
import { applyAnswers, standardQuestions } from "@/lib/prompt/questions";
import { emptySections } from "@/lib/prompt/sections";
import { fillVariables, findVariables } from "@/lib/prompt/variables";

const sections = { ...emptySections(), task: "Write to {{name}}.", output: "It's 50 words." };

describe("compile", () => {
  it("fills variables and uses headings only when there is something to separate", () => {
    expect(compile({ target: "text", sections, values: { name: "Ana" } }, "markdown")).toBe(
      "## Task\n\nWrite to Ana.\n\n## Output format\n\nIt's 50 words.",
    );
    expect(compile({ target: "text", sections: { ...emptySections(), task: "Hi." } }, "markdown")).toBe("Hi.");
    expect(compile({ target: "text", sections: emptySections() }, "openai-js")).toBe("");
  });

  it("writes image prompts as prose without API code", () => {
    expect(compile({ target: "image", sections }, "markdown")).not.toContain("##");
    expect(formatsFor("image")).toEqual(["markdown", "xml", "json", "text"]);
  });

  it("writes XML and valid JSON", () => {
    expect(compile({ target: "text", sections }, "xml")).toContain("<output_format>\nIt's 50 words.\n</output_format>");
    expect(JSON.parse(compile({ target: "text", sections }, "json"))).toEqual({ task: "Write to {{name}}.", output_format: "It's 50 words." });
  });

  it("writes cURL that survives a real shell", () => {
    const tricky = { ...emptySections(), task: `It's "quoted" $HOME \`id\` \\ done\nline two` };
    for (const format of ["openai-curl", "anthropic-curl"] as const) {
      const code = compile({ target: "text", sections: tricky }, format);
      const body = execFileSync("bash", ["-c", `curl() { printf '%s' "\${@: -1}"; }\n${code}`], { encoding: "utf8" });
      const data = JSON.parse(body);
      expect(data.input ?? data.messages[0].content).toBe(tricky.task);
    }
  });

  it("writes Python and JavaScript that parse", () => {
    const tricky = { ...emptySections(), task: `"""quotes""" \\ and\nlines é 🙂` };
    for (const format of ["openai-python", "anthropic-python"] as const) {
      execFileSync("python3", ["-c", "import ast,sys; ast.parse(sys.stdin.read())"], { input: compile({ target: "text", sections: tricky }, format) });
    }
    for (const format of ["openai-js", "anthropic-js"] as const) {
      execFileSync("node", ["--check", "--input-type=module", "-"], { input: compile({ target: "text", sections: tricky }, format) });
    }
  });
});

describe("variables", () => {
  it("finds each name once and keeps unfilled ones visible", () => {
    expect(findVariables({ ...emptySections(), task: "{{a}} {{ b_2 }} {{a}} {{}} {{1x}}" })).toEqual(["a", "b_2"]);
    expect(fillVariables("{{a}} {{b}} {{constructor}}", { a: "$& one" })).toBe("$& one {{b}} {{constructor}}");
  });
});

describe("splitPrompt", () => {
  it("reads headings, labels and tags", () => {
    expect(splitPrompt("You help.\n\n## Context\nFor nurses.\n\n**Rules:**\n- Cite\n\nFormat: a table")).toMatchObject({
      task: "You help.", context: "For nurses.", rules: "- Cite", output: "a table",
    });
    expect(splitPrompt("<context>\n## Rules\nkeep me\n</context>\nDo it")).toMatchObject({ context: "## Rules\nkeep me", rules: "", task: "Do it" });
  });
  it("loses nothing when there are no labels", () => {
    const text = "Write a poem: about rain.\n\nNote: short lines.";
    expect(splitPrompt(text).task).toBe(text);
  });
  it("reads back its own Markdown and XML", () => {
    const full = { role: "Editor", task: "Edit it", context: "A blog", examples: "One", rules: "Be kind", output: "50 words" };
    for (const format of ["markdown", "xml"] as const) {
      expect(splitPrompt(compile({ target: "text", sections: full }, format))).toEqual(full);
    }
  });
});

describe("parseAnswer", () => {
  it("reads sections, changes and questions", () => {
    const result = parseAnswer("@@task\nWrite it.\n@@output\nShort.\n@@changes\n- Added length :: So it fits\n@@questions\n- context :: Who reads it?\n- nonsense :: no");
    expect(result.sections).toMatchObject({ task: "Write it.", output: "Short." });
    expect(result.changes).toEqual([{ what: "Added length", why: "So it fits" }]);
    expect(result.questions).toEqual([{ section: "context", text: "Who reads it?" }]);
  });
  it("hides a marker that is still arriving, and keeps unmarked text", () => {
    expect(parseAnswer("@@task\nWrite it.\n@@out").sections.task).toBe("Write it.");
    expect(parseAnswer("Just text").sections.task).toBe("Just text");
  });
});

describe("questions", () => {
  it("adds only the questions that were answered", () => {
    const questions = standardQuestions("text");
    const next = applyAnswers({ ...emptySections(), context: "Existing." }, questions, ["Nurses", "", " "]);
    expect(next.context).toBe("Existing.\nReader: Nurses");
    expect(next.output).toBe("");
  });
});

describe("diff", () => {
  it("rebuilds both sides exactly", () => {
    const result = diffText("one two  three", "one 2  three four");
    expect(result.before.map((p) => p.text).join("")).toBe("one two  three");
    expect(result.after.map((p) => p.text).join("")).toBe("one 2  three four");
    expect(result.before.some((p) => p.changed)).toBe(true);
  });
  it("skips sections that are empty on both sides", () => {
    expect(diffSections(sections, { ...sections, rules: "New" }, "text").map((d) => [d.id, d.same])).toEqual([
      ["task", true], ["rules", false], ["output", true],
    ]);
  });
});
