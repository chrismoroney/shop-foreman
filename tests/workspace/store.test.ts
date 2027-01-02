import { describe, expect, it, vi } from "vitest";
import { exampleMessages } from "@/demo/example-chat";
import { emptyDraft, missingEssentials, type DraftBrief } from "@/domain/intake";
import type { Backend, ReadMessageResult } from "@/workspace/backend";
import { demoBackend } from "@/workspace/demo-backend";
import { describeEnding, isOutdated, nextQuestion, type RunEnding } from "@/workspace/session";
import { activeSession, createWorkspace, initialState, nextExample } from "@/workspace/store";

const answered = <T>(value: T, quote: string | null = null) => ({
  status: "answered" as const,
  value,
  quote,
});

function memoryStorage() {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
}

const unused: Backend = {
  readMessage: () => Promise.reject(new Error("unused")),
  design: () => Promise.reject(new Error("unused")),
  finalPlan: () => Promise.reject(new Error("unused")),
};
const open = (server: Partial<Backend> = {}, storage = memoryStorage()) => {
  const workspace = createWorkspace({
    storage,
    server: { ...unused, ...server },
    demo: demoBackend(0),
  });
  return { workspace, storage, session: () => activeSession(workspace.getState()) };
};

/** Fills in a brief with the form's actions only, without any message. */
function fillIn({ edit, leaveHardwareBlank }: ReturnType<typeof open>["workspace"]) {
  edit("lengthIn", answered(48));
  edit("depthIn", answered(11.25));
  edit("load", answered({ totalLb: 160, distribution: "uniform", basis: "user_stated" }));
  edit("studPositionsIn", { status: "unknown" });
  edit("tools", answered([]));
  edit("budgetUsd", { status: "unknown" });
  leaveHardwareBlank();
}

/** A promise that the test settles. */
function pending<T>() {
  let settle: (value: T) => void = () => {};
  const promise = new Promise<T>((resolve) => {
    settle = resolve;
  });
  return { promise, settle };
}

describe("the chat", () => {
  it("starts with an invitation, then asks code's first open question", async () => {
    const readMessage = vi.fn<Backend["readMessage"]>(async ({ draft }) => ({
      ok: true,
      draft: { ...draft, lengthIn: answered(48, "48 in") },
      rejected: [],
    }));
    const { workspace, session } = open({ readMessage });
    expect(nextQuestion(session()).asked).toBeNull();

    workspace.compose(" 48 in ");
    await workspace.send();
    expect(readMessage.mock.calls[0]![0]).toEqual({ message: "48 in", draft: emptyDraft, asked: null });
    expect(session()).toMatchObject({ composer: "", draft: { lengthIn: { value: 48 } } });
    expect(session().log.map(({ from }) => from)).toEqual(["app", "user", "app"]);
    expect(session().log[2]!.lines).toEqual(["Shelf length: 48 in."]);

    const [first] = missingEssentials(session().draft);
    expect(nextQuestion(session())).toEqual({ asked: first, text: first!.question });
    workspace.compose("10 in");
    await workspace.send();
    expect(readMessage.mock.calls[1]![0].asked).toEqual(first);
  });

  it("follows edits in the form", () => {
    const { workspace, session } = open();
    workspace.edit("lengthIn", answered(48));
    expect(nextQuestion(session()).asked?.field).toBe("depthIn");
    workspace.edit("lengthIn", { status: "unknown" });
    expect(nextQuestion(session()).text).toContain("I can't design a shelf without its length");
  });

  it("keeps the message and the brief after an error, and can try again", async () => {
    const replies: ReadMessageResult[] = [
      { ok: false, message: "The model took too long to reply." },
      { ok: true, draft: emptyDraft, rejected: [] },
    ];
    const { workspace, session } = open({ readMessage: async () => replies.shift()! });
    workspace.compose("hello");
    await workspace.send();
    expect(workspace.getState()).toMatchObject({
      task: null,
      chatError: "The model took too long to reply.",
    });
    expect(session()).toMatchObject({ composer: "hello", log: [], draft: emptyDraft });
    await workspace.send();
    expect(workspace.getState().chatError).toBeNull();
    expect(session().log).toHaveLength(3);
  });

  it("turns an unexpected crash into plain words", async () => {
    const { workspace } = open();
    workspace.compose("hello");
    await workspace.send();
    expect(workspace.getState().chatError).toBe("Something went wrong on this page.");
  });

  it("doesn't send a message that is empty, too long, or sent twice", async () => {
    const reply = pending<ReadMessageResult>();
    const readMessage = vi.fn(() => reply.promise);
    const { workspace } = open({ readMessage });
    await workspace.send();
    workspace.compose("x".repeat(4001));
    await workspace.send();
    expect(workspace.getState().chatError).toContain("4,000");
    expect(readMessage).not.toHaveBeenCalled();

    workspace.compose("hello");
    const sent = workspace.send();
    await workspace.send();
    // The reply would overwrite an edit made now, so there can't be one.
    workspace.edit("lengthIn", answered(48));
    expect(activeSession(workspace.getState()).draft).toEqual(emptyDraft);
    reply.settle({ ok: true, draft: emptyDraft, rejected: [] });
    await sent;
    expect(readMessage).toHaveBeenCalledOnce();
  });

  it("drops a reply that arrives after canceling", async () => {
    const reply = pending<ReadMessageResult>();
    let signal: AbortSignal | undefined;
    const { workspace, session } = open({
      readMessage: (_input, given) => {
        signal = given;
        return reply.promise;
      },
    });
    workspace.compose("hello");
    const sent = workspace.send();
    workspace.cancel();
    expect(signal?.aborted).toBe(true);
    reply.settle({
      ok: true,
      draft: { ...emptyDraft, lengthIn: answered(48) } as DraftBrief,
      rejected: [],
    });
    await sent;
    expect(session()).toMatchObject({ composer: "hello", draft: emptyDraft, log: [] });
    expect(workspace.getState()).toMatchObject({ task: null, chatError: null });
  });
});

describe("the form", () => {
  it("is enough to finish a brief and start a design", async () => {
    const design = vi.fn<Backend["design"]>(async () => ({ status: "not_solved", unresolved: [] }));
    const { workspace, session } = open({ design });
    await workspace.design();
    expect(design).not.toHaveBeenCalled();
    fillIn(workspace);
    expect(missingEssentials(session().draft)).toEqual([]);
    expect(nextQuestion(session()).text).toContain("That's everything I need");
    await workspace.design();
    expect(design).toHaveBeenCalledOnce();
    expect(session().run?.ending).toEqual({ status: "not_solved", unresolved: [] });
    expect(isOutdated(session())).toBe(false);
    workspace.edit("lengthIn", answered(36));
    expect(isOutdated(session())).toBe(true);
  });

  it("says what else an edit cleared", () => {
    const { workspace } = open();
    workspace.edit("hardwareName", answered("A"));
    workspace.edit("loadRatingLb", answered(100));
    expect(workspace.getState().notice).toBeNull();
    workspace.edit("hardwareName", answered("B"));
    expect(workspace.getState().notice).toContain("load rating");
  });
});

describe("a design run", () => {
  it("keeps finished attempts after canceling, and ignores late progress", async () => {
    const ending = pending<RunEnding>();
    let report: Parameters<Backend["design"]>[1] = () => {};
    const { workspace, session } = open({
      design: (_draft, onProgress) => {
        report = onProgress;
        return ending.promise;
      },
    });
    fillIn(workspace);
    const started = workspace.design();
    report({ type: "attempt_started", attempt: 1, maxAttempts: 4 });
    expect(session().run?.current).toEqual({ attempt: 1, maxAttempts: 4 });
    report({ type: "attempt_finished", attempt: { status: "invalid", attempt: 1, issues: [] } });
    report({ type: "attempt_started", attempt: 2, maxAttempts: 4 });
    workspace.cancel();
    report({ type: "attempt_finished", attempt: { status: "invalid", attempt: 2, issues: [] } });
    ending.settle({ status: "ready_for_approval", unresolved: [] });
    await started;
    expect(session().run).toMatchObject({
      attempts: [{ attempt: 1 }],
      current: null,
      ending: { status: "canceled" },
    });
    expect(workspace.getState().task).toBeNull();
  });
});

describe("a refresh", () => {
  it("brings back the brief, the chat and the unsent message", async () => {
    const { workspace, storage, session } = open({
      readMessage: async ({ draft }) => ({ ok: true, draft, rejected: [] }),
    });
    workspace.compose("hello");
    await workspace.send();
    fillIn(workspace);
    workspace.compose("not sent yet");
    expect(open({}, storage).session()).toEqual(session());
  });

  it("marks a run that was going as interrupted, and starts nothing", () => {
    const { workspace, storage } = open({ design: () => new Promise(() => {}) });
    fillIn(workspace);
    void workspace.design();
    const design = vi.fn<Backend["design"]>();
    const { session } = open({ design }, storage);
    expect(session().run?.ending).toEqual({ status: "interrupted" });
    expect(design).not.toHaveBeenCalled();
  });

  it.each(["{", "null", '{"own":{"draft":{}},"demo":null}'])(
    "starts over if the saved state is damaged: %s",
    (saved) => {
      const storage = memoryStorage();
      open({}, storage).workspace.compose("x");
      for (const key of storage.items.keys()) storage.items.set(key, saved);
      expect(open({}, storage).workspace.getState()).toEqual(initialState);
    },
  );

  it("works without storage, and says so", () => {
    const workspace = createWorkspace({ storage: null, server: unused, demo: unused });
    workspace.compose("x");
    expect(workspace.getState()).toMatchObject({ saved: false, own: { composer: "x" } });
  });
});

describe("the demo", () => {
  async function play() {
    const opened = open();
    opened.workspace.startDemo();
    while (nextExample(opened.workspace.getState()) !== null) {
      await opened.workspace.send();
      expect(opened.workspace.getState().chatError).toBeNull();
    }
    return opened;
  }

  it("fills in the whole brief from its messages, with nothing rejected", async () => {
    const { session } = await play();
    expect(session().log).toHaveLength(3 * exampleMessages.length);
    expect(missingEssentials(session().draft)).toEqual([]);
    expect(JSON.stringify(session().log)).not.toMatch(/I didn't/);
    expect(session().draft.hardwareName).toMatchObject({ value: expect.stringMatching(/^made-up/) });
  });

  it("fails real checks first, then passes them", async () => {
    const { workspace, session } = await play();
    await workspace.design();
    const { attempts, ending } = session().run!;
    expect(attempts).toMatchObject([
      { verdict: { status: "fail" }, design: { slab: { thicknessIn: 0.75 } } },
      { verdict: { status: "pass" }, design: { slab: { thicknessIn: 1.5 } } },
    ]);
    // A 3/4 in rod needs a board of at least 1 1/2 in.
    const [first] = attempts;
    const fit = first?.status === "checked" && first.results.find(({ id }) => id === "rod_fit");
    expect(fit).toMatchObject({ status: "fail", actual: 0.75, limit: 0.375 });
    expect(ending?.status).toBe("ready_for_approval");
    expect(describeEnding(ending!, true).text).toContain("made up");
  });

  it("doesn't pass an edited brief just because the script says so", async () => {
    const { workspace, session } = await play();
    workspace.edit("lengthIn", answered(60));
    await workspace.design();
    expect(session().run?.ending?.status).toBe("not_solved");

    workspace.edit("lengthIn", answered(48));
    workspace.edit("hardwareName", { status: "unknown" });
    await workspace.design();
    expect(session().run?.ending?.status).toBe("cannot_verify");
  });

  it("can be canceled", async () => {
    const { workspace, session } = await play();
    const started = workspace.design();
    workspace.cancel();
    await started;
    expect(session().run).toMatchObject({ attempts: [], ending: { status: "canceled" } });
  });

  it("leaves the user's own brief alone, also after a refresh", async () => {
    const { workspace, storage } = open();
    workspace.edit("lengthIn", answered(36));
    workspace.startDemo();
    await workspace.send();
    const again = open({}, storage);
    expect(again.session().draft.lengthIn).toMatchObject({ value: 48 });
    again.workspace.leaveDemo();
    expect(again.session().draft.lengthIn).toEqual(answered(36));
    expect(nextExample(again.workspace.getState())).toBeNull();
  });
});
