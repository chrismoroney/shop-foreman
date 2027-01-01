import { describe, expect, it } from "vitest";
import {
  beamLayout,
  lineLoadLbPerIn,
  momentOfInertiaIn4,
  selfWeightLb,
  solveContinuousBeam,
} from "@/domain/checks";

const rodsAt = (...positions: number[]) =>
  positions.map((xIn, i) => ({ id: `rod-${i + 1}`, xIn }));

function layoutOf(lengthIn: number, ...positions: number[]) {
  const layout = beamLayout(lengthIn, rodsAt(...positions));
  if (!layout) throw new Error("expected a solvable layout");
  return layout;
}

/** Solves, then compares every support moment and reaction with hand-worked values. */
function expectBeam(
  lengthIn: number,
  positions: number[],
  w: number,
  expected: { moments: number[]; reactions: number[] },
) {
  const supports = solveContinuousBeam(layoutOf(lengthIn, ...positions), w);
  expect(supports).toHaveLength(expected.moments.length);
  supports.forEach((support, i) => {
    expect(support.momentLbIn).toBeCloseTo(expected.moments[i]!, 6);
    expect(support.reactionLb).toBeCloseTo(expected.reactions[i]!, 6);
  });
}

describe("slab weight, line load and section", () => {
  it("match the plan's worked example", () => {
    // 48 x 11.25 x 1.5 = 810 in^3 = 0.46875 ft^3
    // 0.46875 x 0.42 x 62.4 x 1.12 = 13.7592 lb
    const slab = { lengthIn: 48, depthIn: 11.25, thicknessIn: 1.5 };
    const weightLb = selfWeightLb(slab, 0.42, 62.4, 1.12);
    expect(weightLb).toBeCloseTo(13.7592, 4);
    // (160 + 13.7592) / 48 = 3.61998 lb/in
    expect(lineLoadLbPerIn(160, weightLb, 48)).toBeCloseTo(3.61998, 5);
    // 11.25 x 1.5^3 / 12 = 11.25 x 3.375 / 12 = 3.1640625 in^4
    expect(momentOfInertiaIn4(11.25, 1.5)).toBeCloseTo(3.1640625, 10);
  });
});

describe("beamLayout", () => {
  it("finds spans and overhangs whatever order the rods come in", () => {
    const rods = [
      { id: "c", xIn: 30 },
      { id: "a", xIn: 5 },
      { id: "b", xIn: 15 },
    ];
    const layout = beamLayout(40, rods);
    expect(layout?.rods.map(({ id }) => id)).toEqual(["a", "b", "c"]);
    expect(layout?.spans.map(({ lengthIn }) => lengthIn)).toEqual([10, 15]);
    expect(layout?.overhangs).toMatchObject([
      { side: "left", lengthIn: 5, neighborSpanIn: 10, rod: { id: "a" } },
      { side: "right", lengthIn: 10, neighborSpanIn: 15, rod: { id: "c" } },
    ]);
    expect(rods.map(({ id }) => id)).toEqual(["c", "a", "b"]);
  });

  it("returns null when there is no beam to solve", () => {
    expect(beamLayout(40, [])).toBeNull();
    expect(beamLayout(40, rodsAt(20))).toBeNull();
    expect(beamLayout(40, rodsAt(10, 30, 10))).toBeNull();
  });
});

describe("solveContinuousBeam", () => {
  it("matches the plan's worked example", () => {
    // Overhangs 8, spans 16 and 16. In units of w:
    //   ends: -8^2 / 2 = -32
    //   middle: 16(-32) + 2(32)M + 16(-32) = -(4096 + 4096) / 4
    //           64 M = -2048 + 1024, so M = -16
    //   end reactions: 8 + 8 + (-16 + 32) / 16 = 17
    //   middle reaction: 48 - 2(17) = 14
    // With w = 173.7592 / 48: 17w = 61.5397, 14w = 50.6798
    const w = 173.7592 / 48;
    expectBeam(48, [8, 24, 40], w, {
      moments: [-32 * w, -16 * w, -32 * w],
      reactions: [61.5397167, 50.6797667, 61.5397167],
    });
  });

  it("splits the load equally over a single span", () => {
    // w S / 2 = 3 x 20 / 2 = 30
    expectBeam(20, [0, 20], 3, { moments: [0, 0], reactions: [30, 30] });
  });

  it("matches the textbook case of two equal spans", () => {
    // S = 20, w = 2: M = -w S^2 / 8 = -100
    // ends 0.375 w S = 15, middle 1.25 w S = 50
    expectBeam(40, [0, 20, 40], 2, { moments: [0, -100, 0], reactions: [15, 50, 15] });
  });

  it("matches the textbook case of three equal spans", () => {
    // S = 10, w = 1: M = -0.1 w S^2 = -10, reactions 0.4, 1.1, 1.1, 0.4 x w S
    expectBeam(30, [0, 10, 20, 30], 1, { moments: [0, -10, -10, 0], reactions: [4, 11, 11, 4] });
  });

  it("solves two unequal spans", () => {
    // S = 10, T = 20, w = 1: 2(30)M = -(1000 + 8000) / 4, so M = -37.5
    // R1 = 5 - 37.5/10 = 1.25, R3 = 10 - 37.5/20 = 8.125, R2 = 30 - 9.375 = 20.625
    expectBeam(30, [0, 10, 30], 1, { moments: [0, -37.5, 0], reactions: [1.25, 20.625, 8.125] });
  });

  it("solves one overhang, with the other rod at the shelf end", () => {
    // L = 20, rods at 0 and 15, w = 2, total 40 lb centered at 10 in
    // Moments about the left rod: 15 R2 = 40 x 10, so R2 = 26.6667 and R1 = 13.3333
    // M over the right rod = -2 x 5^2 / 2 = -25
    expectBeam(20, [0, 15], 2, { moments: [0, -25], reactions: [40 / 3, 80 / 3] });
  });

  it("solves unequal spans with unequal overhangs", () => {
    // L = 40, rods at 5, 15, 30, w = 1: overhangs 5 and 10, spans 10 and 15
    // Ends: -5^2/2 = -12.5 and -10^2/2 = -50
    // 10(-12.5) + 2(25)M + 15(-50) = -(1000 + 3375)/4, so 50 M = -1093.75 + 875, M = -4.375
    // R1 = 5 + 5 + (-4.375 + 12.5)/10 = 10.8125
    // R3 = 10 + 7.5 + (-4.375 + 50)/15 = 20.5416667
    // R2 = 40 - R1 - R3 = 8.6458333
    expectBeam(40, [5, 15, 30], 1, {
      moments: [-12.5, -4.375, -50],
      reactions: [10.8125, 8.6458333333, 20.5416666667],
    });
  });

  it("reports uplift as a negative reaction", () => {
    // S = 2, T = 20, w = 1: 2(22)M = -(8 + 8000)/4 = -2002, so M = -45.5
    // R1 = 1 - 45.5/2 = -21.75, R3 = 10 - 45.5/20 = 7.725, R2 = 22 + 21.75 - 7.725 = 36.025
    expectBeam(22, [0, 2, 22], 1, { moments: [0, -45.5, 0], reactions: [-21.75, 36.025, 7.725] });
  });

  it.each([
    [[3, 60]],
    [[0, 96]],
    [[40, 56]],
    [[8, 24, 40]],
    [[0, 1, 96]],
    [[10, 50, 54, 90]],
    [[2, 18, 34, 50, 66, 95]],
  ])("balances forces and moments for rods at %j", (positions) => {
    const [lengthIn, w] = [96, 2.5];
    const supports = solveContinuousBeam(layoutOf(lengthIn, ...positions), w);
    const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
    // Total load 2.5 x 96 = 240 lb, centered at 48 in: 240 x 48 = 11520 lb-in about the left end
    expect(sum(supports.map((s) => s.reactionLb))).toBeCloseTo(240, 6);
    expect(sum(supports.map((s) => s.reactionLb * s.xIn))).toBeCloseTo(11520, 6);
  });
});
