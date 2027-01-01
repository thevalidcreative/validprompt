import type { Provider } from "./providers";
import { AssistError } from "./protocol";

/**
 * Canned answers for tests and local development. It is never chosen
 * automatically, and the interface labels its output as sample text.
 */
export function createFakeProvider(delay = 15): Provider {
  return {
    id: "fake",
    async *stream({ system, user, signal }) {
      const material = /<material>\n([\s\S]*?)\n<\/material>/.exec(user)?.[1] ?? "";
      if (material.includes("[fake:error]")) throw new AssistError("provider");
      if (material.includes("[fake:hang]")) {
        await new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
      }
      const answered = user.includes("<answers>") ? "\nThe answers you gave are included." : "";
      const answer = system.includes("Ask the two to four questions")
        ? "@@questions\n- context :: Who will read this sample?\n- output :: How long should the sample be?\n"
        : [
            `@@task\nSample output, not real AI. ${(material.split("\n").find((line) => line && !line.startsWith("#")) ?? "").slice(0, 200)}${answered}`,
            "@@context\nThe reader is {{audience}}.",
            "@@output\nThree short paragraphs in a friendly tone.",
            system.includes("@@changes")
              ? "@@changes\n- Added a length :: So the answer fits where it will be used\n- Named the reader :: So the level of detail is right"
              : "",
          ].join("\n");
      for (const piece of answer.match(/[\s\S]{1,12}/g) ?? []) {
        signal.throwIfAborted();
        if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
        yield piece;
      }
      if (material.includes("[fake:cut]")) throw new AssistError("cut_off");
    },
  };
}
