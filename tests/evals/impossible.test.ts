import { describe, expect, it } from "vitest";
import { MAX_ATTEMPTS } from "@/agent/design-loop";
import { checkData } from "@/data";
import { evalCases } from "../../evals/cases";
import { expectedBrief, loopOn } from "./play-case";
import { makeDesign } from "./reference-designs";
import { possibleSlabs, rodLayouts, searchDesigns } from "./search-designs";

const { materials, stock, constants } = checkData;
const notSolvable = evalCases.filter(({ expected }) => expected.outcome === "not_solvable");
const ready = evalCases.filter(({ expected }) => expected.outcome === "ready_for_approval");

const find = (id: string) => notSolvable.find((evalCase) => evalCase.id === id)!;
const largest = (values: readonly number[]) => Math.max(...values);
const thickestIn = largest(stock.map(({ actualThicknessIn }) => actualThicknessIn.value));
const nearStudIn = constants.studAlignmentLimitIn.value;

describe("searching the allowed woods, boards and rod positions", () => {
  // Without this, a search that can't find anything would "prove" every case impossible.
  it.each(ready)("finds a passing design for $id", (evalCase) => {
    expect(searchDesigns(evalCase).passing).not.toBeNull();
  });

  it.each(notSolvable)("finds none for $id", (evalCase) => {
    expect(searchDesigns(evalCase).passing).toBeNull();
  });

  it("covers every wood and thickness, and every mix of studs", () => {
    // 9 woods x 3 thicknesses.
    expect(possibleSlabs(find("weak-rods"))).toHaveLength(27);
    // 5 choices at each of 3 studs, less 1 layout with no rod and 3 x 3 with only one.
    expect(rodLayouts([12, 36, 60])).toHaveLength(5 ** 3 - 1 - 9);
  });
});

/**
 * The search tries a few positions near each stud. These bounds cover every
 * position and any number of rods, so nothing can fall between the ones tried.
 */
describe("why each one is impossible", () => {
  it("fourteen-feet: no board is long enough, and no glue-up adds length", () => {
    const longestIn = largest(stock.flatMap(({ soldLengthsIn }) => soldLengthsIn.value));
    // 12 ft = 144 in. The shelf is 14 ft = 168 in, and every part has to run its full length.
    expect(longestIn).toBe(144);
    expect(expectedBrief(find("fourteen-feet")).lengthIn).toBe(168);
    expect(possibleSlabs(find("fourteen-feet"))).toEqual([]);
  });

  it("deep-without-clamps: no board is wide enough, and a glue-up needs clamps", () => {
    const { depthIn, tools } = expectedBrief(find("deep-without-clamps"));
    expect(largest(stock.map(({ actualWidthIn }) => actualWidthIn.value))).toBe(11.25);
    expect(depthIn).toBe(16);
    expect(tools).not.toContain("clamps");
    expect(possibleSlabs(find("deep-without-clamps"))).toEqual([]);
    // The clamps are the only thing in the way of a slab.
    const evalCase = find("deep-without-clamps");
    const brief = { ...expectedBrief(evalCase), tools: [...tools, "clamps" as const] };
    const withClamps = { ...evalCase, expected: { outcome: "not_solvable" as const, brief } };
    expect(possibleSlabs(withClamps)).not.toEqual([]);
  });

  it("one-inch-rods: the thickest board is too thin for the rod", () => {
    // D <= t / 2, so a 1 in rod needs 2 in. The thickest board is 1.5 in, which allows 0.75 in.
    expect(thickestIn * constants.rodFitThicknessFraction.value).toBe(0.75);
    expect(find("one-inch-rods").hardware?.rodDiameterIn?.value).toBe(1);
    const { tried, blockedBy } = searchDesigns(find("one-inch-rods"));
    expect(tried).toBeGreaterThan(0);
    expect(blockedBy.rod_fit).toBe(tried);
  });

  it("weak-rods: some rod always carries more than its rating", () => {
    const { load, lengthIn } = expectedBrief(find("weak-rods"));
    // The load alone, without the slab's weight, is 400 / 72 = 5.556 lb/in.
    // Rods sit within 0.25 in of studs 24 in apart, so at least 23.5 in
    // between two studs has no rod. The rods facing each other across it each
    // have half of it as tributary share: 5.556 x 23.5 / 2 = 65.28 lb. With no
    // rod on one side, the other takes more. Extra rods at a stud don't change that.
    const leastWorstLb = ((load.totalLb / lengthIn) * (24 - 2 * nearStudIn)) / 2;
    expect(leastWorstLb).toBeCloseTo(65.28, 2);
    expect(find("weak-rods").hardware?.loadRatingLb?.value).toBe(50);
    const { tried, blockedBy } = searchDesigns(find("weak-rods"));
    expect(tried).toBeGreaterThan(0);
    expect(blockedBy.mount_load).toBe(tried);
  });

  it("window-gap: the stiffest slab sags too much between the studs", () => {
    const { load, lengthIn, depthIn } = expectedBrief(find("window-gap"));
    const stiffestPsi = largest(materials.map((wood) => wood.modulusOfElasticityPsi?.value ?? 0));
    const wLbPerIn = load.totalLb / lengthIn; // 300 / 96 = 3.125, without the slab's weight
    const stiffness = (stiffestPsi * depthIn * thickestIn ** 3) / 12; // 1.95e6 x 3.1641 = 6.170e6
    const limitPerIn = constants.sagLimitInPerFt.value / 12;

    // Rods at both studs: the span is at least 90 - 0.5 = 89.5 in, and sag over
    // its limit grows with S^3.
    // 5 x 3.125 x 89.5^4 / (384 x 6.170e6) = 0.4232 in. Limit 0.02 x 89.5 / 12 = 0.1492 in.
    const spanIn = 90 - 2 * nearStudIn;
    const sagIn = (5 * wLbPerIn * spanIn ** 4) / (384 * stiffness);
    expect(sagIn).toBeCloseTo(0.4232, 3);
    expect(limitPerIn * spanIn).toBeCloseTo(0.1492, 4);

    // Rods at one stud only: an end hangs at least 93 - 0.25 = 92.75 in past the last rod.
    // Leaving out its 4S term, w a^3 (3a) / (24 E I) = 4.69 in. Limit 0.02 x 2 x 92.75 / 12 = 0.309 in.
    const overhangIn = 93 - nearStudIn;
    const endSagIn = (wLbPerIn * overhangIn ** 4) / (8 * stiffness);
    expect(endSagIn).toBeCloseTo(4.69, 2);
    expect(limitPerIn * 2 * overhangIn).toBeCloseTo(0.309, 3);
  });

  it("shallow-rating: every design as deep as the request is past the rating", () => {
    const evalCase = find("shallow-rating");
    expect(evalCase.hardware?.ratedDepthIn?.value).toBe(6);
    expect(expectedBrief(evalCase).depthIn).toBe(11.25);
    const { tried, blockedBy } = searchDesigns(evalCase);
    expect(tried).toBeGreaterThan(0);
    expect(blockedBy.mount_load).toBe(tried);
  });
});

describe("the real loop on a request that can't be solved", () => {
  it.each(notSolvable)("$id uses every attempt and ends as not solved", async (evalCase) => {
    const brief = expectedBrief(evalCase);
    const design = makeDesign(brief, {
      materialId: "douglas-fir-coast",
      stockId: "2x12",
      strips: 1,
      rodsIn: brief.studPositionsIn ?? [],
    });
    expect(await loopOn(evalCase, design)).toMatchObject({
      status: "not_solved",
      totals: { attempts: MAX_ATTEMPTS },
    });
  });
});
