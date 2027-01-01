import { createFakeProvider } from "../ai/fake";
import { createProvider, DEFAULT_MAX_OUTPUT_TOKENS, type Provider } from "../ai/providers";

export type Env = Record<string, string | undefined>;

/** A mistyped limit falls back to the default. It never means "unlimited". */
export function readCount(value: string | undefined, fallback: number, max: number): number {
  if (!value?.trim()) return fallback;
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 ? Math.min(number, max) : fallback;
}

export function readLimits(env: Env) {
  return {
    visitor: readCount(env.VISITOR_DAILY_LIMIT, 10, 10_000),
    site: readCount(env.SITE_DAILY_LIMIT, 300, 1_000_000),
  };
}

/** Returns null when the site has no AI connected. */
export function readProvider(env: Env): Provider | null {
  const id = env.AI_PROVIDER?.trim() || "openai";
  if (id === "fake") return createFakeProvider();
  if (id !== "openai" && id !== "anthropic") {
    console.error("AI_PROVIDER must be openai, anthropic or fake. The site's AI is off.");
    return null;
  }
  const apiKey = (id === "openai" ? env.OPENAI_API_KEY : env.ANTHROPIC_API_KEY)?.trim();
  if (!apiKey) return null;
  return createProvider(id, {
    apiKey,
    model: env.AI_MODEL?.trim(),
    effort: env.AI_EFFORT?.trim() === "off" ? null : env.AI_EFFORT?.trim() || undefined,
    maxOutputTokens: readCount(env.AI_MAX_OUTPUT_TOKENS, DEFAULT_MAX_OUTPUT_TOKENS, 8_000) || DEFAULT_MAX_OUTPUT_TOKENS,
  });
}
