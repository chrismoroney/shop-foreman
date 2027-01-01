import { describe, expect, it } from "vitest";
import { lumberDefaults, lumberStock, structuralConstants } from "@/data";
import { checkMatchesRequest, checkSlabAssembly, checkStockFit, checkStudAlignment } from "@/domain/checks";
import { sampleDesign } from "@/domain/sample";
import { CheckResult, Design, type Part, type Tool } from "@/domain/schema";

/** Every result must also satisfy the schema, which rejects contradictory statuses. */
function expectStatus<S extends CheckResult["status"]>(result: CheckResult, status: S) {
  CheckResult.parse(result);
  expect(result.status).toBe(status);
  return result as Extract<CheckResult, { status: S }>;
}

const slabPart = sampleDesign.parts[0]!; // 48 x 11.25 x 1.5 from a 2x12
const strip = (id: string, overrides: Partial<Part> = {}): Part => ({
  ...slabPart,
  id,
  role: "strip",
  stockId: "2x6",
  widthIn: 5.5,
  ...overrides,
});
const glue = (...partIds: string[]): Design["joints"][number] => ({
  id: "glue-1",
  type: "edge_glue",
  partIds,
});

const design = (overrides: Partial<Design> = {}) => Design.parse({ ...sampleDesign, ...overrides });

// Two 2x6 strips, really 5.5 in wide: 5.5 + 5.5 = 11 in deep.
const glueUp = (overrides: Partial<Design> = {}) =>
  design({
    slab: { lengthIn: 48, depthIn: 11, thicknessIn: 1.5 },
    parts: [strip("front"), strip("back")],
    joints: [glue("front", "back")],
    ...overrides,
  });

describe("matches_request", () => {
  const request = { lengthIn: 48, depthIn: 11.25, hardwareId: "example-rod" as string | null };
  const check = (overrides: Partial<Design> = {}, brief: Partial<typeof request> = {}) =>
    checkMatchesRequest({
      design: design(overrides),
      brief: { ...request, ...brief },
      constants: structuralConstants,
    });
  const slab = (lengthIn: number, depthIn: number) => ({
    slab: { lengthIn, depthIn, thicknessIn: 1.5 },
  });

  it("passes with no differences", () => {
    expect(expectStatus(check(), "pass")).toMatchObject({ actual: 0, limit: 0 });
  });

  it("allows each size to be off by exactly the tolerance", () => {
    // |48.01 - 48| = 0.01 and |11.24 - 11.25| = 0.01, both at the limit of 0.01 in
    expectStatus(check(slab(48.01, 11.24)), "pass");
    expect(expectStatus(check(slab(48.011, 11.25)), "fail").actual).toBe(1);
    expect(expectStatus(check(slab(48, 11.239)), "fail").actual).toBe(1);
  });

  it("counts and names every difference", () => {
    // Length, depth, and two of the three rods: 1 + 1 + 2 = 4
    const mountingPoints = [
      { id: "rod-1", xIn: 8, hardwareId: "other-rod" },
      { id: "rod-2", xIn: 24, hardwareId: "example-rod" },
      { id: "rod-3", xIn: 40, hardwareId: "third-rod" },
    ];
    const result = expectStatus(check({ ...slab(47, 10), mountingPoints }), "fail");
    expect(result.actual).toBe(4);
    expect(result.suggestion).toBe(
      "Change the design to match the request: the slab is 47 in long, not 48 in; the slab is 10 in deep, not 11.25 in; rod-1 uses 'other-rod', not 'example-rod'; rod-3 uses 'third-rod', not 'example-rod'.",
    );
  });

  it("can't verify unknown hardware, unless a size is already wrong", () => {
    const missing = "the hardware you want to use";
    expect(expectStatus(check({}, { hardwareId: null }), "cannot_verify").missing).toEqual([missing]);
    for (const size of [slab(44, 11.25), slab(48, 9.25)]) {
      const result = expectStatus(check(size, { hardwareId: null }), "fail");
      expect(result.actual).toBe(1);
      expect(result.suggestion).toContain(`Also needed: ${missing}.`);
    }
  });
});

describe("stud_alignment", () => {
  const check = (rods: number[], studPositionsIn: number[] | null) =>
    checkStudAlignment({
      design: design({
        mountingPoints: rods.map((xIn, i) => ({ id: `rod-${i + 1}`, xIn, hardwareId: "x" })),
      }),
      studPositionsIn,
      constants: structuralConstants,
    });

  it("cannot verify unknown stud positions", () => {
    const { missing } = expectStatus(check([8, 24, 40], null), "cannot_verify");
    expect(missing).toEqual(["stud positions, measured from the shelf's left end"]);
  });

  it("uses the worst rod and its nearest stud", () => {
    // Distances: |8 - 8| = 0, |24.1 - 24| = 0.1, |39 - 40| = 1. Worst is 1 > 0.25.
    const result = expectStatus(check([8, 24.1, 39], [8, 24, 40]), "fail");
    expect(result.actual).toBe(1);
    expect(result.limit).toBe(0.25);
    expect(result.information.map(({ value }) => value)).toEqual([0, 0.1, 1]);
    expect(result.suggestion).toContain("Move rod-3 onto a stud center. The nearest is at 40 in.");
  });

  it("passes at exactly the limit, despite floating-point noise", () => {
    // 0.55 - 0.3 = 0.25, which floating point makes 0.25000000000000006.
    expect(expectStatus(check([0.55], [0.3]), "pass").actual).toBe(0.25);
    // 0.56 - 0.3 = 0.26
    expect(expectStatus(check([0.56], [0.3]), "fail").actual).toBe(0.26);
  });
});

describe("slab_assembly", () => {
  const check = (subject: Design, tools: Tool[] = ["clamps"]) =>
    checkSlabAssembly({ design: subject, tools, constants: structuralConstants });

  it("passes one full-size slab without clamps", () => {
    const result = expectStatus(check(design(), []), "pass");
    expect(result).toMatchObject({ actual: 0, limit: 0.01, unit: "in" });
  });

  it("fails on the largest mismatch", () => {
    // Length |47.5 - 48| = 0.5, width |11.25 - 12| = 0.75, thickness 0. Largest 0.75.
    const result = expectStatus(
      check(
        design({
          slab: { lengthIn: 48, depthIn: 12, thicknessIn: 1.5 },
          parts: [{ ...slabPart, lengthIn: 47.5 }],
        }),
      ),
      "fail",
    );
    expect(result.actual).toBe(0.75);
    expect(result.suggestion).toContain("length of slab is 47.5 in but the slab needs 48 in");
    expect(result.suggestion).toContain("width of the parts is 11.25 in but the slab needs 12 in");
  });

  it("passes at exactly the tolerance", () => {
    const thick = (thicknessIn: number) => check(design({ parts: [{ ...slabPart, thicknessIn }] }));
    // 1.51 - 1.5 = 0.01, which floating point makes 0.010000000000000009.
    expect(expectStatus(thick(1.51), "pass").actual).toBe(0.01);
    expect(expectStatus(thick(1.52), "fail").actual).toBe(0.02);
  });

  it("passes a glue-up whose strip widths add up to the depth", () => {
    // 5.5 + 5.5 = 11, as two parts or as one with quantity 2.
    expect(expectStatus(check(glueUp()), "pass").actual).toBe(0);
    const pair = glueUp({ parts: [strip("half", { quantity: 2 })], joints: [glue("half")] });
    expect(expectStatus(check(pair), "pass").actual).toBe(0);
  });

  it("fails a glue-up planned with nominal widths", () => {
    // Slab depth 12, strips 5.5 + 5.5 = 11, mismatch 1.
    const slab = { lengthIn: 48, depthIn: 12, thicknessIn: 1.5 };
    expect(expectStatus(check(glueUp({ slab })), "fail").actual).toBe(1);
  });

  it("fails strips of unequal length or thickness", () => {
    // |46 - 48| = 2, and |0.75 - 1.5| = 0.75.
    const withBack = (overrides: Partial<Part>) =>
      check(glueUp({ parts: [strip("front"), strip("back", overrides)] }));
    expect(expectStatus(withBack({ lengthIn: 46 }), "fail").actual).toBe(2);
    expect(expectStatus(withBack({ thicknessIn: 0.75 }), "fail").actual).toBe(0.75);
  });

  it("does not pass a glue-up without clamps", () => {
    const { missing } = expectStatus(check(glueUp(), ["table_saw"]), "cannot_verify");
    expect(missing).toEqual(["clamps, which a glue-up needs"]);
  });

  it("does not pass grain that runs across the length", () => {
    const parts = [{ ...slabPart, grain: "along_width" as const }];
    const { missing } = expectStatus(check(design({ parts })), "cannot_verify");
    expect(missing).toHaveLength(1);
    expect(missing[0]).toContain("grain along the length of slab");
  });

  it("still fails on size when clamps are missing too, and mentions both", () => {
    const slab = { lengthIn: 48, depthIn: 12, thicknessIn: 1.5 };
    const { suggestion } = expectStatus(check(glueUp({ slab }), []), "fail");
    expect(suggestion).toContain("Also needed: clamps");
  });

  it.each<[string, Partial<Design>, string]>([
    ["two slabs", { parts: [{ ...slabPart, quantity: 2 }], joints: [] }, "exactly one slab part"],
    ["a joint on one slab", { parts: [slabPart], joints: [glue("slab")] }, "no glue joints"],
    ["a slab and a strip", { parts: [slabPart, strip("back")], joints: [] }, "mixes them"],
    ["a single strip", { parts: [strip("front")], joints: [glue("front")] }, "at least 2 strips"],
    ["strips without a joint", { joints: [] }, "lists every strip"],
    ["a joint that skips a strip", { joints: [glue("front")] }, "lists every strip"],
  ])("cannot verify %s", (_name, overrides, expected) => {
    const { missing } = expectStatus(check(glueUp(overrides)), "cannot_verify");
    expect(missing.join()).toContain(expected);
  });
});

describe("stock_fit", () => {
  const check = (parts: Part[], tools: Tool[] = []) =>
    checkStockFit({ design: design({ parts, joints: [] }), stock: lumberStock, lumberDefaults, tools });

  it("passes a full-width slab with no saw that can rip", () => {
    const result = expectStatus(check([slabPart]), "pass");
    expect(result).toMatchObject({ actual: 0, limit: 0, unit: "parts" });
    expect(result.information).toEqual([
      { name: "Boards to buy for the parts that fit", value: 1, unit: "" },
    ]);
    expect(result.assumptions).toContain(lumberDefaults.kerfIn.note);
  });

  it("fails a 12 in deep part on a 1x12 and gives the real width", () => {
    // 12 > 11.25
    const part = { ...slabPart, stockId: "1x12", widthIn: 12, thicknessIn: 0.75 };
    const result = expectStatus(check([part]), "fail");
    expect(result.actual).toBe(1);
    expect(result.suggestion).toContain("1x12 is really 11.25 in wide");
  });

  it("fails a shelf longer than any board, even as a glue-up", () => {
    // 150 > 144. Two strips, so two parts can't be cut.
    const result = expectStatus(check([strip("half", { lengthIn: 150, quantity: 2 })]), "fail");
    expect(result.actual).toBe(2);
    expect(result.suggestion).toContain("longest board is 144 in");
  });

  it("allows ripping only with a saw that can do it", () => {
    const part = { ...slabPart, widthIn: 10 };
    expectStatus(check([part], ["table_saw"]), "pass");
    expect(expectStatus(check([part], ["miter_saw"]), "fail").suggestion).toContain("circular saw");
  });

  it("cannot verify unknown stock or an absurd quantity", () => {
    const unknown = expectStatus(check([{ ...slabPart, stockId: "3x12" }]), "cannot_verify");
    expect(unknown.missing).toEqual(["lumber sizes for stock '3x12'"]);
    const absurd = expectStatus(check([{ ...slabPart, quantity: 1e15 }]), "cannot_verify");
    expect(absurd.missing).toEqual(["a design with at most 500 parts"]);
  });
});
