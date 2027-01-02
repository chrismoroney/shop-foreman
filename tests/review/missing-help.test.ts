import { describe, expect, it } from "vitest";
import { workedExample } from "@/demo/worked-example";
import { runChecks, type ReviewInput } from "@/domain/run-checks";
import type { Hardware, MountingPoint, Part } from "@/domain/schema";
import { helpWithMissing, NO_HELP, type MissingItem } from "@/review/missing-help";

const example = workedExample(0.75);

function help(change: Partial<ReviewInput>): MissingItem[] {
  const input = { ...example, ...change };
  return [...helpWithMissing(input, runChecks(input).results).values()].flat();
}
const withHardware = (change: Partial<Hardware>) =>
  help({ hardware: [{ ...example.hardware[0]!, ...change }] });
const withBrief = (change: Partial<ReviewInput["brief"]>) =>
  help({ brief: { ...example.brief, ...change } });
const withPart = (change: Partial<Part>) =>
  help({
    design: { ...example.design, parts: example.design.parts.map((part) => ({ ...part, ...change })) },
  });
const withRods = (positionsIn: number[], totalLb = 160) => {
  const mountingPoints = positionsIn.map(
    (xIn, i): MountingPoint => ({ id: `rod-${i + 1}`, xIn, hardwareId: "made-up-rod" }),
  );
  return help({
    design: { ...example.design, mountingPoints },
    brief: { ...example.brief, load: { ...example.brief.load, totalLb } },
  });
};
const moment = { value: 1000, source: { kind: "user" as const, note: "MADE UP for tests" } };
const strips: Partial<Part> = { role: "strip", widthIn: 5.625, quantity: 2 };

/** Every kind of thing a check can lack, what it is called, and where it goes in the brief. */
const cases: [what: RegExp, field: string | null, found: MissingItem[]][] = [
  [/^your budget$/, "budgetUsd", withBrief({ budgetUsd: null })],
  [/^price of a board/, null, withBrief({})],
  [/^price of hardware/, null, withBrief({})],
  [/^number of rods in a package/, null, withBrief({})],
  [/^boards for every part/, null, withPart({ lengthIn: 200 })],
  [/^stud positions/, "studPositionsIn", withBrief({ studPositionsIn: null })],
  [/^the hardware you want/, "hardwareName", withBrief({ hardwareId: null })],
  [/^hardware data for/, "hardwareName", help({ hardware: [] })],
  [/^rod diameter/, "rodDiameterIn", withHardware({ rodDiameterIn: null })],
  [/^rod length inside/, "rodLengthInsideShelfIn", withHardware({ rodLengthInsideShelfIn: null })],
  [/^load rating of Made-up 0.75 in rod$/, "loadRatingLb", withHardware({ loadRatingLb: null })],
  [/^load rating .*, or a rated moment/, "loadRatingLb", withHardware({ loadRatingLb: null })],
  [/^load rating .* deep shelf/, "loadRatingLb", withHardware({ ratedDepthIn: { ...moment, value: 10 } })],
  [/^what the load rating/, "ratingBasis", withHardware({ ratingBasis: null })],
  [/^what the rated moment/, "ratedMomentBasis", withHardware({ ratedMomentLbIn: moment })],
  [/^number of rods per bracket/, "rodsPerBracket", withHardware({ ratingBasis: "per_pair" })],
  [/^shelf depth that/, "ratedDepthIn", withHardware({ ratedDepthIn: null })],
  [/^clamps/, "tools", withPart(strips)],
  [/^a rating for upward force/, null, withRods([2, 6, 46], 20)],
  [/^dimensions and loads/, null, withBrief({ load: { ...example.brief.load, totalLb: 1e308 } })],
];
const designCases: [what: RegExp, found: MissingItem[]][] = [
  [/^one wood species/, help({
    design: {
      ...example.design,
      parts: ["yellow-poplar", "oak-white"].map((materialId) => ({
        ...example.design.parts[0]!,
        id: materialId,
        materialId,
      })),
    },
  })],
  [/^wood data/, withPart({ materialId: "mystery-wood" })],
  [/^tension strength/, withPart({ materialId: "maple-red" })],
  [/^lumber sizes/, withPart({ stockId: "3x12" })],
  [/^grain along/, withPart({ grain: "along_width" })],
  [/^exactly one slab/, withPart({ quantity: 2 })],
  [/^a design with at most/, withPart({ quantity: 1e6 })],
  [/^at least 2 rods/, withRods([24])],
  [/^a different position/, withRods([24, 24])],
  [/^the same hardware for every rod/, help({
    design: {
      ...example.design,
      mountingPoints: example.design.mountingPoints.map((rod, i) => ({ ...rod, hardwareId: `h-${i}` })),
    },
  })],
  // The user did name their hardware, and the design uses something else.
  [/^hardware data for 'other'/, help({
    design: {
      ...example.design,
      mountingPoints: example.design.mountingPoints.map((rod) => ({ ...rod, hardwareId: "other" })),
    },
  })],
];

describe("helpWithMissing", () => {
  it.each(cases)("says how to provide %s", (what, field, found) => {
    const items = found.filter((item) => what.test(item.what));
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(item.field).toBe(field);
      expect(item.how).not.toBe(NO_HELP);
      expect(item.how).not.toContain("nothing for you to look up");
    }
  });

  it.each(designCases)("says that %s is up to the design", (what, found) => {
    const items = found.filter((item) => what.test(item.what));
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) expect(item.how).toContain("nothing for you to look up");
  });

  it("has an answer for everything in these cases", () => {
    const all = [...cases.flatMap(([, , found]) => found), ...designCases.flatMap(([, found]) => found)];
    expect(all.filter(({ how }) => how === NO_HELP)).toEqual([]);
  });

  it("offers a rated moment only where the check would take one", () => {
    const items = withHardware({ loadRatingLb: null });
    const mentions = items.filter(({ how }) => how.includes("rated moment from the maker"));
    expect(mentions.map(({ what }) => what)).toEqual([
      "load rating of Made-up 0.75 in rod, or a rated moment instead",
    ]);
  });
});
