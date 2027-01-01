import { describe, expect, it } from "vitest";
import { checkData, hardwareCatalog } from "@/data";
import { workedExample } from "@/demo/worked-example";
import { makeBuildPlan, type BuildPlan } from "@/domain/build-plan";
import { runChecks, type ReviewInput } from "@/domain/run-checks";
import { sampleBrief, sampleDesign } from "@/domain/sample";
import { CheckId, CheckResult, Design, ProjectBrief } from "@/domain/schema";

const sample: ReviewInput = {
  ...checkData,
  design: Design.parse(sampleDesign),
  brief: ProjectBrief.parse(sampleBrief),
  hardware: hardwareCatalog,
};

function documentsOf({ documents }: BuildPlan) {
  if (!documents) throw new Error("expected documents");
  return documents;
}
const textOf = (plan: BuildPlan) =>
  documentsOf(plan)
    .steps.flatMap(({ title, details }) => [title, ...details])
    .join("\n");

describe("runChecks", () => {
  it("runs every check once, in the plan's order", () => {
    const { results } = runChecks(sample);
    // Typed out from the table in docs/plan.md.
    expect(results.map(({ id }) => id)).toEqual([
      "matches_request",
      "slab_assembly",
      "sag",
      "overhang_sag",
      "wood_bending",
      "rod_fit",
      "front_droop",
      "rod_tip_bending",
      "mount_load",
      "mount_moment",
      "stud_alignment",
      "stock_fit",
      "budget",
    ]);
    for (const result of results) CheckResult.parse(result);
  });

  it("gives the worked example's verdict for each rod diameter", () => {
    // Only front_droop depends on the diameter: 0.1231 in fails and 0.0243 in passes.
    expect(runChecks(workedExample(0.5)).verdict).toEqual({
      status: "fail",
      failed: ["front_droop"],
      unverified: [],
    });
    const { verdict, results } = runChecks(workedExample(0.75));
    expect(verdict).toEqual({ status: "pass", failed: [], unverified: [] });
    expect(results.at(-1)).toMatchObject({ id: "budget", status: "cannot_verify" });
  });

  it("fails a sound 32 in shelf when 48 in was asked for", () => {
    // Rods at 8 and 24 are on two of the studs, and every structural check passes:
    //   weight 32 x 11.25 x 1.5 / 1728 x 29.35296 = 9.1728 lb, R = (160 + 9.1728) / 2 = 84.6 of 100 lb
    const base = workedExample(0.75);
    const design = Design.parse({
      ...base.design,
      slab: { ...base.design.slab, lengthIn: 32 },
      parts: base.design.parts.map((part) => ({ ...part, lengthIn: 32 })),
      mountingPoints: base.design.mountingPoints.slice(0, 2),
    });
    const { verdict, results } = runChecks({ ...base, design });
    expect(verdict).toEqual({ status: "fail", failed: ["matches_request"], unverified: [] });
    expect(results[0]).toMatchObject({
      actual: 1,
      limit: 0,
      suggestion: expect.stringContaining("32 in long, not 48 in"),
    });
    // The same shelf passes for someone who asked for it.
    const brief = { ...base.brief, lengthIn: 32, studPositionsIn: [8, 24] };
    expect(runChecks({ ...base, design, brief }).verdict.status).toBe("pass");
  });

  it("can't verify the sample, whose hardware has no data", () => {
    expect(runChecks(sample).verdict).toEqual({
      status: "cannot_verify",
      failed: [],
      unverified: ["rod_fit", "front_droop", "rod_tip_bending", "mount_load", "mount_moment"],
    });
  });

  it("lets every check report on a design with nothing known", () => {
    const { results, verdict } = runChecks({
      ...sample,
      brief: { ...sample.brief, studPositionsIn: null, tools: [] },
      materials: [],
      stock: [],
      prices: { boards: [], hardware: [] },
    });
    expect(results).toHaveLength(CheckId.options.length);
    expect(verdict.status).toBe("cannot_verify");
  });
});

describe("makeBuildPlan", () => {
  it("is a draft unless the verdict is pass", () => {
    expect(makeBuildPlan(workedExample(0.5)).draft).toBe(true);
    expect(makeBuildPlan(sample).draft).toBe(true);
    expect(makeBuildPlan(workedExample(0.75)).draft).toBe(false);
  });

  it("lists what to buy for the worked example", () => {
    // A 48 in slab fits the shortest board sold, 72 in. Three rods, package size unknown.
    const input = { ...workedExample(0.75), prices: { boards: [], hardware: [] } };
    const { shoppingList } = documentsOf(makeBuildPlan(input));
    expect(shoppingList.priced).toMatchObject([
      { name: "Yellow-poplar 2x12, 72 in long", quantity: 1, unit: "board", price: null },
      { name: "Made-up 0.75 in rod", quantity: 3, unit: "rod", price: null },
    ]);
    expect(shoppingList.supplies).toEqual([]);
  });

  it("orders the steps and gives the worked example's positions", () => {
    const plan = makeBuildPlan(workedExample(0.75));
    expect(documentsOf(plan).steps.map(({ title }) => title)).toEqual([
      "Confirm the studs",
      "Buy and measure the materials",
      "Cut board 1 of 1: Yellow-poplar 2x12, 72 in long",
      "Mark and drill the back edge",
      "Sand and finish",
      "Mount the hardware",
      "Fit the shelf",
    ]);
    const text = textOf(plan);
    expect(text).toContain("Crosscut at 48 in. This frees slab, 48 in long.");
    expect(text).toContain("rod-1 at 8 in, rod-2 at 24 in, rod-3 at 40 in");
    expect(text).toContain("Keep the load to 160 lb");
    expect(text).toContain("6 in into the shelf, measured from its back edge and not counting any part inside the wall");
  });

  it("covers a glue-up: two boards, one rip each, glue, then drilling", () => {
    // Strips 72 x 5 in from 2x6 boards, really 5.5 in wide. Two need
    // 72 + 0.125 + 72 = 144.125 in, over the longest board (144), so two 72 in
    // boards with no crosscut. Depth 5 + 5 = 10.
    const base = workedExample(0.75);
    const slabPart = base.design.parts[0]!;
    const design = Design.parse({
      ...base.design,
      slab: { lengthIn: 72, depthIn: 10, thicknessIn: 1.5 },
      parts: [
        { ...slabPart, id: "strip", role: "strip", stockId: "2x6", lengthIn: 72, widthIn: 5, quantity: 2 },
      ],
      joints: [{ id: "glue-1", type: "edge_glue", partIds: ["strip"] }],
    });
    const plan = makeBuildPlan({
      ...base,
      design,
      brief: { ...base.brief, tools: ["table_saw", "clamps"] },
    });
    const { shoppingList, steps } = documentsOf(plan);
    expect(shoppingList.priced[0]).toMatchObject({
      name: "Yellow-poplar 2x6, 72 in long",
      quantity: 2,
    });
    expect(shoppingList.supplies).toHaveLength(1);
    const text = textOf(plan);
    expect(text).toContain("The rest of the board is strip (1 of 2), 72 in long.");
    expect(text).toContain("Rip strip (2 of 2) to 5 in wide.");
    expect(text).not.toContain("Crosscut at");
    const titles = steps.map(({ title }) => title);
    const glueAt = titles.indexOf("Glue up the slab");
    expect(titles[glueAt - 1]).toContain("Cut board 2 of 2");
    expect(titles[glueAt + 1]).toBe("Mark and drill the back edge");
  });

  it("opens with a stop when a part has no board", () => {
    const base = workedExample(0.75);
    const parts = base.design.parts.map((part) => ({ ...part, lengthIn: 150 }));
    const plan = makeBuildPlan({ ...base, design: { ...base.design, parts } });
    expect(plan.draft).toBe(true);
    expect(documentsOf(plan).steps[0]?.title).toBe("Stop: the cut list is incomplete");
  });

  it("gives no documents, and no crash, for an absurd number of parts", () => {
    const base = workedExample(0.75);
    const parts = base.design.parts.map((part) => ({ ...part, quantity: 1e15 }));
    const plan = makeBuildPlan({ ...base, design: { ...base.design, parts } });
    expect(plan).toMatchObject({ draft: true, documents: null });
  });

  it("leaves the model's own words out of the steps", () => {
    const base = workedExample(0.75);
    const design = { ...base.design, rationale: "MODEL TEXT", assumptions: ["MODEL TEXT"] };
    expect(JSON.stringify(makeBuildPlan({ ...base, design }))).not.toContain("MODEL TEXT");
  });
});
