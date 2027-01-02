import { beforeEach, describe, expect, it, vi } from "vitest";
import { exampleDesign, exampleMessages } from "@/demo/example-chat";
import { emptyDraft, type DraftBrief } from "@/domain/intake";
import { handleBrief } from "@/server/brief-handler";
import { connectClaude } from "@/server/claude";
import { handleDesign } from "@/server/design-handler";
import type { DesignProgress } from "@/workspace/backend";
import { demoBackend } from "@/workspace/demo-backend";
import { serverBackend } from "@/workspace/server-backend";
import { activeSession, createWorkspace, nextExample } from "@/workspace/store";
import { FAKE_KEY, fakeFetch, httpError, toolReply } from "../support/fake-claude";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

/** The page's backend wired to the real routes, with only Claude faked. */
function wired(...replies: Parameters<typeof fakeFetch>) {
  const claude = fakeFetch(...replies);
  const connect = () => connectClaude({ ANTHROPIC_API_KEY: FAKE_KEY }, { fetch: claude.fetch });
  return serverBackend(async (path, init) => {
    const request = new Request(`http://localhost${String(path)}`, init);
    return path === "/api/brief" ? handleBrief(request, connect) : handleDesign(request, connect);
  });
}
const replying = (body: BodyInit | null, init?: ResponseInit) =>
  serverBackend(async () => new Response(body, init));

const signal = new AbortController().signal;
const [example] = exampleMessages;
const message = { message: example!.message, draft: emptyDraft, asked: null };

async function completeDraft(): Promise<DraftBrief> {
  const demo = demoBackend(0);
  const workspace = createWorkspace({ storage: null, server: demo, demo });
  workspace.startDemo();
  while (nextExample(workspace.getState()) !== null) await workspace.send();
  return activeSession(workspace.getState()).draft;
}

describe("the server backend with the real routes", () => {
  it("reads a message", async () => {
    const backend = wired(toolReply("submit_brief_answers", example!.extraction));
    expect(await backend.readMessage(message, signal)).toMatchObject({
      ok: true,
      draft: { lengthIn: { value: 48, quote: "48 in long" } },
      rejected: [],
    });
  });

  it("keeps the reason a claim was rejected", async () => {
    const claims = { ...example!.extraction, loadLb: [{ value: 200, quote: "heavy books" }] };
    const backend = wired(toolReply("submit_brief_answers", claims));
    expect(await backend.readMessage(message, signal)).toMatchObject({
      ok: true,
      rejected: [{ field: "load", quote: "heavy books", reason: "number_not_in_quote" }],
    });
  });

  it("passes on each attempt as it happens, then the ending", async () => {
    const backend = wired(
      toolReply("submit_design", exampleDesign("user-hardware", false)),
      toolReply("submit_design", exampleDesign("user-hardware", true)),
    );
    const progress: DesignProgress[] = [];
    const ending = await backend.design(
      await completeDraft(),
      (event) => progress.push(event),
      signal,
    );
    expect(progress).toMatchObject([
      { type: "attempt_started", attempt: 1, maxAttempts: 4 },
      { type: "attempt_finished", attempt: { verdict: { status: "fail" } } },
      { type: "attempt_started", attempt: 2 },
      { type: "attempt_finished", attempt: { verdict: { status: "pass" } } },
    ]);
    expect(ending.status).toBe("ready_for_approval");
  });

  it("explains a failed call in plain words", async () => {
    const words = "The model service didn't accept the app's credentials.";
    const error = () => httpError(401, "authentication_error");
    expect(await wired(error()).readMessage(message, signal)).toEqual({ ok: false, message: words });
    const progress = vi.fn();
    expect(await wired(error()).design(await completeDraft(), progress, signal)).toEqual({
      status: "failed",
      message: words,
    });
    // The failed call isn't an attempt worth showing.
    expect(progress).toHaveBeenCalledOnce();
  });
});

describe("the server backend when something goes wrong", () => {
  it.each([
    [
      "an offline server",
      serverBackend(() => Promise.reject(new TypeError("fetch failed"))),
      /can't be reached/,
    ],
    [
      "an error with a message",
      replying(JSON.stringify({ error: { code: "x", message: "No key." } }), { status: 503 }),
      /^No key\.$/,
    ],
    ["an error page", replying("<html>", { status: 500 }), /had a problem/],
    ["a stream that stops early", replying('{"type":"started"}\n{"type":"fin'), /was lost/],
    ["a line that isn't JSON", replying("oops\n"), /can't read/],
    ["an unknown event", replying('{"type":"surprise"}\n'), /can't read/],
    ["an error in the stream", replying('{"type":"error","message":"Broken."}\n'), /^Broken\.$/],
  ])("handles %s", async (_name, backend, words) => {
    const result = await backend.readMessage(message, signal);
    expect(result).toEqual({ ok: false, message: expect.stringMatching(words) });
  });

  it("never shows a result that contradicts its own numbers", async () => {
    const result = {
      id: "sag",
      label: "Sag",
      formula: "f",
      inputs: [],
      assumptions: [],
      actual: 2,
      limit: 1,
      unit: "in",
      information: [],
      status: "pass",
    };
    const attempt = {
      status: "checked",
      attempt: 1,
      design: { ...exampleDesign("user-hardware", true), revision: 1 },
      results: [result],
      verdict: { status: "pass", failed: [], unverified: [] },
    };
    const backend = replying(`${JSON.stringify({ type: "attempt_finished", attempt })}\n`);
    expect(await backend.design(emptyDraft, () => {}, signal)).toMatchObject({
      status: "failed",
      message: expect.stringMatching(/can't read/),
    });
  });
});
