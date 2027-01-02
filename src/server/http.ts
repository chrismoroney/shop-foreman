import type { z } from "zod";
import type { ProviderFailure } from "@/agent/provider";

export const MAX_BODY_BYTES = 64_000;

export type ErrorCode =
  | "missing_api_key"
  | "invalid_api_key"
  | "unsupported_media_type"
  | "too_large"
  | "invalid_request"
  | "incomplete_brief"
  | "revision_changed"
  | "unknown_source"
  | "not_a_pass";

export function errorResponse(
  status: number,
  error: { code: ErrorCode; message: string },
  extra: object = {},
): Response {
  return Response.json({ error: { ...error, ...extra } }, { status });
}

/** Stops reading at the limit, whatever Content-Length says. Null if the body is larger. */
async function readBody(request: Request): Promise<string | null> {
  if (!request.body) return "";
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  const reader = request.body.getReader();
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    size += next.value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(next.value, { stream: true });
  }
  return text + decoder.decode();
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export async function readInput<T>(
  request: Request,
  schema: z.ZodType<T>,
): Promise<{ ok: true; input: T } | { ok: false; response: Response }> {
  // Browsers ask permission before sending JSON to another site, so this also
  // stops other web pages from spending money through a local server.
  const type = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (type !== "application/json") {
    const error = { code: "unsupported_media_type", message: "Send JSON." } as const;
    return { ok: false, response: errorResponse(415, error) };
  }
  const text = await readBody(request);
  if (text === null) {
    const message = `The request is larger than ${MAX_BODY_BYTES} bytes.`;
    return { ok: false, response: errorResponse(413, { code: "too_large", message }) };
  }
  const parsed = schema.safeParse(parseJson(text));
  if (parsed.success) return { ok: true, input: parsed.data };
  const issues = parsed.error.issues.map(({ path, message }) => ({ path: path.join("."), message }));
  const error = { code: "invalid_request", message: "The request isn't valid." } as const;
  return { ok: false, response: errorResponse(400, error, { issues }) };
}

/** A failure's detail is for the server's log. The browser gets the reason and plain words. */
const withoutDetail = (key: string, value: unknown): unknown => (key === "detail" ? undefined : value);

export function logFailure({ reason, detail }: ProviderFailure): void {
  console.error(`Model call failed (${reason}): ${detail}`);
}

/** Streams one JSON object per line. If the browser goes away, the signal aborts and the work stops. */
export function streamEvents<Event extends { type: string }>(
  request: Request,
  run: (send: (event: Event) => void, signal: AbortSignal) => Promise<void>,
): Response {
  const closed = new AbortController();
  const signal = AbortSignal.any([request.signal, closed.signal]);
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(stream) {
      const send = (event: Event | { type: "error"; message: string }) => {
        if (signal.aborted) return;
        stream.enqueue(encoder.encode(`${JSON.stringify(event, withoutDetail)}\n`));
      };
      try {
        await run(send, signal);
      } catch (error) {
        console.error("Request failed:", error instanceof Error ? error.name : "unknown error");
        send({ type: "error", message: "Something went wrong on the server." });
      }
      if (!closed.signal.aborted) stream.close();
    },
    cancel() {
      closed.abort();
    },
  });
  return new Response(body, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
  });
}
