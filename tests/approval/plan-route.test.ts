import { describe, expect, it } from "vitest";
import { POST } from "@/app/api/plan/route";
import { FinalPlan } from "@/approval/final-plan";
import { hashRevision, type Revision } from "@/approval/revision";
import { workedExample } from "@/demo/worked-example";
import type { Hardware } from "@/domain/schema";

/** The plan's worked example, which passes with a 3/4 in rod and fails with a 1/2 in rod. */
function example(rodDiameterIn: number): Revision & { hardware: Hardware } {
  const { brief, design, hardware } = workedExample(rodDiameterIn);
  return { brief, design, hardware: hardware[0]! };
}
const good = example(0.75);

const heavier: Revision = {
  ...good,
  // R = (400 + 13.76) x 61.54 / 173.76 = 146.5 lb on the worst rod, rated 100 lb.
  brief: { ...good.brief, load: { ...good.brief.load, totalLb: 400 } },
};
const offStud: Revision = {
  ...good,
  design: {
    ...good.design,
    mountingPoints: good.design.mountingPoints.map((rod, i) => (i === 2 ? { ...rod, xIn: 38 } : rod)),
  },
};
const withRating = (value: number): Revision => ({
  ...good,
  hardware: { ...good.hardware, loadRatingLb: { value, source: { kind: "user", note: "test" } } },
});
const unrated: Revision = { ...good, hardware: { ...good.hardware, loadRatingLb: null } };

const post = (body: unknown, type = "application/json") =>
  POST(
    new Request("http://localhost/api/plan", {
      method: "POST",
      headers: { "content-type": type },
      body: JSON.stringify(body),
    }),
  );
const approve = async (revision: Revision) =>
  post({ ...revision, hash: await hashRevision(revision) });

async function expectRefusal(response: Response, status: number, error: object) {
  const body = await response.json();
  expect(body).toMatchObject({ error });
  expect(response.status).toBe(status);
  // No part of a plan may come with a refusal.
  expect(Object.keys(body)).toEqual(["error"]);
}

describe("the plan route", () => {
  it("writes the final plan for a revision that passes", async () => {
    const response = await approve(good);
    expect(response.status).toBe(200);
    const plan = FinalPlan.parse((await response.json()).plan);
    expect(plan.revision).toEqual(good);
    expect(plan.hash).toBe(await hashRevision(good));
    expect(plan.results).toHaveLength(13);
    expect(plan.boards).toMatchObject([
      { name: "Yellow-poplar 2x12, 72 in long", board: { pieces: [{ partId: "slab", lengthIn: 48 }] } },
    ]);
    expect(plan.steps[0]?.title).toBe("Confirm the studs");
    // No prices ship with the project, so there is no total either.
    expect(plan.shoppingList.priced.map(({ price }) => price)).toEqual([null, null]);
    expect(plan.totalUsd).toBeNull();
  });

  it.each<[string, Revision]>([
    ["design", offStud],
    ["load", heavier],
    ["hardware rating", withRating(500)],
    // Harmless or not, it isn't what was approved.
    ["reason given by the model", { ...good, design: { ...good.design, rationale: "Other." } }],
  ])("refuses a changed %s with the approved hash", async (_what, revision) => {
    const response = await post({ ...revision, hash: await hashRevision(good) });
    await expectRefusal(response, 409, { code: "revision_changed" });
  });

  it.each<[string, Revision, string[]]>([
    ["a failing design", example(0.5), ["front_droop"]],
    ["a changed design", offStud, ["stud_alignment"]],
    ["a changed load", heavier, ["mount_load", "mount_moment"]],
    // The worst rod carries 61.54 lb.
    ["a changed hardware rating", withRating(61), ["mount_load"]],
  ])("refuses %s even with the right hash", async (_what, revision, failed) => {
    const response = await approve(revision);
    await expectRefusal(response, 422, {
      code: "not_a_pass",
      message: expect.stringContaining("doesn't pass"),
      verdict: { status: "fail", failed: expect.arrayContaining(failed) },
    });
  });

  it.each<[string, Revision]>([
    ["has no rating", unrated],
    ["isn't known", { ...good, hardware: null }],
    ["isn't the brief's", { ...good, hardware: { ...good.hardware, id: "another-rod" } }],
  ])("refuses a design it can't verify, because the hardware %s", async (_what, revision) => {
    await expectRefusal(await approve(revision), 422, {
      code: "not_a_pass",
      message: expect.stringContaining("can't be verified"),
      verdict: { status: "cannot_verify", failed: [] },
    });
  });

  it("has no place for a verdict, so a fake pass is refused", async () => {
    const failing = example(0.5);
    const hash = await hashRevision(failing);
    const verdict = { status: "pass", failed: [], unverified: [] };
    for (const fake of [{ verdict }, { results: [] }, { design: { ...failing.design, verdict } }]) {
      const response = await post({ ...failing, hash, ...fake });
      await expectRefusal(response, 400, { code: "invalid_request" });
    }
  });

  it("refuses a published source that the app didn't provide", async () => {
    const source = {
      kind: "published" as const,
      title: "Invented",
      url: "https://example.com/",
      locator: "p. 1",
    };
    const hardware = { ...good.hardware, loadRatingLb: { value: 100, source } };
    await expectRefusal(await approve({ ...good, hardware }), 422, { code: "unknown_source" });
  });

  it("refuses an absurd number of parts without hanging", async () => {
    const parts = good.design.parts.map((part) => ({ ...part, quantity: 1e15 }));
    const response = await approve({ ...good, design: { ...good.design, parts } });
    expect(response.status).toBe(422);
  });

  it("refuses a missing or malformed hash, and anything but JSON", async () => {
    await expectRefusal(await post(good), 400, { code: "invalid_request" });
    await expectRefusal(await post({ ...good, hash: "abc" }), 400, { code: "invalid_request" });
    await expectRefusal(await post(good, "text/plain"), 415, { code: "unsupported_media_type" });
  });
});
