import { emptySections, isEmpty, isTarget, readSections, type SectionId, type Sections, type TargetId } from "./prompt/sections";
import { readValues, type Values } from "./prompt/variables";

export interface SharedPrompt {
  title: string;
  target: TargetId;
  sections: Sections;
  values: Values;
}

export const MAX_LINK = 60_000;
const MAX_TEXT = 200_000;

/** Keeps only the parts the sender ticked. */
export function pickShared(
  source: SharedPrompt,
  choice: { sections: SectionId[]; title: boolean; values: boolean },
): SharedPrompt {
  const sections = emptySections();
  for (const id of choice.sections) sections[id] = source.sections[id];
  return {
    title: choice.title ? source.title : "",
    target: source.target,
    sections,
    values: choice.values ? source.values : {},
  };
}

/**
 * The prompt travels after the # in the address. Browsers never send that part
 * to a server, so there is no copy to delete later.
 */
export async function encodeShare(shared: SharedPrompt): Promise<string> {
  const sections = Object.fromEntries(Object.entries(shared.sections).filter(([, text]) => text.trim()));
  const json = JSON.stringify({ v: 1, t: shared.title || undefined, k: shared.target, s: sections, x: Object.keys(shared.values).length ? shared.values : undefined });
  const packed = await transform(new TextEncoder().encode(json), new CompressionStream("deflate-raw"), Infinity);
  let binary = "";
  for (const byte of packed) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export async function decodeShare(code: string): Promise<SharedPrompt> {
  if (!code || code.length > MAX_LINK) throw new Error("bad link");
  const bytes = Uint8Array.from(atob(code.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
  const json = new TextDecoder("utf-8", { fatal: true }).decode(
    await transform(bytes, new DecompressionStream("deflate-raw"), MAX_TEXT),
  );
  const data = JSON.parse(json) as Record<string, unknown>;
  const sections = readSections(data.s);
  if (data.v !== 1 || !isTarget(data.k) || isEmpty(sections)) throw new Error("bad link");
  return { title: typeof data.t === "string" ? data.t.slice(0, 120) : "", target: data.k, sections, values: readValues(data.x) };
}

/** Stops early when the output passes the limit, so a tiny link cannot unpack into gigabytes. */
async function transform(input: Uint8Array<ArrayBuffer>, through: CompressionStream | DecompressionStream, limit: number) {
  const reader = new Blob([input]).stream().pipeThrough(through).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new Error("bad link");
    }
    chunks.push(value);
  }
  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}
