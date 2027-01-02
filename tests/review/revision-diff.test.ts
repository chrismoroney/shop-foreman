import { describe, expect, it } from "vitest";
import { exampleDesign } from "@/demo/example-chat";
import { workedExample } from "@/demo/worked-example";
import { runChecks, type ReviewInput } from "@/domain/run-checks";
import type { Design } from "@/domain/schema";
import { diffRevisions, type FieldChange, type Revision } from "@/review/revision-diff";

const example = workedExample(0.75);

/** For example "thickness 0.75 → 1.5 in". */
const describeChange = ({ field, before, after, unit }: FieldChange): string =>
  `${field} ${before} → ${after}${unit ? ` ${unit}` : ""}`;

function revision(design: Design, change: Partial<ReviewInput> = {}): Revision {
  return { design, ...runChecks({ ...example, design, ...change }) };
}
const withRods = (...rods: [id: string, xIn: number][]): Design => ({
  ...example.design,
  mountingPoints: rods.map(([id, xIn]) => ({ id, xIn, hardwareId: "made-up-rod" })),
});

const good = revision(example.design);
const thin = revision({ ...exampleDesign("made-up-rod", false), revision: 1 });

describe("diffRevisions", () => {
  it("finds nothing between a revision and itself", () => {
    expect(diffRevisions(good, good)).toEqual({
      verdict: null,
      slab: [],
      parts: [],
      joints: [],
      rods: [],
      checks: [],
    });
  });

  it("shows the demo's thicker board and what it did to the checks", () => {
    const diff = diffRevisions(thin, good);
    expect(describeChange(diff.verdict!)).toBe("verdict Fail → Pass");
    expect(diff.slab.map(describeChange)).toEqual(["thickness 0.75 → 1.5 in"]);
    expect(diff.parts).toMatchObject([{ id: "slab", kind: "changed" }]);
    expect(diff.parts[0]!.changes.map(describeChange)).toEqual([
      "board 1x12 → 2x12",
      "thickness 0.75 → 1.5 in",
    ]);
    expect(diff.joints).toEqual([]);
    expect(diff.rods).toEqual([]);

    const fit = diff.checks.find(({ id }) => id === "rod_fit")!;
    expect(fit).toMatchObject({ statusChanged: true, label: "Rods fit the slab's thickness" });
    // The rod stays 3/4 in, so its limit of half the thickness is what moves.
    expect(fit.changes.map(describeChange)).toEqual(["status Fail → Pass", "limit 0.375 → 0.75 in"]);
    // Sag passed both times, with other numbers.
    const sag = diff.checks.find(({ id }) => id === "sag")!;
    expect(sag.statusChanged).toBe(false);
    expect(sag.changes.map(({ field }) => field)).toEqual(["actual"]);
  });

  it("goes the other way when the revisions are swapped", () => {
    expect(diffRevisions(good, thin).slab.map(describeChange)).toEqual(["thickness 1.5 → 0.75 in"]);
  });

  it("matches rods by ID, whatever their order", () => {
    const before = revision(withRods(["a", 8], ["b", 24], ["c", 40]));
    expect(diffRevisions(before, revision(withRods(["c", 40], ["a", 8], ["b", 24]))).rods).toEqual([]);
    expect(diffRevisions(before, revision(withRods(["b", 22], ["a", 8], ["d", 40]))).rods).toEqual([
      { id: "b", kind: "changed", changes: [{ field: "position", before: "24", after: "22", unit: "in" }] },
      { id: "c", kind: "removed", changes: [] },
      { id: "d", kind: "added", changes: [] },
    ]);
  });

  it("shows a change too small for rounded numbers", () => {
    const before = revision(withRods(["a", 8], ["b", 24]));
    const after = revision(withRods(["a", 8.00000001], ["b", 24]));
    expect(diffRevisions(before, after).rods[0]!.changes.map(describeChange)).toEqual([
      "position 8 → 8.00000001 in",
    ]);
    const check = diffRevisions(before, after).checks.find(({ id }) => id === "sag")!;
    const [change] = check.changes;
    expect(change!.before).not.toBe(change!.after);
  });

  it("compares a board with a glue-up, and joints whatever the order of their parts", () => {
    const strip = { ...example.design.parts[0]!, role: "strip" as const, widthIn: 5.625 };
    const glued = (...partIds: string[]): Design => ({
      ...example.design,
      parts: [
        { ...strip, id: "strip-a" },
        { ...strip, id: "strip-b" },
      ],
      joints: [{ id: "glue", type: "edge_glue", partIds }],
    });
    const before = revision(glued("strip-a", "strip-b"));
    expect(diffRevisions(before, revision(glued("strip-b", "strip-a"))).joints).toEqual([]);
    const diff = diffRevisions(good, before);
    expect(diff.parts.map(({ id, kind }) => `${kind} ${id}`)).toEqual([
      "removed slab",
      "added strip-a",
      "added strip-b",
    ]);
    expect(diff.joints).toEqual([{ id: "glue", kind: "added", changes: [] }]);
  });

  it("says when a check went from unknown to calculated", () => {
    const diff = diffRevisions(revision(example.design, { hardware: [] }), good);
    expect(describeChange(diff.verdict!)).toBe("verdict Can't verify → Pass");
    const fit = diff.checks.find(({ id }) => id === "rod_fit")!;
    expect(fit.changes.map(describeChange)).toEqual([
      "status Can't verify → Pass",
      "actual not calculated → 0.75 in",
      "limit not calculated → 0.75 in",
      "missing hardware data for 'made-up-rod' → nothing",
    ]);
  });

  it("keeps each unit when a check compares something else", () => {
    // 12 in rods stick out of an 11.25 in shelf, so lengths are compared instead of stresses.
    const [rod] = example.hardware;
    const long = { ...rod!, rodLengthInsideShelfIn: { ...rod!.rodLengthInsideShelfIn!, value: 12 } };
    const diff = diffRevisions(revision(example.design, { hardware: [long] }), good);
    const tip = diff.checks.find(({ id }) => id === "rod_tip_bending")!;
    expect(tip.changes.map(describeChange)).toEqual([
      "status Fail → Pass",
      "actual 12 in → 11.83 psi",
      "limit 11.25 in → 135 psi",
    ]);
  });
});
