import { z } from "zod";
import type { RejectionReason } from "@/agent/verify-extraction";
import { FinalPlan } from "@/approval/final-plan";
import { DraftBrief, DraftField } from "@/domain/intake";
import type { Backend } from "./backend";
import { isRejectionReason } from "./fields";
import { RunAttempt, type RunEnding } from "./session";

const UNREACHABLE = "The app's server can't be reached. Check that it's running and that you're online.";
const LOST = "The connection to the app's server was lost before it finished.";
const UNREADABLE = "The app's server sent a reply that this page can't read.";

/** Carries words for the user. Anything else that is thrown is a bug. */
class BackendError extends Error {}

const ErrorBody = z.object({ error: z.object({ message: z.string() }) });
const ErrorEvent = z.object({ type: z.literal("error"), message: z.string() });

/** The parts of the server's events that the page uses. Other fields are dropped. */
const BriefEvent = z.discriminatedUnion("type", [
  ErrorEvent,
  z.object({ type: z.literal("started") }),
  z.object({
    type: z.literal("finished"),
    draft: DraftBrief,
    rejected: z.array(
      z.object({
        field: DraftField,
        quote: z.string(),
        reason: z.custom<RejectionReason>(isRejectionReason),
      }),
    ),
    failure: z.object({ message: z.string() }).nullable(),
  }),
]);

const PlanReply = z.object({ plan: FinalPlan });

const DesignEvent = z.discriminatedUnion("type", [
  ErrorEvent,
  z.object({
    type: z.literal("attempt_started"),
    attempt: z.number(),
    maxAttempts: z.number(),
  }),
  z.object({
    type: z.literal("attempt_finished"),
    // A failed call has nothing to show. The "finished" event says what went wrong.
    attempt: z.union([RunAttempt, z.object({ status: z.literal("provider_failure") })]),
  }),
  z.object({
    type: z.literal("finished"),
    outcome: z.object({
      status: z.enum(["ready_for_approval", "cannot_verify", "not_solved", "provider_failure"]),
      unresolved: z.array(z.string()),
    }),
  }),
]);

/** The text's complete lines. Text after the last line break was cut off. */
async function* readLines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  try {
    for (let next = await reader.read(); !next.done; next = await reader.read()) {
      const lines = (rest + decoder.decode(next.value, { stream: true })).split("\n");
      rest = lines.pop() ?? "";
      yield* lines.filter((line) => line !== "");
    }
  } catch {
    throw new BackendError(LOST);
  } finally {
    // Tells the server to stop if the page has seen enough.
    await reader.cancel().catch(() => undefined);
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

interface RequestOptions {
  signal: AbortSignal;
  fetch: typeof globalThis.fetch;
}

/** Sends JSON. Throws a BackendError unless the server accepts it. */
async function post(path: string, input: object, { signal, fetch }: RequestOptions): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
      signal,
    });
  } catch {
    throw new BackendError(UNREACHABLE);
  }
  if (response.ok) return response;
  const body = ErrorBody.safeParse(parseJson(await response.text().catch(() => "")));
  throw new BackendError(
    body.success ? body.data.error.message : "The app's server had a problem.",
  );
}

/** Yields the events that come back. Throws a BackendError for anything else. */
async function* request<T>(
  path: string,
  input: object,
  schema: z.ZodType<T>,
  options: RequestOptions,
): AsyncGenerator<T> {
  const response = await post(path, input, options);
  if (!response.body) throw new BackendError(LOST);
  for await (const line of readLines(response.body)) {
    const event = schema.safeParse(parseJson(line));
    if (!event.success) throw new BackendError(UNREADABLE);
    yield event.data;
  }
}

/** Talks to the app's own routes. `fetch` is replaced in tests. */
export function serverBackend(
  fetch: typeof globalThis.fetch = (...args) => globalThis.fetch(...args),
): Backend {
  return {
    async readMessage({ message, draft, asked }, signal) {
      const input = { message, draft, asked: asked?.field ?? null };
      try {
        for await (const event of request("/api/brief", input, BriefEvent, { signal, fetch })) {
          if (event.type === "error") return { ok: false, message: event.message };
          if (event.type === "started") continue;
          return event.failure
            ? { ok: false, message: event.failure.message }
            : { ok: true, draft: event.draft, rejected: event.rejected };
        }
        return { ok: false, message: LOST };
      } catch (error) {
        if (error instanceof BackendError) return { ok: false, message: error.message };
        throw error;
      }
    },

    async design(draft, onProgress, signal): Promise<RunEnding> {
      try {
        for await (const event of request("/api/design", { draft }, DesignEvent, { signal, fetch })) {
          if (event.type === "error") return { status: "failed", message: event.message };
          if (event.type === "attempt_started") onProgress(event);
          if (event.type === "attempt_finished" && event.attempt.status !== "provider_failure") {
            onProgress({ type: event.type, attempt: event.attempt });
          }
          if (event.type !== "finished") continue;
          const { status, unresolved } = event.outcome;
          return status === "provider_failure"
            ? { status: "failed", message: unresolved[0] ?? "The call to the model failed." }
            : { status, unresolved };
        }
        return { status: "failed", message: LOST };
      } catch (error) {
        if (error instanceof BackendError) return { status: "failed", message: error.message };
        throw error;
      }
    },

    async finalPlan(input, signal) {
      try {
        const response = await post("/api/plan", input, { signal, fetch });
        const text = await response.text().catch(() => {
          throw new BackendError(LOST);
        });
        const reply = PlanReply.safeParse(parseJson(text));
        return reply.success
          ? { ok: true, plan: reply.data.plan }
          : { ok: false, message: UNREADABLE };
      } catch (error) {
        if (error instanceof BackendError) return { ok: false, message: error.message };
        throw error;
      }
    },
  };
}
