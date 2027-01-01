import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { ClaudeProvider } from "@/agent/claude/claude-provider";
import { MAX_REQUEST_BYTES } from "@/agent/claude/limits";
import { runDesignLoop } from "@/agent/design-loop";
import { extractBrief } from "@/agent/extract-brief";
import { checkData } from "@/data";
import { workedExample } from "@/demo/worked-example";
import { emptyDraft } from "@/domain/intake";
import { extraction } from "../support/extraction";
import { fakeFetch, httpError, message, thinking, toolReply, toolUse } from "../support/fake-claude";

const { design, brief, hardware: [rod] } = workedExample(0.75);
const { revision: _revision, ...good } = design;
const hardware = rod!;
const offStud = {
  ...good,
  mountingPoints: good.mountingPoints.map((point, i) => (i === 2 ? { ...point, xIn: 38 } : point)),
};

function setUp(...replies: Parameters<typeof fakeFetch>) {
  const { fetch, sent } = fakeFetch(...replies);
  const client = new Anthropic({ apiKey: "test-key-not-real", fetch });
  return { provider: new ClaudeProvider(client, "claude-opus-5-6"), sent };
}
const ask = (provider: ClaudeProvider, signal?: AbortSignal) =>
  provider.extractBrief({ message: "48 in long", asked: null }, signal ? { signal } : {});
const design1 = (provider: ClaudeProvider) =>
  runDesignLoop(provider, { brief, hardware, data: checkData });

describe("the request", () => {
  it("follows the rules for Opus 5.6", async () => {
    const { provider, sent } = setUp(toolReply("submit_brief_answers", extraction()));
    await ask(provider);
    const { url, body } = sent[0]!;
    expect(url).toMatch(/\/v1\/messages$/);
    expect(body).toMatchObject({
      model: "claude-opus-5-6",
      max_tokens: 16_000,
      thinking: { type: "adaptive" },
      output_config: { effort: "medium" },
      // Forcing a tool is a 400 error on this model.
      tool_choice: { type: "auto" },
      tools: [{ name: "submit_brief_answers", strict: true }],
    });
    // These are rejected too.
    for (const field of ["temperature", "top_p", "top_k"]) expect(body).not.toHaveProperty(field);
  });

  it("gives the design prompt IDs and failures, but no rating or strength", async () => {
    const { provider, sent } = setUp(
      toolReply("submit_design", offStud),
      toolReply("submit_design", good),
    );
    expect(await design1(provider)).toMatchObject({ status: "ready_for_approval" });

    const [first, second] = sent.map(({ body }) => JSON.parse(body.messages[0]!.content as string));
    expect(first).toMatchObject({ brief, hardwareIds: [hardware.id], revise: null });
    expect(first.materials).toContainEqual({ id: "yellow-poplar", name: "Yellow-poplar" });
    expect(first.stock).toContainEqual(
      expect.objectContaining({ id: "2x12", actualThicknessIn: 1.5, actualWidthIn: 11.25 }),
    );
    expect(JSON.stringify(first)).not.toMatch(/rating|psi|gravity/i);
    expect(second.revise).toMatchObject({
      design: offStud,
      problems: [{ kind: "check_failed", checkId: "stud_alignment", actual: 2, limit: 0.25 }],
    });
    // Each request stands alone, so there is no history that could be edited.
    for (const { body } of sent) expect(body.messages).toHaveLength(1);
    expect(sent[0]!.body.system).toMatch(/Don't calculate/);
    expect(sent[0]!.body.system).toMatch(/Never say or suggest that a design passes/);
  });

  it("uses a placeholder ID when the hardware is unknown, and never passes", async () => {
    const mountingPoints = good.mountingPoints.map((point) => ({
      ...point,
      hardwareId: "unknown-hardware",
    }));
    const { provider, sent } = setUp(toolReply("submit_design", { ...good, mountingPoints }));
    const unknown = { brief: { ...brief, hardwareId: null }, hardware: null, data: checkData };
    expect(await runDesignLoop(provider, unknown)).toMatchObject({ status: "cannot_verify" });
    expect(sent[0]!.body.messages[0]!.content).toContain('"hardwareIds":["unknown-hardware"]');
  });

  it("is never sent if it is too large to keep the cost ceiling", async () => {
    const { provider, sent } = setUp();
    const result = await provider.extractBrief({ message: "é".repeat(MAX_REQUEST_BYTES / 2), asked: null });
    expect(result).toMatchObject({
      ok: false,
      failure: { reason: "invalid_request" },
      report: { usage: { inputTokens: 0, outputTokens: 0 } },
    });
    expect(sent).toHaveLength(0);
  });
});

describe("stop reasons", () => {
  it("tool_use: returns the input and the reported usage", async () => {
    const answers = extraction({ lengthIn: [{ value: 48, quote: "48 in" }] });
    const { provider } = setUp(toolReply("submit_brief_answers", answers));
    expect(await ask(provider)).toEqual({
      ok: true,
      output: answers,
      report: {
        model: "claude-opus-5-6",
        latencyMs: expect.any(Number),
        usage: { inputTokens: 1000, outputTokens: 200 },
      },
    });
  });

  it("tool_use: still parses the input with Zod", async () => {
    const answers = { ...extraction(), loadRatingLb: [{ value: "100", quote: "x" }] };
    const { provider } = setUp(toolReply("submit_brief_answers", answers));
    const outcome = await extractBrief(provider, { message: "x", draft: emptyDraft, asked: null });
    expect(outcome).toMatchObject({
      ok: false,
      draft: emptyDraft,
      failure: { reason: "invalid_output", issues: [{ path: "loadRatingLb.0.value" }] },
    });
  });

  const call = toolUse("submit_brief_answers", extraction());
  it.each([
    ["no call", []],
    ["two calls", [call, call]],
    ["a call to another tool", [toolUse("submit_design", good)]],
  ])("tool_use with %s: is invalid output", async (_name, content) => {
    const { provider } = setUp(message("tool_use", [thinking, ...content]));
    expect(await ask(provider)).toMatchObject({ ok: false, failure: { reason: "invalid_output" } });
  });

  // Each of these replies carries a complete call, which must not be used.
  it.each([
    ["end_turn", "invalid_output"],
    ["schema_enforcement_failed", "invalid_output"],
    ["max_tokens", "truncated"],
    ["model_context_window_exceeded", "truncated"],
    ["refusal", "refused"],
    ["pause_turn", "unknown"],
    ["stop_sequence", "unknown"],
    ["something_new", "unknown"],
    [null, "unknown"],
  ])("%s: is %s, and its tool call is ignored", async (stopReason, reason) => {
    const { provider, sent } = setUp(message(stopReason, [thinking, call]));
    const result = await ask(provider);
    expect(result).toMatchObject({
      ok: false,
      failure: { reason },
      // It is still billed.
      report: { usage: { inputTokens: 1000, outputTokens: 200 } },
    });
    expect(result).not.toHaveProperty("output");
    expect(sent).toHaveLength(1);
  });

  it("refusal: names the category", async () => {
    const stop_details = { type: "refusal", category: "general_harms", explanation: "Long text" };
    const { provider } = setUp(message("refusal", [], { stop_details }));
    expect(await ask(provider)).toMatchObject({
      failure: { detail: "Refusal category: general_harms." },
    });
  });

  it.each(["end_turn", "schema_enforcement_failed"])(
    "%s: uses up a design attempt, and the next request says why",
    async (stopReason) => {
      const text = { type: "text", text: "Here is a shelf that passes every check." };
      const { provider, sent } = setUp(
        message(stopReason, [thinking, text]),
        toolReply("submit_design", good),
      );
      expect(await design1(provider)).toMatchObject({
        status: "ready_for_approval",
        attempts: [{ status: "invalid" }, { status: "checked" }],
      });
      const { revise } = JSON.parse(sent[1]!.body.messages[0]!.content as string);
      expect(revise.problems).toEqual([
        { kind: "invalid_output", path: "", message: expect.stringContaining("submit_design") },
      ]);
    },
  );

  it("reports unknown usage if caching changed the price", async () => {
    const usage = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 900 };
    const { provider } = setUp(message("tool_use", [call], { usage }));
    expect(await ask(provider)).toMatchObject({ ok: true, report: { usage: null } });
  });
});

describe("errors", () => {
  it.each([
    [429, "rate_limit_error"],
    [500, "api_error"],
    [529, "overloaded_error"],
  ])("retries HTTP %i", async (status, type) => {
    const { provider, sent } = setUp(
      httpError(status, type),
      httpError(status, type),
      toolReply("submit_brief_answers", extraction()),
    );
    expect(await ask(provider)).toMatchObject({ ok: true });
    expect(sent).toHaveLength(3);
  });

  it.each([
    [429, "rate_limit_error", "rate_limited"],
    [529, "overloaded_error", "unavailable"],
    [504, "timeout_error", "timeout"],
  ])("gives up on HTTP %i after 2 retries", async (status, type, reason) => {
    const { provider, sent } = setUp(...[1, 2, 3].map(() => httpError(status, type)));
    expect(await ask(provider)).toMatchObject({
      ok: false,
      failure: { reason },
      report: { model: "claude-opus-5-6", usage: null },
    });
    expect(sent).toHaveLength(3);
  });

  it.each([
    [400, "invalid_request_error", "invalid_request"],
    [401, "authentication_error", "authentication"],
    [402, "billing_error", "invalid_request"],
    [403, "permission_error", "authentication"],
    [404, "not_found_error", "invalid_request"],
  ])("doesn't retry HTTP %i", async (status, type, reason) => {
    const { provider, sent } = setUp(httpError(status, type));
    const result = await ask(provider);
    expect(result).toMatchObject({ ok: false, failure: { reason } });
    expect(sent).toHaveLength(1);
    // The server's words help with a rejected request. Elsewhere they aren't needed.
    const detail = result.ok ? "" : result.failure.detail;
    expect(detail).toContain(type);
    expect(detail.includes("server text")).toBe(reason === "invalid_request");
  });

  it("reports a broken connection without its message", async () => {
    const { fetch } = fakeFetch(new TypeError("secret host"));
    const client = new Anthropic({ apiKey: "test-key-not-real", fetch, maxRetries: 0 });
    expect(await ask(new ClaudeProvider(client, "claude-opus-5-6"))).toMatchObject({
      ok: false,
      failure: { reason: "unavailable", detail: "Couldn't connect." },
    });
  });

  const untilAborted = ({ signal }: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      const abort = () => reject(new DOMException("aborted", "AbortError"));
      if (signal?.aborted) abort();
      else signal?.addEventListener("abort", abort);
    });

  it("reports a timeout", async () => {
    const { fetch } = fakeFetch(untilAborted);
    const client = new Anthropic({ apiKey: "test-key-not-real", fetch, maxRetries: 0, timeout: 5 });
    expect(await ask(new ClaudeProvider(client, "claude-opus-5-6"))).toMatchObject({
      ok: false,
      failure: { reason: "timeout" },
    });
  });

  it("stops when the caller cancels", async () => {
    const { provider, sent } = setUp(untilAborted);
    const stop = new AbortController();
    const pending = ask(provider, stop.signal);
    setTimeout(() => stop.abort(), 5);
    expect(await pending).toMatchObject({ ok: false, failure: { reason: "canceled" } });
    expect(sent).toHaveLength(1);
  });

  it("returns a failure for a reply that isn't a message", async () => {
    const { provider } = setUp(Response.json({ hello: "world" }));
    expect(await ask(provider)).toMatchObject({ ok: false, failure: { reason: "unknown" } });
  });
});
