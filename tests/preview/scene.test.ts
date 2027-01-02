import { describe, expect, it } from "vitest";
import { workedExample } from "@/demo/worked-example";
import { involvedIn } from "@/domain/involved";
import { runChecks, type ReviewInput } from "@/domain/run-checks";
import type { CheckResult, Design, Part } from "@/domain/schema";
import { buildScene, describeScene, sceneTitle } from "@/preview/scene";

/** The plan's worked example: 48 x 11.25 x 1.5 in, rods at 8, 24 and 40 in, 6 in of each inside. */
const base = workedExample(0.75);

const change = (design: Partial<Design>, rest: Partial<ReviewInput> = {}): ReviewInput => ({
  ...base,
  ...rest,
  design: { ...base.design, ...design },
});
const sceneOf = (review: ReviewInput) => buildScene(review, runChecks(review).results);
const involved = (review: ReviewInput, id: string) => {
  const result = runChecks(review).results.find((entry) => entry.id === id);
  if (result?.status !== "fail") throw new Error(`${id} did not fail`);
  return involvedIn(review, result);
};

const slabPart = base.design.parts[0]!;
const strip = (id: string, widthIn: number, rest: Partial<Part> = {}): Part => ({
  ...slabPart,
  id,
  role: "strip",
  widthIn,
  ...rest,
});
/** A glue-up by someone who has the tools for one. */
const glueUp = (...parts: Part[]): ReviewInput =>
  change(
    { parts, joints: [{ id: "glue", type: "edge_glue", partIds: parts.map(({ id }) => id) }] },
    { brief: { ...base.brief, tools: ["table_saw", "clamps"] } },
  );
const rodsAt = (...positions: number[]) =>
  positions.map((xIn, i) => ({ id: `rod-${i + 1}`, xIn, hardwareId: "made-up-rod" }));
const withHardware = (values: object) =>
  change({}, { hardware: [{ ...base.hardware[0]!, ...values }] });

describe("buildScene", () => {
  it("draws the worked example at its real size", () => {
    const scene = sceneOf(base);
    // The left end is x = 0, the wall is z = 0, and y = 0 is the middle of the slab.
    expect(scene.boards).toHaveLength(1);
    expect(scene.boards[0]).toMatchObject({
      center: [24, 0, 5.625],
      size: [48, 1.5, 11.25],
      failed: false,
    });
    expect(scene.rods.map(({ line, diameterIn }) => ({ line, diameterIn }))).toEqual(
      [8, 24, 40].map((x) => ({ line: [[x, 0, 0], [x, 0, 6]], diameterIn: 0.75 })),
    );
    expect(scene.studLines.map(([from, to]) => [from[0], to[0]])).toEqual([[8, 8], [24, 24], [40, 40]]);
    expect(scene.showSlabOutline).toBe(false);
    expect(scene.warnings).toEqual([]);
    expect(scene.failures).toEqual([]);
  });

  it("labels the slab's length, depth and thickness, with lines of that length", () => {
    const scene = sceneOf(base);
    expect(scene.labels.slice(0, 3).map(({ text }) => text)).toEqual([
      "Length 48 in",
      "Depth 11.25 in",
      "Thickness 1.5 in",
    ]);
    const lengths = scene.dimensionLines.map(([a, b]) =>
      Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
    );
    expect(lengths).toEqual([48, 11.25, 1.5]);
  });

  it("lays strips and their copies from the back edge to the front", () => {
    // 3.5 + 3.5 + 4.25 = 11.25
    const scene = sceneOf(glueUp(strip("a", 3.5, { quantity: 2 }), strip("b", 4.25)));
    expect(scene.boards.map(({ partId, copy, center }) => [partId, copy, center[2]])).toEqual([
      ["a", 1, 1.75],
      ["a", 2, 5.25],
      ["b", 1, 9.125],
    ]);
    expect(scene.showSlabOutline).toBe(false);
    expect(scene.labels.map(({ text }) => text)).toContain("a (2 pieces)");
  });

  it("runs the grain lines the way the design says", () => {
    const along = sceneOf(base).boards[0]!.grainLines[0]!;
    expect(along[1][0] - along[0][0]).toBe(48);
    expect(along[1][2]).toBe(along[0][2]);

    const review = change({ parts: [{ ...slabPart, grain: "along_width" }] });
    const across = sceneOf(review).boards[0]!.grainLines[0]!;
    expect(across[1][2] - across[0][2]).toBe(11.25);
    expect(across[1][0]).toBe(across[0][0]);
    expect(describeScene(sceneOf(review)).join(" ")).toContain("grain running from back to front");
  });

  it("outlines the slab when the parts don't fill it", () => {
    const scene = sceneOf(change({ parts: [{ ...slabPart, lengthIn: 47 }] }));
    expect(scene.boards[0]!.size[0]).toBe(47);
    expect(scene.slab.size[0]).toBe(48);
    expect(scene.showSlabOutline).toBe(true);
    expect(scene.warnings[0]).toContain("don't match the slab's size");
  });

  it("draws a rod that is too long past the front edge", () => {
    const length = { ...base.hardware[0]!.rodLengthInsideShelfIn!, value: 14 };
    expect(sceneOf(withHardware({ rodLengthInsideShelfIn: length })).rods[0]!.line[1]).toEqual([8, 0, 14]);
  });

  it("caps an absurd number of pieces and says so", () => {
    const scene = sceneOf(change({ parts: [strip("a", 1, { quantity: 1e9 })] }));
    expect(scene.boards).toHaveLength(500);
    expect(scene.warnings.join(" ")).toContain("first 500 of 1,000,000,000 pieces");
  });
});

describe("what isn't known", () => {
  it("never fills in a rod's diameter", () => {
    const scene = sceneOf(withHardware({ rodDiameterIn: null }));
    expect(scene.rods[0]).toMatchObject({ diameterIn: null, lengthIn: 6, line: [[8, 0, 0], [8, 0, 6]] });
    expect(scene.labels.find(({ id }) => id === "rod-rod-1")).toMatchObject({
      text: "rod-1: size unknown",
      tone: "unknown",
    });
    expect(scene.warnings).toEqual([
      "rod-1, rod-2 and rod-3: diameter unknown, length 6 in. Drawn as a broken line of that length.",
    ]);
  });

  it("says that an unknown length is drawn as a placeholder", () => {
    const scene = sceneOf(withHardware({ rodLengthInsideShelfIn: null }));
    expect(scene.rods[0]).toMatchObject({ diameterIn: 0.75, lengthIn: null });
    expect(scene.warnings[0]).toContain("diameter 0.75 in, not drawn to scale, length unknown");
    expect(scene.warnings[0]).toContain("only a placeholder");
  });

  it("copes with no hardware and no studs", () => {
    const scene = sceneOf(
      change({}, { hardware: [], brief: { ...base.brief, studPositionsIn: null, hardwareId: null } }),
    );
    expect(scene.rods.every(({ diameterIn, lengthIn }) => diameterIn === null && lengthIn === null)).toBe(true);
    expect(scene.studLines).toEqual([]);
    const words = describeScene(scene).join(" ");
    expect(words).toContain("diameter unknown, length inside the shelf unknown");
    expect(words).toContain("Stud positions are unknown");
  });
});

describe("failed checks", () => {
  it("marks the rods in the drawing, its labels and its description", () => {
    const thin = change({
      slab: { ...base.design.slab, thicknessIn: 0.75 },
      parts: [{ ...slabPart, stockId: "1x12", thicknessIn: 0.75 }],
    });
    const scene = sceneOf(thin);
    expect(scene.rods.every(({ failed }) => failed)).toBe(true);
    expect(scene.labels.find(({ id }) => id === "rod-rod-2")).toMatchObject({
      text: "rod-2: fails",
      tone: "fail",
    });
    expect(describeScene(scene)).toContain(
      `Fails "Rods fit the slab's thickness": rod-1, rod-2 and rod-3.`,
    );
    expect(sceneTitle(scene)).toContain("48 × 11.25 × 0.75 in on 3 rods, with");
  });

  it("marks only the rods whose own load is over the limit", () => {
    // Worst R is 61.54 lb at both end rods, and the middle one carries 57.92 lb. A 60 lb rating is between.
    const rating = { ...base.hardware[0]!.loadRatingLb!, value: 60 };
    const review = withHardware({ loadRatingLb: rating });
    expect(involved(review, "mount_load")).toEqual({ partIds: [], rodIds: ["rod-1", "rod-3"] });
    expect(sceneOf(review).rods.map(({ failed }) => failed)).toEqual([true, false, true]);
    // Each one is over on its own with the thinner rod: even 57.92 lb gives about 0.116 in, over 0.0625.
    expect(involved(workedExample(0.5), "front_droop").rodIds).toHaveLength(3);
  });

  it("marks only the rods that miss a stud", () => {
    expect(involved(change({ mountingPoints: rodsAt(8, 25, 40) }), "stud_alignment").rodIds).toEqual(["rod-2"]);
  });

  it("marks the parts that are the wrong size or can't be cut", () => {
    const short = glueUp(strip("a", 5.625), strip("b", 5.625, { lengthIn: 47 }));
    expect(involved(short, "slab_assembly").partIds).toEqual(["b"]);
    const narrow = glueUp(strip("a", 5.625), strip("b", 4));
    expect(involved(narrow, "slab_assembly").partIds).toEqual(["a", "b"]);

    const tooThick = glueUp(strip("a", 11.25, { stockId: "1x12" }), strip("b", 11.25));
    expect(involved(tooThick, "stock_fit").partIds).toEqual(["a"]);
  });

  it("marks what differs from the request", () => {
    const shorter = change({}, { brief: { ...base.brief, lengthIn: 60 } });
    expect(involved(shorter, "matches_request")).toEqual({ partIds: ["slab"], rodIds: [] });
    const [first, ...others] = base.design.mountingPoints;
    const mixed = change({ mountingPoints: [{ ...first!, hardwareId: "other" }, ...others] });
    expect(involved(mixed, "matches_request")).toEqual({ partIds: [], rodIds: ["rod-1"] });
  });

  it("marks the slab when it sags", () => {
    // One 46 in span of a 3/4 in board.
    const scene = sceneOf(
      change({
        slab: { ...base.design.slab, thicknessIn: 0.75 },
        parts: [{ ...slabPart, thicknessIn: 0.75 }],
        mountingPoints: rodsAt(1, 47),
      }),
    );
    expect(scene.boards[0]!.failed).toBe(true);
    expect(scene.labels.map(({ text }) => text)).toContain("slab: fails");
  });

  it("says when a failure isn't about any one part", () => {
    const overBudget: CheckResult = {
      id: "budget",
      label: "Cost",
      formula: "total price <= budget",
      inputs: [],
      assumptions: [],
      information: [],
      status: "fail",
      actual: 2,
      limit: 1,
      unit: "USD",
      suggestion: "Spend less.",
    };
    const scene = buildScene(base, [overBudget]);
    expect(scene.boards[0]!.failed).toBe(false);
    expect(describeScene(scene).join(" ")).toContain("isn't about one part or rod");
  });
});
