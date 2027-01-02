import { describe, expect, it, vi } from "vitest";
import type { FinalPlan } from "@/approval/final-plan";
import { hashRevision } from "@/approval/revision";
import { handlePlan } from "@/server/plan-handler";
import type { Backend, FinalPlanResult } from "@/workspace/backend";
import { demoBackend } from "@/workspace/demo-backend";
import { serverBackend } from "@/workspace/server-backend";
import { approvable, describeEnding } from "@/workspace/session";
import { activeSession, createWorkspace, nextExample } from "@/workspace/store";

const answered = <T>(value: T) => ({ status: "answered" as const, value, quote: null });

/** The page's backend with the real plan route behind it. */
const { finalPlan } = serverBackend(async (path, init) =>
  handlePlan(new Request(`http://localhost${String(path)}`, init)),
);

function memoryStorage() {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
}

function open(storage = memoryStorage(), plan: Backend["finalPlan"] = finalPlan) {
  const backend = demoBackend(0, { finalPlan: plan });
  const workspace = createWorkspace({ storage, server: backend, demo: backend });
  return { workspace, storage, session: () => activeSession(workspace.getState()) };
}

/** Plays the demo up to the design that passes. */
async function played(plan?: Backend["finalPlan"]) {
  const opened = open(memoryStorage(), plan);
  const { workspace, session } = opened;
  workspace.startDemo();
  while (nextExample(workspace.getState()) !== null) await workspace.send();
  await workspace.design();
  const shownHash = () => hashRevision(approvable(session())!.revision);
  return { ...opened, shownHash };
}

async function approved() {
  const opened = await played();
  expect(await opened.workspace.approve(await opened.shownHash())).toBeNull();
  expect(opened.session().approved).not.toBeNull();
  return opened;
}

describe("approving", () => {
  it("offers only the revision that passed, and approves nothing by itself", async () => {
    const { session } = await played();
    expect(approvable(session())).toMatchObject({ attempt: 2, revision: { design: { revision: 2 } } });
    expect(session().approved).toBeNull();
  });

  it("keeps the server's plan for the revision that was shown", async () => {
    const { workspace, session, shownHash } = await approved();
    expect(session().approved).toMatchObject({
      hash: await shownHash(),
      revision: { design: { revision: 2 }, brief: { load: { totalLb: 160 } } },
    });
    expect(workspace.getState().task).toBeNull();
    const words = describeEnding(session().run!.ending!, true, true).text;
    expect(words).toContain("You approved");
    expect(words).toContain("made up");
  });

  it("offers nothing when no attempt passed, or the brief has changed since", async () => {
    const plan = vi.fn<Backend["finalPlan"]>();
    const { workspace, session, shownHash } = await played(plan);
    const hash = await shownHash();
    workspace.edit("load", answered({ totalLb: 400, distribution: "uniform", basis: "user_stated" }));
    expect(approvable(session())).toBeNull();
    expect(await workspace.approve(hash)).toContain("no design to approve");
    await workspace.design();
    expect(session().run?.ending?.status).toBe("not_solved");
    expect(approvable(session())).toBeNull();

    workspace.edit("load", answered({ totalLb: 160, distribution: "uniform", basis: "user_stated" }));
    workspace.edit("loadRatingLb", { status: "unknown" });
    await workspace.design();
    expect(session().run?.ending?.status).toBe("cannot_verify");
    expect(approvable(session())).toBeNull();
    expect(plan).not.toHaveBeenCalled();
  });

  it("is refused if the screen showed something else", async () => {
    const { workspace, session } = await played();
    expect(await workspace.approve("0".repeat(64))).toContain("isn't the revision");
    expect(session().approved).toBeNull();
    expect(workspace.getState().task).toBeNull();
  });

  it("is refused by the server if the saved verdict was edited", async () => {
    const { storage } = await played();
    const [[key, text]] = [...storage.items] as [[string, string]];
    const saved = JSON.parse(text);
    saved.demo.run.attempts[0].verdict = { status: "pass", failed: [], unverified: [] };
    saved.demo.run.attempts.pop();
    storage.setItem(key, JSON.stringify(saved));

    const { workspace, session } = open(storage);
    const fake = approvable(session());
    expect(fake?.attempt).toBe(1);
    expect(await workspace.approve(await hashRevision(fake!.revision))).toContain("doesn't pass");
    expect(session().approved).toBeNull();
  });

  it("locks the brief while it waits, and drops a plan that arrives after canceling", async () => {
    let settle: (result: FinalPlanResult) => void = () => {};
    const { workspace, session, shownHash } = await played(
      () => new Promise((resolve) => (settle = resolve)),
    );
    const plan = (await approved()).session().approved!;
    const waiting = workspace.approve(await shownHash());
    workspace.edit("lengthIn", answered(36));
    expect(session().draft.lengthIn).toMatchObject({ value: 48 });
    workspace.cancel();
    settle({ ok: true, plan });
    await waiting;
    expect(session().approved).toBeNull();
  });

  it("doesn't keep a plan for another design", async () => {
    const plan = (await approved()).session().approved!;
    const design = { ...plan.revision.design, rationale: "Another." };
    const other: FinalPlan = { ...plan, revision: { ...plan.revision, design } };
    const { workspace, session, shownHash } = await played(async () => ({ ok: true, plan: other }));
    expect(await workspace.approve(await shownHash())).toContain("another design");
    expect(session().approved).toBeNull();
  });
});

describe("after approval", () => {
  it.each<[string, (workspace: ReturnType<typeof open>["workspace"]) => void]>([
    ["the load", ({ edit }) => edit("load", answered({ totalLb: 161, distribution: "uniform", basis: "user_stated" }))],
    ["the rating", ({ edit }) => edit("loadRatingLb", answered(101))],
    ["the hardware", ({ edit }) => edit("hardwareName", answered("Another"))],
    ["the tools", ({ edit }) => edit("tools", answered([]))],
    ["an answer, by clearing it", ({ edit }) => edit("lengthIn", { status: "unanswered", conflict: null })],
  ])("a change to %s cancels it and says so", async (_what, change) => {
    const { workspace, session } = await approved();
    change(workspace);
    expect(session().approved).toBeNull();
    expect(workspace.getState().notice).toContain("approval is canceled");
  });

  it("stays canceled when the change is undone", async () => {
    const { workspace, session } = await approved();
    const before = session().draft.budgetUsd;
    workspace.edit("budgetUsd", answered(50));
    workspace.edit("budgetUsd", before);
    expect(approvable(session())).not.toBeNull();
    expect(session().approved).toBeNull();
  });

  it("a new design run cancels it", async () => {
    const { workspace, session } = await approved();
    const running = workspace.design();
    expect(session().approved).toBeNull();
    await running;
    expect(session().approved).toBeNull();
  });

  it("survives a refresh, but not with a design that was edited in storage", async () => {
    const { storage, session } = await approved();
    expect(open(storage).session().approved).toEqual(session().approved);

    const [[key, text]] = [...storage.items] as [[string, string]];
    const saved = JSON.parse(text);
    saved.demo.run.attempts[1].design.mountingPoints[0].xIn = 9;
    storage.setItem(key, JSON.stringify(saved));
    expect(open(storage).session().approved).toBeNull();
  });
});

describe("the plan request", () => {
  const signal = new AbortController().signal;
  it.each([
    ["an offline server", () => Promise.reject(new TypeError("offline")), /can't be reached/],
    ["a reply that isn't a plan", async () => Response.json({ plan: {} }), /can't read/],
    ["an error page", async () => new Response("<html>", { status: 500 }), /had a problem/],
  ])("explains %s", async (_name, fetch, words) => {
    const { revision, hash } = (await approved()).session().approved!;
    expect(await serverBackend(fetch).finalPlan({ ...revision, hash }, signal)).toEqual({
      ok: false,
      message: expect.stringMatching(words),
    });
  });
});
