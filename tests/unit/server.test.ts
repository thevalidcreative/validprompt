import { describe, expect, it, vi } from "vitest";
import { createFakeProvider } from "@/lib/ai/fake";
import type { StreamEvent } from "@/lib/ai/protocol";
import { handleAssist, type AssistDeps } from "@/lib/server/assist";
import { readCount, readLimits, readProvider } from "@/lib/server/config";
import { MemoryUsage, usageKind } from "@/lib/server/usage";
import { visitorAddress, visitorKey } from "@/lib/server/visitor";

const post = (body: unknown, headers: Record<string, string> = {}, signal?: AbortSignal) =>
  new Request("https://app.test/api/assist", {
    method: "POST", signal,
    headers: { host: "app.test", origin: "https://app.test", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const good = { mode: "write", target: "text", input: "A note about rain" };

function setup(extra: Partial<AssistDeps> = {}) {
  const usage = new MemoryUsage();
  const deps: AssistDeps = { env: {}, provider: createFakeProvider(0), usage: async () => usage, limits: { visitor: 3, site: 100 }, ...extra };
  return { usage, deps, send: (body: unknown = good, headers = {}) => handleAssist(post(body, headers), deps) };
}
const code = async (response: Response) => [response.status, ((await response.json()) as { error: string }).error];
const events = async (response: Response) => (await response.text()).trim().split("\n").map((l) => JSON.parse(l) as StreamEvent);

describe("POST /api/assist", () => {
  it("streams an answer and says how many are left", async () => {
    const all = await events(await setup().send());
    expect(all.length).toBeGreaterThan(3);
    expect(all.at(-1)).toEqual({ type: "done", left: 2 });
  });

  it("refuses other sites, bad input and large input", async () => {
    const { send } = setup();
    expect(await code(await send(good, { origin: "https://evil.test" }))).toEqual([403, "origin"]);
    expect(await code(await send("{"))).toEqual([400, "invalid"]);
    expect(await code(await send({ ...good, mode: "chat" }))).toEqual([400, "invalid"]);
    expect(await code(await send({ ...good, input: "  " }))).toEqual([400, "invalid"]);
    expect(await code(await send({ ...good, input: "a".repeat(8_001) }))).toEqual([413, "too_long"]);
    expect(await code(await send("a".repeat(70_000)))).toEqual([413, "too_long"]);
  });

  it("allows the configured extra address", async () => {
    const { send } = setup({ env: { FRONTEND_URL: "https://www.app.test/" } });
    expect((await send(good, { origin: "https://www.app.test" })).status).toBe(200);
  });

  it("cannot be reset by inventing a forwarded address", async () => {
    const { send } = setup();
    for (let i = 0; i < 3; i++) expect((await send(good, { "x-forwarded-for": `10.0.0.${i}`, "cf-connecting-ip": `10.1.0.${i}`, "x-real-ip": `10.2.0.${i}` })).status).toBe(200);
    expect(await code(await send(good, { "x-forwarded-for": "10.0.0.9" }))).toEqual([429, "visitor_limit"]);
  });

  it("holds the limit when requests arrive together", async () => {
    const { send } = setup();
    const statuses = (await Promise.all(Array.from({ length: 10 }, () => send()))).map((r) => r.status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(3);
  });

  it("stops everyone at the site ceiling without using up their allowance", async () => {
    const { send, usage } = setup({ limits: { visitor: 3, site: 1 }, env: { VERCEL: "1" } });
    const take = vi.spyOn(usage, "giveBack");
    expect((await send(good, { "x-real-ip": "1.1.1.1" })).status).toBe(200);
    expect(await code(await send(good, { "x-real-ip": "2.2.2.2" }))).toEqual([429, "site_limit"]);
    expect(take).toHaveBeenCalledOnce();
  });

  it("does not charge the visitor when the AI fails before answering", async () => {
    const { send } = setup({ limits: { visitor: 1, site: 100 } });
    expect(await code(await send({ ...good, input: "[fake:error]" }))).toEqual([502, "provider"]);
    expect((await send()).status).toBe(200);
  });

  it("times out, and spends nothing when usage cannot be counted", async () => {
    expect(await code(await setup({ timeoutMs: 30 }).send({ ...good, input: "[fake:hang]" }))).toEqual([504, "timeout"]);
    const provider = createFakeProvider(0);
    const stream = vi.spyOn(provider, "stream");
    const broken = setup({ provider, usage: async () => { throw new Error("postgres://user:pass@host"); } });
    expect(await code(await broken.send())).toEqual([503, "limiter_down"]);
    expect(stream).not.toHaveBeenCalled();
  });

  it("reports a cut-off after the partial text", async () => {
    const all = await events(await setup().send({ ...good, input: "[fake:cut] note" }));
    expect(all[0].type).toBe("text");
    expect(all.at(-1)).toEqual({ type: "error", code: "cut_off" });
  });

  it("stops the provider when the visitor leaves", async () => {
    let signal!: AbortSignal;
    const provider = { id: "fake" as const, async *stream(r: { signal: AbortSignal }) { signal = r.signal; for (;;) { yield "x"; await new Promise((f) => setTimeout(f, 1)); } } };
    const response = await setup({ provider }).send();
    await response.body!.cancel();
    expect(signal.aborted).toBe(true);
  });

  it("ends an answer that never stops", async () => {
    const provider = { id: "fake" as const, async *stream() { for (;;) yield "x".repeat(5_000); } };
    expect((await events(await setup({ provider }).send())).at(-1)).toEqual({ type: "error", code: "cut_off" });
  });

  it("says when no AI is connected", async () => {
    expect(await code(await setup({ provider: null }).send())).toEqual([503, "no_ai"]);
  });
});

describe("visitor address", () => {
  const address = (headers: Record<string, string>, env = {}) => visitorAddress(new Headers(headers), env);

  it("ignores forwarded headers unless a proxy is declared", () => {
    expect(address({ "x-forwarded-for": "1.2.3.4" })).toBe("shared");
    expect(address({ "x-forwarded-for": "6.6.6.6, 1.2.3.4" }, { TRUSTED_PROXY_HOPS: "1" })).toBe("1.2.3.4");
    expect(address({ "x-forwarded-for": "6.6.6.6, 1.2.3.4, 9.9.9.9" }, { TRUSTED_PROXY_HOPS: "2" })).toBe("1.2.3.4");
    expect(address({ "x-forwarded-for": "1.2.3.4" }, { TRUSTED_PROXY_HOPS: "3" })).toBe("shared");
  });
  it("uses the address Vercel sets", () => {
    expect(address({ "x-vercel-forwarded-for": "1.2.3.4", "x-forwarded-for": "6.6.6.6" }, { VERCEL: "1" })).toBe("1.2.3.4");
  });
  it("groups an IPv6 network, however it is written", () => {
    const ip = (value: string) => address({ "x-real-ip": value }, { VERCEL: "1" });
    expect(ip("2001:db8:1:2:aaaa::1")).toBe(ip("2001:0DB8:0001:0002:bbbb:1:2:3"));
    expect(ip("2001:db8::1")).toBe(ip("2001:db8:0:0:5::"));
    expect(ip("2001:db8:1:2::1")).not.toBe(ip("2001:db8:1:3::1"));
    expect(ip("::ffff:1.2.3.4")).toBe("1.2.3.4");
    expect(ip("nonsense")).toBe("shared");
  });
  it("is stored as a hash that changes daily", () => {
    const env = { USAGE_HASH_SECRET: "s" };
    const key = visitorKey("1.2.3.4", "2027-01-01", env);
    expect(key).toMatch(/^v:[0-9a-f]{40}$/);
    expect(visitorKey("1.2.3.4", "2027-01-02", env)).not.toBe(key);
    expect(visitorKey("1.2.3.4", "2027-01-01", { USAGE_HASH_SECRET: "t" })).not.toBe(key);
  });
});

describe("configuration", () => {
  it("never reads a mistyped limit as unlimited", () => {
    for (const bad of ["abc", "-1", "1.5", "Infinity", "", undefined]) expect(readCount(bad, 10, 100)).toBe(10);
    expect(readCount("0", 10, 100)).toBe(0);
    expect(readLimits({ SITE_DAILY_LIMIT: "50" })).toEqual({ visitor: 10, site: 50 });
  });
  it("picks a provider only when it has a key", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(readProvider({})).toBeNull();
    expect(readProvider({ OPENAI_API_KEY: "k" })?.id).toBe("openai");
    expect(readProvider({ AI_PROVIDER: "anthropic", OPENAI_API_KEY: "k" })).toBeNull();
    expect(readProvider({ AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "k" })?.id).toBe("anthropic");
    expect(readProvider({ AI_PROVIDER: "typo", OPENAI_API_KEY: "k" })).toBeNull();
  });
  it("needs a shared counter in production", () => {
    expect(usageKind({ NODE_ENV: "production" })).toBeNull();
    expect(usageKind({ NODE_ENV: "production", DATABASE_URL: "x" })).toBe("database");
    expect(usageKind({ NODE_ENV: "development" })).toBe("memory");
  });
});
