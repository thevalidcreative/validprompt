import { MAX_SECTION, SECTION_IDS, type Sections } from "./sections";

export type Values = Record<string, string>;

const VARIABLE = /\{\{\s*([\p{L}_][\p{L}\p{N}_ -]{0,39}?)\s*\}\}/gu;

/** Names in the order they first appear, without repeats. */
export function findVariables(sections: Sections): string[] {
  const names = new Set<string>();
  for (const id of SECTION_IDS) {
    for (const match of sections[id].matchAll(VARIABLE)) names.add(match[1]);
  }
  return [...names];
}

/** Variables without a value stay visible as {{name}}. */
export function fillVariables(text: string, values: Values): string {
  return text.replace(VARIABLE, (whole, name: string) =>
    Object.hasOwn(values, name) && values[name].trim() ? values[name] : whole,
  );
}

export function readValues(value: unknown): Values {
  const result: Values = {};
  if (typeof value !== "object" || value === null || Array.isArray(value)) return result;
  for (const [name, text] of Object.entries(value).slice(0, 100)) {
    if (typeof text === "string" && name !== "__proto__") result[name.slice(0, 40)] = text.slice(0, MAX_SECTION);
  }
  return result;
}
