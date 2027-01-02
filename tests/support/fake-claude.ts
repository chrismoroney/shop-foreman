import type Anthropic from "@anthropic-ai/sdk";

/** Obviously not a real key. Tests check that it never appears in any output. */
export const FAKE_KEY = "test-key-not-real";

export interface SentRequest {
  url: string;
  headers: Headers;
  body: Anthropic.MessageCreateParamsNonStreaming;
}

type Reply = Response | Error | ((init: RequestInit) => Promise<Response>);

/** Stands in for the network under the real SDK. Fails if it is called more often than planned. */
export function fakeFetch(...replies: Reply[]) {
  const sent: SentRequest[] = [];
  const fetch = async (url: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
    sent.push({
      url: String(url),
      headers: new Headers(init.headers),
      body: JSON.parse(String(init.body)),
    });
    const reply = replies.shift();
    if (!reply) throw new Error("The test planned no more calls.");
    if (reply instanceof Error) throw reply;
    return typeof reply === "function" ? reply(init) : reply;
  };
  return { fetch, sent };
}

export function message(
  stopReason: string | null,
  content: object[] = [],
  extra: object = {},
): Response {
  return Response.json({
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: "claude-opus-5-6",
    content,
    stop_reason: stopReason,
    stop_sequence: null,
    stop_details: null,
    usage: { input_tokens: 1000, output_tokens: 200 },
    ...extra,
  });
}

/** Opus 5.6 puts thinking first, so reading content by position would fail. */
export const thinking = { type: "thinking", thinking: "", signature: "signed" };

export const toolUse = (name: string, input: unknown) => ({
  type: "tool_use",
  id: "toolu_test",
  name,
  input,
});

export const toolReply = (name: string, input: unknown): Response =>
  message("tool_use", [thinking, toolUse(name, input)]);

/** Retries wait for 1 ms instead of the SDK's usual delay. */
export const httpError = (status: number, type: string, text = "server text"): Response =>
  Response.json(
    { type: "error", error: { type, message: text }, request_id: "req_test" },
    { status, headers: { "retry-after-ms": "1", "request-id": "req_test" } },
  );
