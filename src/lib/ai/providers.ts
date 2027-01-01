import { ANTHROPIC_VERSION, DEFAULT_MODELS } from "./models";
import { AssistError, type ErrorCode } from "./protocol";

export interface Completion {
  system: string;
  user: string;
  signal: AbortSignal;
}

/** Everything the app needs from an AI service. Yields text as it arrives. */
export interface Provider {
  readonly id: ProviderId;
  stream(request: Completion): AsyncGenerator<string, void, undefined>;
}

export const KEYED_PROVIDERS = ["openai", "anthropic"] as const;
export type KeyedProviderId = (typeof KEYED_PROVIDERS)[number];
export type ProviderId = KeyedProviderId | "fake";

export interface ProviderOptions {
  apiKey: string;
  model?: string;
  maxOutputTokens?: number;
  /** null leaves the setting out, for models that do not accept one. */
  effort?: string | null;
  /** The request goes straight from a visitor's browser, using their own key. */
  fromBrowser?: boolean;
}

export const DEFAULT_MAX_OUTPUT_TOKENS = 2_500;

export function createProvider(id: KeyedProviderId, options: ProviderOptions): Provider {
  return id === "openai" ? openai(options) : anthropic(options);
}

function openai({ apiKey, model, maxOutputTokens, effort = "low" }: ProviderOptions): Provider {
  return {
    id: "openai",
    async *stream({ system, user, signal }) {
      const events = await post("https://api.openai.com/v1/responses", signal, { authorization: `Bearer ${apiKey}` }, {
        model: model || DEFAULT_MODELS.openai,
        instructions: system,
        input: user,
        max_output_tokens: maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
        ...(effort ? { reasoning: { effort } } : {}),
        store: false,
        stream: true,
      });
      for await (const event of events) {
        if (event.type === "response.output_text.delta" && typeof event.delta === "string") yield event.delta;
        else if (event.type === "response.completed") return;
        else if (event.type === "response.incomplete") throw new AssistError("cut_off");
        else if (event.type === "response.failed" || event.type === "error") throw new AssistError("provider");
      }
      throw new AssistError("network");
    },
  };
}

function anthropic({ apiKey, model, maxOutputTokens, effort = "low", fromBrowser }: ProviderOptions): Provider {
  return {
    id: "anthropic",
    async *stream({ system, user, signal }) {
      const headers: Record<string, string> = { "x-api-key": apiKey, "anthropic-version": ANTHROPIC_VERSION };
      if (fromBrowser) headers["anthropic-dangerous-direct-browser-access"] = "true";
      const events = await post("https://api.anthropic.com/v1/messages", signal, headers, {
        model: model || DEFAULT_MODELS.anthropic,
        system,
        messages: [{ role: "user", content: user }],
        max_tokens: maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
        ...(effort ? { output_config: { effort } } : {}),
        stream: true,
      });
      let cutOff = false;
      for await (const event of events) {
        const delta = event.delta as { type?: string; text?: string; stop_reason?: string } | undefined;
        if (event.type === "content_block_delta" && delta?.type === "text_delta" && delta.text) yield delta.text;
        else if (event.type === "message_delta" && delta?.stop_reason === "max_tokens") cutOff = true;
        else if (event.type === "message_stop") {
          if (cutOff) throw new AssistError("cut_off");
          return;
        } else if (event.type === "error") {
          const kind = (event.error as { type?: string } | undefined)?.type;
          throw new AssistError(kind === "overloaded_error" || kind === "rate_limit_error" ? "busy" : "provider");
        }
      }
      throw new AssistError("network");
    },
  };
}

function statusError(status: number): ErrorCode {
  if (status === 401 || status === 403) return "key";
  if (status === 404) return "model";
  if (status === 402 || status === 429 || status === 503 || status === 529) return "busy";
  return "provider";
}

type ServerEvent = Record<string, unknown> & { type?: string };

async function post(url: string, signal: AbortSignal, headers: Record<string, string>, body: object) {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    throw toAssistError(error, signal);
  }
  if (!response.ok || !response.body) {
    // The body can name the account or repeat part of the key, so only the status is kept.
    await response.body?.cancel().catch(() => {});
    throw new AssistError(statusError(response.status));
  }
  return readEvents(response.body, signal);
}

/** Reads server-sent events. Both providers put the event type inside the JSON as well. */
export async function* readEvents(body: ReadableStream<Uint8Array>, signal: AbortSignal): AsyncGenerator<ServerEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += done ? decoder.decode() + "\n" : decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop()!;
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data && data !== "[DONE]") yield JSON.parse(data) as ServerEvent;
      }
      if (done) return;
    }
  } catch (error) {
    throw toAssistError(error, signal);
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export function toAssistError(error: unknown, signal?: AbortSignal): AssistError {
  if (error instanceof AssistError) return error;
  const reason = signal?.aborted ? signal.reason : error;
  if (reason instanceof Error && reason.name === "TimeoutError") return new AssistError("timeout");
  return new AssistError("network");
}
