import { runDesignLoop } from "@/agent/design-loop";
import { extractBrief } from "@/agent/extract-brief";
import type { ModelProvider, ProviderResult } from "@/agent/provider";
import { checkData } from "@/data";
import { exampleDesign, exampleMessages } from "@/demo/example-chat";
import { finishBrief } from "@/domain/intake";
import type { Backend } from "./backend";
import { serverBackend } from "./server-backend";

/** Resolves early if canceled. The caller looks at the signal. */
const pause = (ms: number, signal: AbortSignal | undefined): Promise<void> =>
  new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    });
  });

/** Stands in for the model with fixed replies. The pause lets people follow along. */
function scriptedModel(pauseMs: number): ModelProvider {
  const reply = async (output: unknown, signal?: AbortSignal): Promise<ProviderResult> => {
    await pause(pauseMs, signal);
    const report = { model: "demo script", latencyMs: 0, usage: null };
    if (output !== undefined) return { ok: true, output, report };
    const detail = "The script has no reply to this message.";
    return { ok: false, failure: { reason: "invalid_request", detail }, report };
  };
  return {
    extractBrief: ({ message }, options) =>
      reply(
        exampleMessages.find((example) => example.message === message)?.extraction,
        options?.signal,
      ),
    proposeDesign: ({ hardware, revise }, options) =>
      reply(exampleDesign(hardware?.id ?? "unknown-hardware", revise !== null), options?.signal),
  };
}

/**
 * Needs no key. Everything but the model is the real code. It runs in the
 * browser, except that only the server can write a final plan, also for the demo.
 */
export function demoBackend(
  pauseMs = 900,
  { finalPlan }: Pick<Backend, "finalPlan"> = serverBackend(),
): Backend {
  const provider = scriptedModel(pauseMs);
  return {
    finalPlan,

    async readMessage(input, signal) {
      const outcome = await extractBrief(provider, input, { signal });
      return outcome.ok
        ? { ok: true, draft: outcome.draft, rejected: outcome.rejected }
        : { ok: false, message: "The demo can only read its own example messages." };
    },

    async design(draft, onProgress, signal) {
      const finished = finishBrief(draft);
      if (!finished.ok) return { status: "failed", message: "Some questions are still open." };
      const { brief, hardware } = finished;
      const outcome = await runDesignLoop(
        provider,
        { brief, hardware, data: checkData },
        {
          signal,
          onEvent: (event) => {
            if (event.type === "attempt_started") onProgress(event);
            if (event.type === "attempt_finished" && event.attempt.status !== "provider_failure") {
              onProgress({ type: event.type, attempt: event.attempt });
            }
          },
        },
      );
      const { status, unresolved } = outcome;
      return status === "provider_failure"
        ? { status: "failed", message: unresolved[0] ?? "The demo stopped." }
        : { status, unresolved };
    },
  };
}
