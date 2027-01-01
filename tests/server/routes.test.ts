import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as postBrief } from "@/app/api/brief/route";
import { POST as postDesign } from "@/app/api/design/route";
import { workedExample } from "@/demo/worked-example";
import { emptyDraft, type DraftBrief } from "@/domain/intake";
import { handleBrief } from "@/server/brief-handler";
import { connectClaude } from "@/server/claude";
import { handleDesign } from "@/server/design-handler";
import { MAX_BODY_BYTES } from "@/server/http";
import { extraction } from "../support/extraction";
import { FAKE_KEY, fakeFetch, httpError, toolReply } from "../support/fake-claude";

const answered = <T>(value: T) => ({ status: "answered" as const, value, quote: null });
const unknown = { status: "unknown" as const };
/** The plan's worked example with a 3/4 in rod, as the user's own answers. */
const fullDraft: DraftBrief = {
  ...emptyDraft,
  lengthIn: answered(48),
  depthIn: answered(11.25),
  load: answered({ totalLb: 160, distribution: "uniform" as const, basis: "user_stated" as const }),
  studPositionsIn: answered([8, 24, 40]),
  hardwareName: answered("My rod"),
  loadRatingLb: answered(100),
  ratingBasis: answered("per_rod" as const),
  ratedDepthIn: answered(12),
  ratedMomentLbIn: unknown,
  rodDiameterIn: answered(0.75),
  rodLengthInsideShelfIn: answered(6),
  tools: answered([]),
  budgetUsd: unknown,
};
const { revision: _revision, ...example } = workedExample(0.75).design;
const good = {
  ...example,
  mountingPoints: example.mountingPoints.map((point) => ({ ...point, hardwareId: "user-hardware" })),
};
const offStud = {
  ...good,
  mountingPoints: good.mountingPoints.map((point, i) => (i === 2 ? { ...point, xIn: 38 } : point)),
};

const post = (body: unknown, init: RequestInit = {}): Request =>
  new Request("http://localhost/api", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
    ...init,
  });

function connecting(...replies: Parameters<typeof fakeFetch>) {
  const { fetch, sent } = fakeFetch(...replies);
  return { connect: () => connectClaude({ ANTHROPIC_API_KEY: FAKE_KEY }, { fetch }), sent };
}

const readEvents = async (response: Response) => {
  const text = await response.text();
  expect(text).not.toContain(FAKE_KEY);
  return text.trimEnd().split("\n").map((line) => JSON.parse(line));
};

const log = vi.spyOn(console, "error");
beforeEach(() => {
  log.mockReset();
});

describe("connecting", () => {
  it.each([[{}], [{ ANTHROPIC_API_KEY: "" }], [{ ANTHROPIC_API_KEY: "  " }]])(
    "returns a typed error without a key: %o",
    (env) => {
      expect(connectClaude(env)).toMatchObject({ ok: false, error: { code: "missing_api_key" } });
    },
  );

  it("rejects a malformed key without repeating it", () => {
    const connection = connectClaude({ ANTHROPIC_API_KEY: "two words" });
    expect(connection).toMatchObject({ ok: false, error: { code: "invalid_api_key" } });
    expect(JSON.stringify(connection)).not.toContain("two words");
  });

  it("sends the key only in its header, and uses the chosen model", async () => {
    const { fetch, sent } = fakeFetch(toolReply("submit_brief_answers", extraction()));
    const env = { ANTHROPIC_API_KEY: FAKE_KEY, SHOP_FOREMAN_MODEL: "claude-sonnet-5-6" };
    const connection = connectClaude(env, { fetch });
    if (!connection.ok) throw new Error("expected a connection");
    expect(JSON.stringify(connection)).not.toContain(FAKE_KEY);
    await connection.provider.extractBrief({ message: "hi", asked: null });
    // Which header carries the key is up to the SDK.
    const values = [...sent[0]!.headers.values()].filter((value) => value.includes(FAKE_KEY));
    expect(values).toHaveLength(1);
    expect(sent[0]!.body.model).toBe("claude-sonnet-5-6");
    expect(JSON.stringify(sent[0]!.body)).not.toContain(FAKE_KEY);
  });
});

describe.each([
  ["/api/brief", postBrief, { message: "48 in long", draft: emptyDraft, asked: null }],
  ["/api/design", postDesign, { draft: fullDraft }],
])("%s", (_path, POST, valid) => {
  it("says that the key is missing", async () => {
    const response = await POST(post(valid));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: { code: "missing_api_key" } });
  });

  it.each<[string, Request, number, string]>([
    ["text that isn't JSON", post("{"), 400, "invalid_request"],
    ["an empty body", post(""), 400, "invalid_request"],
    ["an unexpected field", post({ ...valid, verdict: "pass" }), 400, "invalid_request"],
    ["a draft that isn't one", post({ ...valid, draft: {} }), 400, "invalid_request"],
    ["a body over the limit", post(" ".repeat(MAX_BODY_BYTES + 1)), 413, "too_large"],
    // What a form on another website could send without permission.
    [
      "another content type",
      post(valid, { headers: { "content-type": "text/plain" } }),
      415,
      "unsupported_media_type",
    ],
  ])("rejects %s", async (_name, request, status, code) => {
    const response = await POST(request);
    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ error: { code } });
  });
});

describe("the brief route", () => {
  const send = (connect: () => ReturnType<typeof connectClaude>, body: object) =>
    handleBrief(post({ message: "48", draft: emptyDraft, asked: null, ...body }), connect);

  it("rejects a message over the limit", async () => {
    const { connect, sent } = connecting();
    expect((await send(connect, { message: "x".repeat(4001) })).status).toBe(400);
    expect(sent).toHaveLength(0);
  });

  it("streams progress, the verified answers, what is missing and the cost", async () => {
    const claims = extraction({
      lengthIn: [{ value: 48, quote: "48 in" }],
      loadLb: [{ value: 200, quote: "heavy books" }],
    });
    const { connect } = connecting(toolReply("submit_brief_answers", claims));
    const response = await send(connect, { message: "48 in long, for heavy books" });
    expect(response.headers.get("content-type")).toContain("application/x-ndjson");
    const [started, finished, ...rest] = await readEvents(response);
    expect(started).toEqual({ type: "started" });
    expect(rest).toEqual([]);
    expect(finished).toMatchObject({
      type: "finished",
      draft: { lengthIn: { status: "answered", value: 48 }, load: { status: "unanswered" } },
      rejected: [{ field: "load", quote: "heavy books" }],
      failure: null,
      // 1,000 x $4 + 200 x $20, per million.
      costUsd: 0.008,
    });
    expect(finished.missing.map(({ field }: { field: string }) => field)).not.toContain("lengthIn");
  });

  it("looks up the question itself", async () => {
    const { connect, sent } = connecting(toolReply("submit_brief_answers", extraction()));
    await readEvents(await send(connect, { asked: "depthIn" }));
    expect(sent[0]!.body.messages[0]!.content).toContain("How deep should the shelf be");
  });

  it("returns the draft unchanged after a failure, and keeps the detail in the log", async () => {
    const { connect } = connecting(httpError(400, "invalid_request_error", "internal words"));
    const [, finished] = await readEvents(await send(connect, { draft: fullDraft }));
    expect(finished).toMatchObject({
      draft: fullDraft,
      failure: { reason: "invalid_request", message: "The model service rejected the request." },
      costUsd: null,
    });
    expect(JSON.stringify(finished)).not.toContain("internal words");
    expect(log.mock.calls.flat().join()).toContain("internal words");
    expect(log.mock.calls.flat().join()).not.toContain(FAKE_KEY);
  });
});

describe("the design route", () => {
  const send = (connect: () => ReturnType<typeof connectClaude>, draft: DraftBrief) =>
    handleDesign(post({ draft }), connect);

  it("makes no call while questions are open", async () => {
    const { connect, sent } = connecting();
    const response = await send(connect, { ...fullDraft, lengthIn: emptyDraft.lengthIn });
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      error: { code: "incomplete_brief", missing: [{ field: "lengthIn" }] },
    });
    expect(sent).toHaveLength(0);
  });

  it("streams every attempt, then the outcome and the cost", async () => {
    const { connect } = connecting(
      toolReply("submit_design", offStud),
      toolReply("submit_design", good),
    );
    const events = await readEvents(await send(connect, fullDraft));
    expect(events.map(({ type }) => type)).toEqual([
      "attempt_started",
      "attempt_finished",
      "attempt_started",
      "attempt_finished",
      "finished",
    ]);
    expect(events[1].attempt.verdict.status).toBe("fail");
    expect(events[4]).toMatchObject({
      outcome: { status: "ready_for_approval", design: { revision: 2 } },
      costUsd: 0.016,
    });
  });

  it("streams a failure without its detail", async () => {
    const { connect } = connecting(httpError(401, "authentication_error"));
    const events = await readEvents(await send(connect, fullDraft));
    expect(events.at(-1)).toMatchObject({
      outcome: { status: "provider_failure", failure: { reason: "authentication" } },
      costUsd: null,
    });
    expect(JSON.stringify(events)).not.toContain('"detail"');
    expect(log).toHaveBeenCalledOnce();
  });

  it("stops the model call when the browser goes away", async () => {
    let aborted = false;
    const { connect, sent } = connecting(
      ({ signal }) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener("abort", () => {
            aborted = true;
            reject(new DOMException("aborted", "AbortError"));
          });
        }),
    );
    const reader = (await send(connect, fullDraft)).body!.getReader();
    expect(new TextDecoder().decode((await reader.read()).value)).toContain("attempt_started");
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    await reader.cancel();
    await vi.waitFor(() => expect(aborted).toBe(true));
    expect(sent).toHaveLength(1);
  });
});
