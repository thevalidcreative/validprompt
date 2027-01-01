import { buildMessages } from "../ai/instructions";
import {
  AssistError, MAX_ANSWERS, MAX_INPUT, MAX_OUTPUT_CHARS, MODES,
  type AssistRequest, type ErrorCode, type Mode, type StreamEvent,
} from "../ai/protocol";
import { toAssistError, type Provider } from "../ai/providers";
import { isTarget } from "../prompt/sections";
import type { Env } from "./config";
import type { UsageStore } from "./usage";
import { visitorAddress, visitorKey } from "./visitor";

const MAX_BODY_BYTES = 64 * 1024;
const COUNTER_TIMEOUT = 5_000;

const STATUS: Partial<Record<ErrorCode, number>> = {
  invalid: 400, too_long: 413, origin: 403, visitor_limit: 429, site_limit: 429,
  no_ai: 503, limiter_down: 503, busy: 503, timeout: 504,
};

export interface AssistDeps {
  env: Env;
  provider: Provider | null;
  usage: () => Promise<UsageStore>;
  limits: { visitor: number; site: number };
  timeoutMs?: number;
}

export async function handleAssist(req: Request, deps: AssistDeps): Promise<Response> {
  try {
    if (!sameSite(req, deps.env)) throw new AssistError("origin");
    const request = readRequest(await readBody(req));
    const { provider } = deps;
    if (!provider) throw new AssistError("no_ai");

    const day = new Date().toISOString().slice(0, 10);
    const key = visitorKey(visitorAddress(req.headers, deps.env), day, deps.env);
    const { left, refund } = await reserve(deps, key, day);

    const giveUp = new AbortController();
    const signal = AbortSignal.any([req.signal, giveUp.signal, AbortSignal.timeout(deps.timeoutMs ?? 50_000)]);
    const pieces = provider.stream({ ...buildMessages(request), signal });

    // Waiting for the first words lets an early failure use a proper status code
    // and cost the visitor nothing. The site-wide count is kept, because the
    // provider may already have charged for the attempt.
    let first: IteratorResult<string, void>;
    try {
      first = await pieces.next();
    } catch (error) {
      const failure = toAssistError(error, signal);
      if (!req.signal.aborted) await refund();
      throw failure;
    }
    return new Response(toStream(pieces, first, left, signal, giveUp), {
      headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" },
    });
  } catch (error) {
    const code = error instanceof AssistError ? error.code : "provider";
    if (!(error instanceof AssistError)) console.error("assist failed:", error instanceof Error ? error.name : "unknown");
    else if (code === "key" || code === "model" || code === "limiter_down") console.error(`assist unavailable: ${code}`);
    return Response.json({ error: code }, { status: STATUS[code] ?? 502, headers: { "cache-control": "no-store" } });
  }
}

async function reserve({ usage, limits }: AssistDeps, key: string, day: string) {
  const counter = <T>(work: Promise<T>) => withTimeout(work, COUNTER_TIMEOUT);
  try {
    const store = await counter(usage());
    const used = await counter(store.take(key, day, limits.visitor));
    if (used === null) throw new AssistError("visitor_limit");
    const refund = () => counter(store.giveBack(key, day)).catch(() => {});
    if ((await counter(store.take("site", day, limits.site))) === null) {
      await refund();
      throw new AssistError("site_limit");
    }
    return { left: limits.visitor - used, refund };
  } catch (error) {
    // If usage cannot be counted, nothing is spent.
    throw error instanceof AssistError ? error : new AssistError("limiter_down");
  }
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("counter timeout")), ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

function toStream(
  pieces: AsyncGenerator<string, void>, first: IteratorResult<string, void>,
  left: number, signal: AbortSignal, giveUp: AbortController,
) {
  const encoder = new TextEncoder();
  let sent = 0;
  let next: IteratorResult<string, void> | null = first;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const send = (event: StreamEvent) => controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      const end = (event: StreamEvent) => {
        send(event);
        controller.close();
      };
      try {
        const step = next ?? (await pieces.next());
        next = null;
        if (step.done) return end(sent ? { type: "done", left } : { type: "error", code: "provider" });
        sent += step.value.length;
        send({ type: "text", text: step.value });
        if (sent > MAX_OUTPUT_CHARS) {
          giveUp.abort();
          end({ type: "error", code: "cut_off" });
        }
      } catch (error) {
        end({ type: "error", code: toAssistError(error, signal).code });
      }
    },
    cancel() {
      // The visitor left or pressed Stop, so stop paying for the answer.
      giveUp.abort();
    },
  });
}

/** Browsers always send Origin with a POST, and pages cannot change it. */
function sameSite(req: Request, env: Env): boolean {
  const origin = req.headers.get("origin");
  if (!origin || !URL.canParse(origin)) return false;
  if (env.FRONTEND_URL && URL.canParse(env.FRONTEND_URL) && new URL(env.FRONTEND_URL).origin === origin) return true;
  return new URL(origin).host === req.headers.get("host");
}

async function readBody(req: Request): Promise<unknown> {
  if (!req.body) throw new AssistError("invalid");
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new AssistError("too_long");
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new AssistError("invalid");
  }
}

function readRequest(body: unknown): AssistRequest {
  if (typeof body !== "object" || body === null) throw new AssistError("invalid");
  const { mode, target, input, answers = "" } = body as Record<string, unknown>;
  if (!MODES.includes(mode as Mode) || !isTarget(target) || typeof input !== "string" || typeof answers !== "string") {
    throw new AssistError("invalid");
  }
  if (!input.trim()) throw new AssistError("invalid");
  if (input.length > MAX_INPUT || answers.length > MAX_ANSWERS) throw new AssistError("too_long");
  return { mode: mode as Mode, target, input: input.trim(), answers: answers.trim() };
}
