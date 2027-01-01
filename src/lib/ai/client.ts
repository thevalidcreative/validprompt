import { buildMessages } from "./instructions";
import { AssistError, ERROR_TEXT, MAX_OUTPUT_CHARS, type AssistRequest, type StreamEvent } from "./protocol";
import { createProvider, toAssistError, type KeyedProviderId } from "./providers";

export interface OwnKey {
  provider: KeyedProviderId;
  key: string;
  model: string;
}

interface Run {
  request: AssistRequest;
  ownKey: OwnKey | null;
  signal: AbortSignal;
  onText: (soFar: string) => void;
}

/** With a visitor's own key the request never touches this site's server. */
export async function runAssist({ request, ownKey, signal, onText }: Run): Promise<{ left?: number }> {
  let text = "";
  const push = (piece: string) => {
    text += piece;
    onText(text);
  };

  if (ownKey) {
    const limited = AbortSignal.any([signal, AbortSignal.timeout(90_000)]);
    const provider = createProvider(ownKey.provider, { apiKey: ownKey.key, model: ownKey.model, fromBrowser: true });
    try {
      for await (const piece of provider.stream({ ...buildMessages(request), signal: limited })) {
        push(piece);
        if (text.length > MAX_OUTPUT_CHARS) throw new AssistError("cut_off");
      }
    } catch (error) {
      throw toAssistError(error, limited);
    }
    return {};
  }

  let response: Response;
  try {
    response = await fetch("/api/assist", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
      signal,
    });
  } catch {
    throw new AssistError("network");
  }
  if (!response.ok || !response.body) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new AssistError(isCode(body?.error) ? body.error : "provider");
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += value;
      const lines = buffer.split("\n");
      buffer = lines.pop()!;
      for (const line of lines) {
        if (!line) continue;
        const event = JSON.parse(line) as StreamEvent;
        if (event.type === "text") push(event.text);
        else if (event.type === "error") throw new AssistError(event.code);
        else return { left: event.left };
      }
    }
  } catch (error) {
    throw error instanceof AssistError ? error : new AssistError("network");
  } finally {
    reader.cancel().catch(() => {});
  }
  // The connection closed without a final event, so the answer may be incomplete.
  throw new AssistError("network");
}

function isCode(value: unknown): value is AssistError["code"] {
  return typeof value === "string" && value in ERROR_TEXT;
}
