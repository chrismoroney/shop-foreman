import { describe, expect, it } from "vitest";
import { workedExample } from "@/demo/worked-example";
import { runChecks, type ReviewInput } from "@/domain/run-checks";
import { CheckId, type Design } from "@/domain/schema";
import { explainUnsolved, type AttemptSummary } from "@/review/explain";

const example = workedExample(0.75);
const invalid = (attempt: number): AttemptSummary => ({ status: "invalid", attempt });

function explain(designs: (Design | null)[], change: Partial<ReviewInput> = {}) {
  const reviewFor = (design: Design): ReviewInput => ({ ...example, ...change, design });
  const attempts = designs.map((design, i): AttemptSummary =>
    design
      ? { status: "checked", attempt: i + 1, design, results: runChecks(reviewFor(design)).results }
      : invalid(i + 1),
  );
  return explainUnsolved(attempts, reviewFor);
}
const thickness = (thicknessIn: number): Design => ({
  ...example.design,
  slab: { ...example.design.slab, thicknessIn },
  parts: example.design.parts.map((part) => ({ ...part, thicknessIn, stockId: "1x12" })),
});
const withRods = (...positionsIn: number[]): Design => ({
  ...example.design,
  mountingPoints: positionsIn.map((xIn, i) => ({ id: `rod-${i + 1}`, xIn, hardwareId: "made-up-rod" })),
});
const heavy = { brief: { ...example.brief, load: { ...example.brief.load, totalLb: 400 } } };

describe("explainUnsolved", () => {
  it("names what failed in the last design, how often, and what the user could change", () => {
    const result = explain([thickness(0.75), withRods(8, 24, 38), example.design, example.design], heavy);
    expect(result.summary).toBe(
      "None of the 4 attempts passed. This is about the last design that was checked, attempt 4.",
    );
    // 400 lb is more than the 300 lb that three made-up 100 lb rods can carry.
    const load = result.failed.find(({ id }) => id === "mount_load");
    expect(load?.text).toMatch(/lb is over the limit of 100 lb\. It failed in all 4 designs/);
    expect(result.failed.map(({ id }) => id)).not.toContain("rod_fit");
    expect(result.failedEarlier).toEqual([
      "Rods fit the slab's thickness",
      // At 400 lb, the uneven rods of attempt 2 put too much on one of them.
      "Droop at the front edge",
      "Rods line up with studs",
    ]);
    const fields = result.changes.map(({ field }) => field);
    expect(fields).toEqual(expect.arrayContaining(["load", "studPositionsIn", "hardwareName"]));
    expect(new Set(fields).size).toBe(fields.length);
    expect(result.missing).toEqual([]);
  });

  it("asks for each missing value once, with every check that needs it", () => {
    const { brief } = example;
    const design = {
      ...example.design,
      mountingPoints: example.design.mountingPoints.map((rod) => ({ ...rod, hardwareId: "unknown" })),
    };
    const result = explain([design], { brief: { ...brief, hardwareId: null }, hardware: [] });
    expect(result.summary).toContain("No check failed, but some couldn't be calculated.");
    expect(result).toMatchObject({ failed: [], changes: [] });
    expect(result.missing).toHaveLength(1);
    expect(result.missing[0]).toMatchObject({ what: "the hardware you want to use", field: "hardwareName" });
    expect(result.missing[0]!.checks).toHaveLength(6);
  });

  it("leaves out a budget that doesn't block", () => {
    expect(explain([withRods(8, 24, 38)]).missing).toEqual([]);
  });

  it("uses the last design that could be checked after an unusable reply", () => {
    const result = explain([withRods(8, 24, 38), null]);
    expect(result.summary).toBe(
      "None of the 2 attempts passed. 1 reply wasn't a usable design. This is about the last design that was checked, attempt 1.",
    );
    expect(result.failed.map(({ id }) => id)).toEqual(["stud_alignment"]);
  });

  it("doesn't blame the brief when nothing could be checked", () => {
    const result = explain([null, null]);
    expect(result.summary).toContain("nothing to check");
    expect(result).toMatchObject({ failed: [], missing: [], changes: [] });
  });

  it("gives the right direction for rods that are too long and too short", () => {
    const [rod] = example.hardware;
    const reach = (value: number) => ({
      hardware: [{ ...rod!, rodLengthInsideShelfIn: { ...rod!.rodLengthInsideShelfIn!, value } }],
    });
    const depthAdvice = (change: Partial<ReviewInput>) =>
      explain([example.design], change)
        .changes.find(({ field }) => field === "depthIn")
        ?.reasons.join();
    expect(depthAdvice(reach(12))).toContain("A deeper shelf");
    const weak = { ...example.brief, load: { ...example.brief.load, totalLb: 4000 } };
    expect(depthAdvice({ ...reach(1), brief: weak })).toContain("A shallower shelf has less wood");
  });

  it("gives reasons only for answers, and never the model's words", () => {
    const design = { ...withRods(8, 24, 38), rationale: "MODEL WORDS", assumptions: ["MODEL WORDS"] };
    expect(JSON.stringify(explain([design], heavy))).not.toContain("MODEL WORDS");
  });

  it("covers a failure of every check without an error", () => {
    const { results } = runChecks(example);
    for (const id of CheckId.options) {
      const broken = results.map((result) =>
        result.id === id
          ? {
              id,
              label: result.label,
              formula: result.formula,
              inputs: [],
              assumptions: [],
              status: "fail" as const,
              actual: 2,
              limit: 1,
              unit: "",
              information: [],
              suggestion: "x",
            }
          : result,
      );
      const attempt = { status: "checked" as const, attempt: 1, design: example.design, results: broken };
      expect(explainUnsolved([attempt], () => example).failed.map((entry) => entry.id)).toEqual([id]);
    }
  });
});
