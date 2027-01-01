import { afterEach, describe, expect, it, vi } from "vitest";
import { createProvider, type KeyedProviderId } from "@/lib/ai/providers";

const sse = (events: object[], split = 7) => {
  const bytes = new TextEncoder().encode(events.map((e) => `event: x\ndata: ${JSON.stringify(e)}\n\n`).join(""));
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (let i = 0; i < bytes.length; i += split) controller.enqueue(bytes.slice(i, i + split));
      controller.close();
    },
  });
};

function run(id: KeyedProviderId, response: Response | Error, options = {}) {
  const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  vi.stubGlobal("fetch", fetch);
  const pieces: string[] = [];
  const done = (async () => {
    for await (const piece of createProvider(id, { apiKey: "k", ...options }).stream({ system: "s", user: "u", signal: new AbortController().signal })) pieces.push(piece);
    return pieces.join("");
  })();
  return { done, pieces, sent: () => ({ url: fetch.mock.calls[0][0], headers: fetch.mock.calls[0][1].headers as Record<string, string>, body: JSON.parse(fetch.mock.calls[0][1].body as string) }) };
}

afterEach(() => vi.unstubAllGlobals());

describe("openai", () => {
  const delta = (text: string) => ({ type: "response.output_text.delta", delta: text });

  it("streams text split at any byte, with a cap and without storage", async () => {
    const { done, sent } = run("openai", new Response(sse([delta("Héllo "), delta("🙂"), { type: "response.completed" }])));
    expect(await done).toBe("Héllo 🙂");
    expect(sent().body).toMatchObject({ model: "gpt-6-luna", max_output_tokens: 2500, store: false, stream: true, reasoning: { effort: "low" } });
  });
  it("can leave out the effort setting and change model", async () => {
    const { done, sent } = run("openai", new Response(sse([{ type: "response.completed" }])), { effort: null, model: "other" });
    await done;
    expect(sent().body.model).toBe("other");
    expect(sent().body).not.toHaveProperty("reasoning");
  });
  it("reports cut-off, failure and a dropped connection", async () => {
    await expect(run("openai", new Response(sse([delta("a"), { type: "response.incomplete" }]))).done).rejects.toMatchObject({ code: "cut_off" });
    await expect(run("openai", new Response(sse([{ type: "response.failed" }]))).done).rejects.toMatchObject({ code: "provider" });
    await expect(run("openai", new Response(sse([delta("a")]))).done).rejects.toMatchObject({ code: "network" });
  });
});

describe("anthropic", () => {
  const delta = (text: string) => ({ type: "content_block_delta", delta: { type: "text_delta", text } });

  it("streams text, ignores thinking, and marks browser requests", async () => {
    const { done, sent } = run("anthropic", new Response(sse([
      { type: "message_start" }, { type: "ping" }, { type: "content_block_delta", delta: { type: "thinking_delta", thinking: "hm" } },
      delta("Hi"), { type: "message_delta", delta: { stop_reason: "end_turn" } }, { type: "message_stop" },
    ])), { fromBrowser: true });
    expect(await done).toBe("Hi");
    expect(sent().headers["anthropic-dangerous-direct-browser-access"]).toBe("true");
    expect(sent().body).not.toHaveProperty("temperature");
  });
  it("reports cut-off and overload", async () => {
    await expect(run("anthropic", new Response(sse([delta("a"), { type: "message_delta", delta: { stop_reason: "max_tokens" } }, { type: "message_stop" }]))).done).rejects.toMatchObject({ code: "cut_off" });
    await expect(run("anthropic", new Response(sse([{ type: "error", error: { type: "overloaded_error" } }]))).done).rejects.toMatchObject({ code: "busy" });
  });
});

describe("failures", () => {
  it.each([[401, "key"], [404, "model"], [429, "busy"], [500, "provider"]])("turns status %i into %s and never shows the provider's text", async (status, code) => {
    const { done } = run("openai", new Response("Incorrect API key provided: sk-secret", { status }));
    await expect(done).rejects.toMatchObject({ code, message: expect.not.stringContaining("sk-secret") });
  });
  it("reports a network failure", async () => {
    await expect(run("openai", new TypeError("fetch failed")).done).rejects.toMatchObject({ code: "network" });
  });
});
