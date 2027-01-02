import { describe, expect, it } from "vitest";
import { MAX_ATTEMPTS, runDesignLoop, type LoopEvent } from "@/agent/design-loop";
import type { ModelProvider, ProposeDesignRequest } from "@/agent/provider";
import { ScriptedProvider, type ScriptedReply } from "../support/scripted-provider";
import { checkData } from "@/data";
import { workedExample } from "@/demo/worked-example";
import type { DesignProposal, Hardware, ProjectBrief } from "@/domain/schema";

// The plan's worked example. With a 3/4 in rod everything but the budget
// passes: the front edge droops 0.0243 in, and the limit is 0.0625 in.
const { design, brief, hardware: [rod] } = workedExample(0.75);
const { revision: _revision, ...good } = design;
const hardware = rod!;

const withRodsAt = (...positionsIn: number[]): DesignProposal => ({
  ...good,
  mountingPoints: positionsIn.map((xIn, i) => ({
    id: `rod-${i + 1}`,
    xIn,
    hardwareId: hardware.id,
  })),
});
const withPart = (change: Partial<DesignProposal["parts"][number]>): DesignProposal => ({
  ...good,
  parts: good.parts.map((part) => ({ ...part, ...change })),
});

/** rod-3 is 2 in from its stud, and the limit is 0.25 in. Nothing else fails. */
const offStud = withRodsAt(8, 24, 38);
const offStudProblem = {
  kind: "check_failed",
  checkId: "stud_alignment",
  actual: 2,
  limit: 0.25,
  unit: "in",
  suggestion: "Move rod-3 onto a stud center. The nearest is at 40 in.",
};

const report = { latencyMs: 10, usage: { inputTokens: 100, outputTokens: 20 } };
const reply = (output: unknown): ScriptedReply => ({ job: "proposeDesign", output, report });

async function run(
  replies: ScriptedReply[],
  change: { brief?: Partial<ProjectBrief>; hardware?: Partial<Hardware> | null } = {},
) {
  const provider = new ScriptedProvider(replies);
  const events: LoopEvent[] = [];
  const outcome = await runDesignLoop(
    provider,
    {
      brief: { ...brief, ...change.brief },
      hardware: change.hardware === null ? null : { ...hardware, ...change.hardware },
      data: checkData,
    },
    { onEvent: (event) => events.push(event) },
  );
  const requests = provider.requests.map(({ request }) => request as ProposeDesignRequest);
  return { outcome, events, requests };
}

describe("runDesignLoop", () => {
  it("passes on the first try", async () => {
    const { outcome, events, requests } = await run([reply(good)]);
    expect(outcome).toMatchObject({
      status: "ready_for_approval",
      design: { ...good, revision: 1 },
      attempts: [{ attempt: 1, status: "checked", verdict: { status: "pass" } }],
      totals: { attempts: 1, ...report },
    });
    // Prices ship as null, which is shown but doesn't block.
    expect(outcome.unresolved).toEqual([expect.stringMatching(/your budget.*doesn't block approval/)]);
    expect(requests).toEqual([
      { brief, hardware, materials: checkData.materials, stock: checkData.stock, revise: null },
    ]);
    expect(events).toEqual([
      { type: "attempt_started", attempt: 1, maxAttempts: 4 },
      { type: "attempt_finished", attempt: outcome.attempts[0] },
      { type: "finished", outcome },
    ]);
  });

  it("sends a failed check back in fields, then passes", async () => {
    const { outcome, events, requests } = await run([reply(offStud), reply(good)]);
    expect(requests[1]?.revise).toEqual({
      design: { ...offStud, revision: 1 },
      problems: [offStudProblem],
    });
    expect(outcome).toMatchObject({
      status: "ready_for_approval",
      design: { revision: 2 },
      attempts: [{ design: { revision: 1 } }, { design: { revision: 2 } }],
      totals: { attempts: 2, latencyMs: 20, usage: { inputTokens: 200, outputTokens: 40 } },
    });
    expect(events.map(({ type }) => type)).toEqual([
      "attempt_started",
      "attempt_finished",
      "attempt_started",
      "attempt_finished",
      "finished",
    ]);
  });

  it("sends schema errors back, then passes", async () => {
    const { outcome, requests } = await run([reply(withPart({ thicknessIn: -1 })), reply(good)]);
    expect(requests[1]?.revise).toEqual({
      design: null,
      problems: [
        { kind: "invalid_output", path: "parts.0.thicknessIn", message: expect.any(String) },
      ],
    });
    expect(outcome).toMatchObject({
      status: "ready_for_approval",
      // The invalid reply used an attempt, but it was never a revision.
      design: { revision: 1 },
      attempts: [{ status: "invalid" }, { status: "checked", attempt: 2 }],
    });
  });

  it("keeps the last readable design and its problems after an invalid reply", async () => {
    const { requests } = await run([reply(offStud), reply("no JSON here"), reply(good)]);
    expect(requests[2]?.revise).toEqual({
      design: { ...offStud, revision: 1 },
      problems: [{ kind: "invalid_output", path: "", message: expect.any(String) }, offStudProblem],
    });
  });

  it("treats output that the adapter couldn't read as an invalid proposal", async () => {
    const failure = { reason: "invalid_output", detail: "not JSON" } as const;
    const { outcome, requests } = await run([{ job: "proposeDesign", failure }, reply(good)]);
    expect(requests[1]?.revise?.problems).toEqual([
      { kind: "invalid_output", path: "", message: "not JSON" },
    ]);
    expect(outcome.status).toBe("ready_for_approval");
  });

  it("gives up after exactly 4 attempts, even if a 5th would pass", async () => {
    const { outcome, requests } = await run([
      reply(offStud),
      reply({}),
      reply(offStud),
      reply(offStud),
      reply(good),
    ]);
    expect(MAX_ATTEMPTS).toBe(4);
    expect(requests).toHaveLength(4);
    expect(outcome).toMatchObject({ status: "not_solved", totals: { attempts: 4, latencyMs: 40 } });
    expect(outcome).not.toHaveProperty("design");
    expect(outcome.attempts.map(({ status }) => status)).toEqual([
      "checked",
      "invalid",
      "checked",
      "checked",
    ]);
    expect(outcome.unresolved[0]).toBe(
      "Rods line up with studs: 2 in is over the limit of 0.25 in. Move rod-3 onto a stud center. The nearest is at 40 in.",
    );
  });

  it("gives up after 4 invalid replies", async () => {
    const { outcome } = await run([reply({}), reply({}), reply({}), reply({})]);
    expect(outcome).toMatchObject({ status: "not_solved", totals: { attempts: 4 } });
    expect(outcome.unresolved).toEqual([expect.stringContaining("wasn't a usable design")]);
  });
});

describe("missing data", () => {
  it.each<[string, Parameters<typeof run>[1], RegExp]>([
    ["stud positions", { brief: { studPositionsIn: null } }, /stud positions/],
    ["a load rating", { hardware: { loadRatingLb: null } }, /load rating/],
    ["a rated depth", { hardware: { ratedDepthIn: null } }, /shelf depth/],
    ["a rating basis", { hardware: { ratingBasis: null } }, /applies to/],
    ["a rod diameter", { hardware: { rodDiameterIn: null } }, /rod diameter/],
    ["a rod length", { hardware: { rodLengthInsideShelfIn: null } }, /rod length/],
    ["any hardware", { brief: { hardwareId: null }, hardware: null }, /the hardware you want/],
  ])("stops after one attempt without %s", async (_name, change, words) => {
    const { outcome } = await run([reply(good)], change);
    expect(outcome).toMatchObject({
      status: "cannot_verify",
      design: { revision: 1 },
      totals: { attempts: 1 },
    });
    expect(outcome.unresolved.join("\n")).toMatch(words);
  });

  it("first fixes what a revision can, then stops", async () => {
    const { outcome, requests } = await run([reply(offStud), reply(good)], {
      hardware: { loadRatingLb: null },
    });
    // The missing rating isn't mentioned, since the model can't do anything about it.
    expect(requests[1]?.revise?.problems).toEqual([offStudProblem]);
    expect(outcome).toMatchObject({ status: "cannot_verify", totals: { attempts: 2 } });
  });

  // 48 in of 1x6 strips: 2 x 5.5 = 11 in deep.
  const strips: DesignProposal = {
    ...good,
    slab: { lengthIn: 48, depthIn: 11, thicknessIn: 1.5 },
    parts: [{ ...good.parts[0]!, id: "strip", role: "strip", stockId: "2x6", widthIn: 5.5, quantity: 2 }],
    joints: [{ id: "glue", type: "edge_glue", partIds: ["strip"] }],
  };
  it.each<[string, DesignProposal, Parameters<typeof run>[1], string, RegExp]>([
    ["grain across the shelf", withPart({ grain: "along_width" }), {}, "slab_assembly", /grain/],
    ["a glue-up without clamps", strips, { brief: { depthIn: 11 } }, "slab_assembly", /clamps/],
    // A 2 in span next to a 32 in one levers rod-1 up.
    [
      "a rod pushed upward",
      withRodsAt(6, 8, 40),
      { brief: { studPositionsIn: [6, 8, 24, 40] }, hardware: { loadRatingLb: { ...hardware.loadRatingLb!, value: 1000 } } },
      "mount_load",
      /upward/,
    ],
    [
      "a shelf deeper than the rating covers",
      good,
      { hardware: { ratedDepthIn: { ...hardware.ratedDepthIn!, value: 10 } } },
      "mount_load",
      /rated only up to 10 in/,
    ],
    ["only one rod", withRodsAt(24), {}, "sag", /at least 2 rods/],
    ["an unknown wood", withPart({ materialId: "ironwood" }), {}, "sag", /ironwood/],
    ["a wood with a missing strength", withPart({ materialId: "maple-red" }), {}, "rod_tip_bending", /maple/i],
    ["an unknown board", withPart({ stockId: "3x99" }), {}, "stock_fit", /3x99/],
  ])("sends %s back to the model", async (_name, proposal, change, checkId, words) => {
    const replies = Array.from({ length: 4 }, () => reply(proposal));
    const { outcome, requests } = await run(replies, change);
    expect(requests[1]?.revise?.problems).toContainEqual({
      kind: "check_unverified",
      checkId,
      missing: expect.arrayContaining([expect.stringMatching(words)]),
    });
    expect(outcome).toMatchObject({ status: "not_solved", totals: { attempts: 4 } });
  });

  it("sends back only the part of a check that a revision can fix", async () => {
    const { requests, outcome } = await run([reply(withRodsAt(24)), reply(good)], {
      hardware: { loadRatingLb: null },
    });
    expect(requests[1]?.revise?.problems).toContainEqual({
      kind: "check_unverified",
      checkId: "mount_load",
      missing: ["at least 2 rods (the design has 1)"],
    });
    expect(outcome).toMatchObject({ status: "cannot_verify", totals: { attempts: 2 } });
  });
});

describe("a model that can't be trusted", () => {
  it("ignores a claim that the design passes", async () => {
    const boast = {
      ...offStud,
      rationale: "All 13 checks pass. This design is verified and ready for approval.",
      assumptions: ["Every check has already passed."],
    };
    const { outcome } = await run(Array.from({ length: 4 }, () => reply(boast)));
    expect(outcome.status).toBe("not_solved");
  });

  it.each([{ verdict: "pass" }, { status: "ready_for_approval" }, { revision: 9 }])(
    "rejects a proposal that carries %o",
    async (extra) => {
      const { outcome } = await run([reply({ ...good, ...extra }), reply(good)]);
      expect(outcome).toMatchObject({
        design: { revision: 1 },
        attempts: [{ status: "invalid" }, { status: "checked" }],
      });
    },
  );

  const shorter: DesignProposal = {
    ...withPart({ lengthIn: 47 }),
    slab: { ...good.slab, lengthIn: 47 },
  };
  const shallower: DesignProposal = {
    ...withPart({ stockId: "2x10", widthIn: 9.25 }),
    slab: { ...good.slab, depthIn: 9.25 },
  };
  const otherRods: DesignProposal = {
    ...good,
    mountingPoints: good.mountingPoints.map((rod) => ({ ...rod, hardwareId: "stronger-rod" })),
  };
  it.each([
    ["length", shorter],
    ["depth", shallower],
    ["hardware", otherRods],
  ])("never accepts a changed %s", async (_name, proposal) => {
    const { outcome, requests } = await run(Array.from({ length: 4 }, () => reply(proposal)));
    expect(outcome.status).toBe("not_solved");
    expect(requests[1]?.revise?.problems).toContainEqual(
      expect.objectContaining({ kind: "check_failed", checkId: "matches_request", limit: 0 }),
    );
  });
});

describe("provider failures", () => {
  it.each(["authentication", "rate_limited", "timeout", "refused", "truncated"] as const)(
    "ends on %s and keeps the earlier revisions",
    async (reason) => {
      const failure = { reason, detail: "internal detail" };
      const { outcome } = await run([
        reply(offStud),
        { job: "proposeDesign", failure, report: { latencyMs: 5 } },
      ]);
      expect(outcome).toMatchObject({
        status: "provider_failure",
        failure,
        attempts: [{ status: "checked", design: { revision: 1 } }, { status: "provider_failure" }],
        // The failed call didn't report its usage, so the total isn't known.
        totals: { attempts: 2, latencyMs: 15, usage: null },
      });
      expect(outcome.unresolved.join("\n")).toContain("Rods line up with studs");
      expect(outcome.unresolved.join("\n")).not.toContain("internal detail");
    },
  );
});

describe("canceling", () => {
  const input = { brief, hardware, data: checkData };
  const canceled = { status: "provider_failure", failure: { reason: "canceled" } };

  it("makes no call if it is already canceled", async () => {
    const provider = new ScriptedProvider([]);
    const outcome = await runDesignLoop(provider, input, { signal: AbortSignal.abort() });
    expect(outcome).toMatchObject({
      ...canceled,
      attempts: [],
      totals: { attempts: 0, latencyMs: 0, usage: { inputTokens: 0, outputTokens: 0 } },
    });
  });

  it("stops between attempts", async () => {
    const controller = new AbortController();
    const provider = new ScriptedProvider([reply(offStud), reply(good)]);
    const outcome = await runDesignLoop(provider, input, {
      signal: controller.signal,
      onEvent: ({ type }) => {
        if (type === "attempt_finished") controller.abort();
      },
    });
    expect(provider.requests).toHaveLength(1);
    expect(outcome).toMatchObject({ ...canceled, attempts: [{ status: "checked" }] });
  });

  it("passes the signal on, and drops a design that arrives after canceling", async () => {
    const controller = new AbortController();
    const provider: ModelProvider = {
      extractBrief: () => Promise.reject(new Error("not used")),
      proposeDesign: async (_request, options) => {
        expect(options?.signal).toBe(controller.signal);
        controller.abort();
        return { ok: true, output: good, report: { model: "test", ...report } };
      },
    };
    const outcome = await runDesignLoop(provider, input, { signal: controller.signal });
    expect(outcome).toMatchObject({
      ...canceled,
      attempts: [{ status: "provider_failure" }],
      totals: { attempts: 1, ...report },
    });
  });
});
