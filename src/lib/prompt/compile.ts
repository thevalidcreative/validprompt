import { ANTHROPIC_VERSION, DEFAULT_MODELS } from "../ai/models";
import { TARGETS, type SectionId, type Sections, type TargetId } from "./sections";
import { fillVariables, type Values } from "./variables";

export interface PromptSource {
  target: TargetId;
  sections: Sections;
  values?: Values;
}

export const FORMATS = {
  markdown: "Markdown",
  xml: "XML tags",
  json: "JSON",
  text: "Plain text",
  "openai-js": "OpenAI, JavaScript",
  "openai-python": "OpenAI, Python",
  "openai-curl": "OpenAI, cURL",
  "anthropic-js": "Claude, JavaScript",
  "anthropic-python": "Claude, Python",
  "anthropic-curl": "Claude, cURL",
} as const;
export type FormatId = keyof typeof FORMATS;

const XML_TAGS: Record<SectionId, string> = {
  role: "role",
  task: "task",
  context: "context",
  examples: "examples",
  rules: "rules",
  output: "output_format",
};

/** Chat APIs do not draw images or video, so those targets offer no API code. */
export function formatsFor(target: TargetId): FormatId[] {
  const all = Object.keys(FORMATS) as FormatId[];
  return TARGETS[target].prose ? all.filter((id) => !id.includes("-")) : all;
}

export function compile(source: PromptSource, format: FormatId): string {
  const target = TARGETS[source.target];
  const parts = target.order
    .map((id) => ({
      id,
      label: target.sections[id].label,
      text: fillVariables(source.sections[id], source.values ?? {}).trim(),
    }))
    .filter((part) => part.text);
  if (!parts.length) return "";

  // Headings separate kinds of content. A lone section has nothing to separate.
  const bare = target.prose || parts.length === 1;
  const plain = () => parts.map((p) => (bare ? p.text : `${p.label}:\n${p.text}`)).join("\n\n");
  const markdown = () => parts.map((p) => (bare ? p.text : `## ${p.label}\n\n${p.text}`)).join("\n\n");

  switch (format) {
    case "text":
      return plain();
    case "markdown":
      return markdown();
    case "xml":
      return parts.map((p) => `<${XML_TAGS[p.id]}>\n${p.text}\n</${XML_TAGS[p.id]}>`).join("\n\n");
    case "json":
      return JSON.stringify(Object.fromEntries(parts.map((p) => [XML_TAGS[p.id], p.text])), null, 2);
    default:
      return apiCode(markdown(), format);
  }
}

function apiCode(prompt: string, format: FormatId): string {
  const literal = JSON.stringify(prompt);
  const openaiBody = { model: DEFAULT_MODELS.openai, input: prompt };
  const claudeBody = {
    model: DEFAULT_MODELS.anthropic,
    max_tokens: 4096,
    messages: [{ role: "user", content: prompt }],
  };
  // Inside single quotes a shell only treats the single quote itself as special.
  const shell = (body: object) => `'${JSON.stringify(body, null, 2).replaceAll("'", `'\\''`)}'`;

  switch (format) {
    case "openai-js":
      return `import OpenAI from "openai";

const client = new OpenAI(); // reads OPENAI_API_KEY

const response = await client.responses.create({
  model: "${DEFAULT_MODELS.openai}",
  input: ${literal},
});

console.log(response.output_text);`;
    case "openai-python":
      return `from openai import OpenAI

client = OpenAI()  # reads OPENAI_API_KEY

response = client.responses.create(
    model="${DEFAULT_MODELS.openai}",
    input=${literal},
)

print(response.output_text)`;
    case "openai-curl":
      return `curl https://api.openai.com/v1/responses \\
  -H "Authorization: Bearer $OPENAI_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d ${shell(openaiBody)}`;
    case "anthropic-js":
      return `import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic(); // reads ANTHROPIC_API_KEY

const message = await client.messages.create({
  model: "${DEFAULT_MODELS.anthropic}",
  max_tokens: 4096,
  messages: [{ role: "user", content: ${literal} }],
});

for (const block of message.content) {
  if (block.type === "text") console.log(block.text);
}`;
    case "anthropic-python":
      return `from anthropic import Anthropic

client = Anthropic()  # reads ANTHROPIC_API_KEY

message = client.messages.create(
    model="${DEFAULT_MODELS.anthropic}",
    max_tokens=4096,
    messages=[{"role": "user", "content": ${literal}}],
)

for block in message.content:
    if block.type == "text":
        print(block.text)`;
    default:
      return `curl https://api.anthropic.com/v1/messages \\
  -H "x-api-key: $ANTHROPIC_API_KEY" \\
  -H "anthropic-version: ${ANTHROPIC_VERSION}" \\
  -H "content-type: application/json" \\
  -d ${shell(claudeBody)}`;
  }
}
