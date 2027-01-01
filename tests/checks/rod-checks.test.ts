import { describe, expect, it } from "vitest";
import { structuralConstants, woodMaterials } from "@/data";
import {
  beamLayout,
  checkFrontDroop,
  checkMountLoad,
  checkMountMoment,
  checkRodFit,
  checkRodTipBending,
  rodLoads,
  type RodCheckInput,
} from "@/domain/checks";
import { sampleDesign } from "@/domain/sample";
import { CheckResult, Design, Hardware } from "@/domain/schema";
import { seededRandom } from "../support/seeded-random";

const checks = [
  ["front_droop", checkFrontDroop],
  ["rod_tip_bending", checkRodTipBending],
  ["mount_load", checkMountLoad],
  ["mount_moment", checkMountMoment],
] as const;

/** Made-up values for tests. These are not the specs of any real product. */
const madeUpValues = {
  loadRatingLb: 100,
  ratedDepthIn: 12,
  ratedMomentLbIn: null,
  rodDiameterIn: 0.75,
  rodLengthInsideShelfIn: 6,
};
type Dimension = keyof typeof madeUpValues;
type MadeUp = Partial<
  Record<Dimension, number | null> & 
    Pick<Hardware, "id" | "ratingBasis" | "ratedMomentBasis" | "rodsPerBracket">
>;

function madeUpHardware(overrides: MadeUp = {}): Hardware {
  const values = {
    id: "made-up-rod",
    ratingBasis: "per_rod",
    ratedMomentBasis: "per_rod",
    rodsPerBracket: null,
    ...madeUpValues,
    ...overrides,
  };
  const sourced = (key: Dimension) => {
    const value = values[key];
    return value === null
      ? null
      : { value, source: { kind: "user", note: "MADE UP for tests, not a real rating" } };
  };
  return Hardware.parse({
    id: values.id,
    name: "Made-up test rod",
    manufacturer: null,
    ratingBasis: values.ratingBasis,
    ratedMomentBasis: values.ratedMomentBasis,
    rodsPerBracket: values.rodsPerBracket,
    loadRatingLb: sourced("loadRatingLb"),
    ratedDepthIn: sourced("ratedDepthIn"),
    ratedMomentLbIn: sourced("ratedMomentLbIn"),
    rodDiameterIn: sourced("rodDiameterIn"),
    rodLengthInsideShelfIn: sourced("rodLengthInsideShelfIn"),
  });
}

interface Shelf {
  /** Length, depth, thickness. */
  size?: [number, number, number];
  rods?: number[];
  loadLb?: number;
  materialId?: string;
  hardware?: MadeUp;
}

/** Defaults to the plan's worked example. Goes through the schemas, like the app's designs. */
function shelf({
  size = [48, 11.25, 1.5],
  rods = [8, 24, 40],
  loadLb = 160,
  materialId = "yellow-poplar",
  hardware = {},
}: Shelf = {}): RodCheckInput {
  const [lengthIn, depthIn, thicknessIn] = size;
  const entry = madeUpHardware(hardware);
  return {
    design: Design.parse({
      ...sampleDesign,
      slab: { lengthIn, depthIn, thicknessIn },
      parts: sampleDesign.parts.map((part) => ({ ...part, materialId })),
      mountingPoints: rods.map((xIn, i) => ({ id: `rod-${i + 1}`, xIn, hardwareId: entry.id })),
    }),
    load: { totalLb: loadLb, distribution: "uniform", basis: "user_stated" },
    materials: woodMaterials,
    constants: structuralConstants,
    hardware: [entry],
  };
}

/** Every result must also satisfy the schema, which rejects NaN and contradictory statuses. */
function measured(result: CheckResult) {
  CheckResult.parse(result);
  if (result.status === "cannot_verify") throw new Error(`missing: ${result.missing.join()}`);
  return result;
}

function missingFrom(result: CheckResult) {
  CheckResult.parse(result);
  return result.status === "cannot_verify" ? result.missing : [];
}

const inputValue = (result: CheckResult, name: string) =>
  result.inputs.find((input) => input.name.startsWith(name))?.value;

// The plan's worked example: w = 173.7592 / 48 = 3.6199833 lb/in.
// Reactions 17w, 14w, 17w = 61.5397, 50.6798, 61.5397 lb. Tributary share 16w = 57.9197 lb each.
// Worst R = 61.5397167 lb.
const worstLb = 61.5397167;

describe("rodLoads", () => {
  const loadsFor = (lengthIn: number, positions: number[], w: number) => {
    const layout = beamLayout(
      lengthIn,
      positions.map((xIn, i) => ({ id: `rod-${i + 1}`, xIn })),
    );
    if (!layout) throw new Error("expected a solvable layout");
    return rodLoads(layout, w);
  };
  const expectClose = (actual: number[], expected: number[]) => {
    expect(actual).toHaveLength(expected.length);
    actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i]!, 6));
  };

  it("matches the plan's worked example", () => {
    const loads = loadsFor(48, [8, 24, 40], 173.7592 / 48);
    expectClose(loads.map((l) => l.reactionLb), [61.5397167, 50.6797667, 61.5397167]);
    expectClose(loads.map((l) => l.tributaryLb), [57.9197333, 57.9197333, 57.9197333]);
    expectClose(loads.map((l) => l.loadLb), [61.5397167, 57.9197333, 61.5397167]);
  });

  it("uses the tributary share where it is larger", () => {
    // Overhangs 9, spans 20 and 20, w = 1. Ends: M = -81/2 = -40.5
    // Middle: 2 x 20(-40.5) + 80 M = -(8000 + 8000)/4, so M = (-4000 + 1620)/80 = -29.75
    // End reactions: 9 + 10 + (-29.75 + 40.5)/20 = 19.5375. Middle: 58 - 39.075 = 18.925
    // Tributary: ends 9 + 10 = 19, middle 10 + 10 = 20
    const loads = loadsFor(58, [9, 29, 49], 1);
    expectClose(loads.map((l) => l.reactionLb), [19.5375, 18.925, 19.5375]);
    expectClose(loads.map((l) => l.tributaryLb), [19, 20, 19]);
    expectClose(loads.map((l) => l.loadLb), [19.5375, 20, 19.5375]);
  });
});

describe("checkFrontDroop", () => {
  // R b^3 = 61.5397167 x 11.25^3 = 61.5397167 x 1423.828125 = 87,621.98
  // limit 11.25 / 180 = 0.0625 in
  it("fails the plan's worked example with a 1/2 in rod", () => {
    // Is = pi x 0.5^4 / 64 = 0.00306796 in^4
    // 87,621.98 / (8 x 29e6 x 0.00306796) = 87,621.98 / 711,767 = 0.123105 in
    const result = measured(checkFrontDroop(shelf({ hardware: { rodDiameterIn: 0.5 } })));
    expect(result.status).toBe("fail");
    expect(result.actual).toBeCloseTo(0.123105, 5);
    expect(result.limit).toBeCloseTo(0.0625, 10);
  });

  it("passes the plan's worked example with a 3/4 in rod", () => {
    // Is = pi x 0.75^4 / 64 = 0.0155316 in^4
    // 87,621.98 / (8 x 29e6 x 0.0155316) = 87,621.98 / 3,603,322 = 0.024317 in
    const result = measured(checkFrontDroop(shelf({ hardware: { rodDiameterIn: 0.75 } })));
    expect(result.status).toBe("pass");
    expect(result.actual).toBeCloseTo(0.024317, 5);
    expect(inputValue(result, "Worst load on one rod")).toBeCloseTo(worstLb, 6);
  });
});

describe("checkRodTipBending", () => {
  it("matches the plan's worked example, whatever the rod diameter", () => {
    // c = 11.25 - 6 = 5.25 in
    // m = (3.6199833 / 11.25) x 5.25^2 / 2 = 0.3217763 x 13.78125 = 4.434480 lb-in per in
    // 6 x 4.434480 / 1.5^2 = 11.82528 psi, limit 540 / 4 = 135 psi
    for (const rodDiameterIn of [0.5, 0.75]) {
      const result = measured(checkRodTipBending(shelf({ hardware: { rodDiameterIn } })));
      expect(result.status).toBe("pass");
      expect(result.actual).toBeCloseTo(11.82528, 4);
      expect(result.limit).toBe(135);
    }
  });

  it("fails a thin, deep slab on short rods", () => {
    // 48 x 24 x 0.75 yellow-poplar = 864 in^3 = 0.5 ft^3
    // Self-weight 0.5 x 0.42 x 62.4 x 1.12 = 14.67648 lb, w = 174.67648 / 48 = 3.6390933 lb/in
    // c = 24 - 4 = 20 in, m = (3.6390933 / 24) x 400 / 2 = 30.325778
    // 6 x 30.325778 / 0.5625 = 323.47497 psi, limit 135 psi
    const input = shelf({ size: [48, 24, 0.75], hardware: { rodLengthInsideShelfIn: 4 } });
    const result = measured(checkRodTipBending(input));
    expect(result.status).toBe("fail");
    expect(result.actual).toBeCloseTo(323.47497, 4);
  });

  it("has no wood left to bend when the rod is exactly as long as the shelf is deep", () => {
    const result = measured(checkRodTipBending(shelf({ hardware: { rodLengthInsideShelfIn: 11.25 } })));
    expect(result).toMatchObject({ status: "pass", actual: 0, limit: 135 });
  });

  it("fails rods longer than the shelf depth", () => {
    // Without this, c = 11.25 - 11.26 = -0.01 would square to almost no stress and pass.
    const result = measured(checkRodTipBending(shelf({ hardware: { rodLengthInsideShelfIn: 11.26 } })));
    expect(result).toMatchObject({ status: "fail", actual: 11.26, limit: 11.25, unit: "in" });
    expect(inputValue(result, "Rod length inside the shelf (r), measured from")).toBe(11.26);
  });

  it("fails rods that are too long even when the wood's strength is unknown", () => {
    const input = shelf({ materialId: "maple-red", hardware: { rodLengthInsideShelfIn: 12 } });
    expect(checkRodTipBending(input).status).toBe("fail");
  });

  it("can't verify the maples, which have no published cross-grain strength", () => {
    expect(missingFrom(checkRodTipBending(shelf({ materialId: "maple-red" })))).toEqual([
      "tension strength perpendicular to grain for Maple, red",
    ]);
  });
});

describe("mount checks", () => {
  it("match the plan's worked example for both rod diameters", () => {
    // M = 61.5397167 x 11.25 / 2 = 346.16091 lb-in
    // Made-up rating of 100 lb per rod at 12 in: limit 100 x 12 / 2 = 600 lb-in
    for (const rodDiameterIn of [0.5, 0.75]) {
      const input = shelf({ hardware: { rodDiameterIn } });
      const load = measured(checkMountLoad(input));
      expect(load).toMatchObject({ status: "pass", limit: 100 });
      expect(load.actual).toBeCloseTo(worstLb, 6);

      const moment = measured(checkMountMoment(input));
      expect(moment).toMatchObject({ status: "pass", limit: 600 });
      expect(moment.actual).toBeCloseTo(346.16091, 4);
    }
  });

  it.each([
    // A made-up 240 lb rating, rated depth 12 in, so the moment limit is 6 x the rating per rod.
    // Worst R is 61.54 lb and 346.16 lb-in.
    // per rod: 240 lb, whatever the bracket has. 240 x 12 / 2 = 1440 lb-in
    ["per_rod", 2, 240, 1440, "pass"],
    // per bracket of 2: 240 / 2 = 120 lb. 120 x 12 / 2 = 720 lb-in
    ["per_bracket", 2, 120, 720, "pass"],
    // pair of 1-rod brackets: 240 / (2 x 1) = 120 lb
    ["per_pair", 1, 120, 720, "pass"],
    // pair of 2-rod brackets: 240 / (2 x 2) = 60 lb, under 61.54. 60 x 12 / 2 = 360 lb-in
    ["per_pair", 2, 60, 360, "fail"],
  ] as const)("convert a %s rating with %i per bracket", (basis, rods, perRodLb, momentLbIn, loadStatus) => {
    const input = shelf({
      hardware: { loadRatingLb: 240, ratingBasis: basis, rodsPerBracket: rods },
    });
    expect(measured(checkMountLoad(input))).toMatchObject({ status: loadStatus, limit: perRodLb });
    // 360 lb-in still covers 346.16, because the shelf is shallower than the rated 12 in.
    expect(measured(checkMountMoment(input))).toMatchObject({ status: "pass", limit: momentLbIn });
  });

  it("fail when the worst rod is over its rating", () => {
    // 61.54 lb on a made-up 50 lb rating. 346.16 lb-in over 50 x 12 / 2 = 300
    const input = shelf({ hardware: { loadRatingLb: 50 } });
    expect(measured(checkMountLoad(input))).toMatchObject({
      status: "fail",
      limit: 50,
      suggestion: expect.stringContaining("rod-"),
    });
    expect(measured(checkMountMoment(input))).toMatchObject({ status: "fail", limit: 300 });
  });

  it("use the rating at exactly the rated depth, and never past it", () => {
    // At the rated depth the moment limit is 100 x 11.25 / 2 = 562.5 lb-in
    const at = shelf({ hardware: { ratedDepthIn: 11.25 } });
    expect(measured(checkMountLoad(at))).toMatchObject({ status: "pass", limit: 100 });
    expect(measured(checkMountMoment(at))).toMatchObject({ status: "pass", limit: 562.5 });

    const past = shelf({ size: [48, 11.251, 1.5], hardware: { ratedDepthIn: 11.25 } });
    const reason =
      "load rating of Made-up test rod for a 11.251 in deep shelf (it is rated only up to 11.25 in)";
    expect(missingFrom(checkMountLoad(past))).toEqual([reason]);
    expect(missingFrom(checkMountMoment(past))).toEqual([
      `${reason}, or a rated moment instead`,
    ]);
  });

  it("use a rated moment instead of the derived one, whichever is larger", () => {
    // Derived: 600 lb-in. Actual: 346.16 lb-in.
    for (const [ratedMomentLbIn, status] of [
      [300, "fail"],
      [900, "pass"],
    ] as const) {
      const result = measured(checkMountMoment(shelf({ hardware: { ratedMomentLbIn } })));
      expect(result).toMatchObject({ status, limit: ratedMomentLbIn });
    }
  });

  it("let a rated moment cover the moment, but not the load, where the rating can't be used", () => {
    for (const unusable of [
      { ratedDepthIn: 10 },
      { ratedDepthIn: null },
      { loadRatingLb: null },
      { ratingBasis: null },
    ]) {
      const input = shelf({ hardware: { ...unusable, ratedMomentLbIn: 400 } });
      expect(measured(checkMountMoment(input))).toMatchObject({ status: "pass", limit: 400 });
      expect(checkMountLoad(input).status).toBe("cannot_verify");
    }
  });

  it.each([
    // A made-up 1200 lb-in rated moment and a 240 lb load rating, so the two bases can differ.
    // per rod: 1200, whatever the bracket has
    ["per_rod", 2, 1200, "pass"],
    // per bracket of 2: 1200 / 2 = 600
    ["per_bracket", 2, 600, "pass"],
    // pair of 1-rod brackets: 1200 / (2 x 1) = 600
    ["per_pair", 1, 600, "pass"],
    // pair of 2-rod brackets: 1200 / (2 x 2) = 300, under 346.16
    ["per_pair", 2, 300, "fail"],
  ] as const)("convert a %s rated moment with %i per bracket", (basis, rods, limit, status) => {
    const input = shelf({
      hardware: {
        loadRatingLb: 240,
        ratedMomentLbIn: 1200,
        ratedMomentBasis: basis,
        rodsPerBracket: rods,
      },
    });
    expect(measured(checkMountMoment(input))).toMatchObject({ status, limit });
    // The load rating keeps its own basis, per rod.
    expect(measured(checkMountLoad(input))).toMatchObject({ status: "pass", limit: 240 });
  });

  it("never fall back to the load rating when a rated moment can't be converted", () => {
    // The load rating alone would give 100 x 12 / 2 = 600 lb-in, which covers 346.16.
    for (const [hardware, missing] of [
      [
        { ratedMomentBasis: null },
        "what the rated moment of Made-up test rod applies to (a rod, a bracket or a pair)",
      ],
      [{ ratedMomentBasis: "per_bracket" }, "number of rods per bracket of Made-up test rod"],
      [{ ratedMomentBasis: "per_pair" }, "number of rods per bracket of Made-up test rod"],
    ] as [MadeUp, string][]) {
      const input = shelf({ hardware: { ...hardware, ratedMomentLbIn: 400 } });
      expect(missingFrom(checkMountMoment(input))).toEqual([missing]);
      expect(checkMountLoad(input).status).toBe("pass");
    }
  });
});

describe("rods pushed upward", () => {
  const upwardOn = (rods: string) =>
    `a rating for upward force on ${rods}. A load rating may not cover upward force, and spacing the rods more evenly avoids it`;
  // 22 x 11.25 x 1.5 = 371.25 in^3, self-weight (371.25 / 1728) x 29.35296 = 6.3063 lb
  // User load 15.6937 makes w = 22 / 22 = 1 lb/in.
  // Rods at 0, 2, 22: 2(22) M = -(8 + 8000)/4, so M = -45.5
  // R1 = 1 - 45.5/2 = -21.75, R3 = 10 - 45.5/20 = 7.725, R2 = 22 + 21.75 - 7.725 = 36.025 lb
  // Moment: 36.025 x 11.25 / 2 = 202.64 lb-in
  const uneven = { size: [22, 11.25, 1.5] as [number, number, number], rods: [0, 2, 22], loadLb: 15.6937 };

  it("can't be verified, even with a rating that covers the worst load", () => {
    // Limits 100 lb and 600 lb-in, both well over the actual values.
    for (const check of [checkMountLoad, checkMountMoment]) {
      const result = check(shelf(uneven));
      expect(missingFrom(result)).toEqual([upwardOn("rod-1 (21.8 lb)")]);
      expect(inputValue(result, "Worst load on one rod")).toBeCloseTo(36.025, 3);
    }
    // A rated moment doesn't say which way it applies either.
    const input = shelf({ ...uneven, hardware: { ratedMomentLbIn: 900 } });
    expect(missingFrom(checkMountMoment(input))).toEqual([upwardOn("rod-1 (21.8 lb)")]);
  });

  it("still fail on size, and show the upward push as information", () => {
    // A made-up 30 lb rating: 36.025 > 30 lb, and 202.64 > 30 x 12 / 2 = 180 lb-in
    for (const check of [checkMountLoad, checkMountMoment]) {
      const result = measured(check(shelf({ ...uneven, hardware: { loadRatingLb: 30 } })));
      expect(result.status).toBe("fail");
      expect(result.information).toHaveLength(1);
      expect(result.information[0]?.name).toContain("rod-1");
      expect(result.information[0]?.value).toBeCloseTo(21.75, 3);
    }
  });

  it("are named together with a missing rating", () => {
    const input = shelf({ ...uneven, hardware: { loadRatingLb: null } });
    expect(missingFrom(checkMountLoad(input))).toEqual([
      "load rating of Made-up test rod",
      upwardOn("rod-1 (21.8 lb)"),
    ]);
  });

  it("names every one of them", () => {
    // Self-weight as above but 24 in long: (405 / 1728) x 29.35296 = 6.8796 lb, and
    // 17.1204 lb more makes w = 1 lb/in. Rods at 0, 2, 22, 24: spans 2, 20, 2, symmetrical.
    // 2(22)M + 20M = -(8 + 8000)/4, so M = -2002/64 = -31.28125
    // R1 = R4 = 1 - 31.28125/2 = -14.640625
    const input = shelf({ size: [24, 11.25, 1.5], rods: [0, 2, 22, 24], loadLb: 17.1204 });
    expect(missingFrom(checkMountLoad(input))).toEqual([
      upwardOn("rod-1 (14.6 lb) and rod-4 (14.6 lb)"),
    ]);
  });

  it("aren't reported when a rod carries exactly nothing, apart from rounding", () => {
    // Spans S and T from a rod at 0: R1 = w S / 2 + M / S, which is 0 when M = -w S^2 / 2.
    // Put that in 2(S + T) M = -w (S^3 + T^3) / 4 and divide by w (S + T):
    //   S^2 = (S^2 - S T + T^2) / 4, so T^2 - S T - 3 S^2 = 0 and T = S (1 + sqrt 13) / 2
    for (const s of [3, 5, 7, 9, 10, 11, 13]) {
      const t = (s * (1 + Math.sqrt(13))) / 2;
      const at = (extraIn: number) =>
        shelf({ size: [s + t + extraIn, 11.25, 1.5], rods: [0, s, s + t + extraIn], loadLb: 30 });
      expect(checkMountLoad(at(0)).status).toBe("pass");
      // A span only 0.001 in longer pushes the rod up for real.
      expect(checkMountLoad(at(0.001)).status).toBe("cannot_verify");
    }
  });
});

describe("checkRodFit", () => {
  it.each([
    // Limit 1.5 x 1/2 = 0.75 in. The plan's two diameters fit, one of them exactly.
    [0.5, 1.5, "pass"],
    [0.75, 1.5, "pass"],
    [0.751, 1.5, "fail"],
    [2, 1.5, "fail"],
    // Limit 0.75 x 1/2 = 0.375 in
    [0.5, 0.75, "fail"],
  ] as const)("a %s in rod in a %s in slab: %s", (rodDiameterIn, thicknessIn, status) => {
    const input = shelf({ size: [48, 11.25, thicknessIn], hardware: { rodDiameterIn } });
    const result = measured(checkRodFit(input));
    expect(result).toMatchObject({
      id: "rod_fit",
      status,
      actual: rodDiameterIn,
      limit: thicknessIn / 2,
      unit: "in",
    });
    expect(result.assumptions.join()).toContain("Not a published limit");
  });

  it("says how thick a slab the rod needs", () => {
    // 2 / (1/2) = 4 in
    const result = checkRodFit(shelf({ hardware: { rodDiameterIn: 2 } }));
    expect(result).toMatchObject({ suggestion: expect.stringContaining("at least 4 in thick") });
  });

  it("can't verify an unknown diameter or unknown hardware", () => {
    expect(missingFrom(checkRodFit(shelf({ hardware: { rodDiameterIn: null } })))).toEqual([
      "rod diameter of Made-up test rod",
    ]);
    expect(missingFrom(checkRodFit({ ...shelf(), hardware: [] }))).toEqual([
      "hardware data for 'made-up-rod'",
    ]);
  });
});

describe("each missing hardware value on its own", () => {
  const rating = "load rating of Made-up test rod";
  const basis = `what the ${rating} applies to (a rod, a bracket or a pair)`;
  const rodsPerBracket = "number of rods per bracket of Made-up test rod";
  const depth = `shelf depth that the ${rating} was stated for`;
  const instead = ", or a rated moment instead";

  it.each([
    ["loadRatingLb", { mount_load: rating, mount_moment: rating + instead }],
    ["ratingBasis", { mount_load: basis, mount_moment: basis + instead }],
    ["rodsPerBracket", { mount_load: rodsPerBracket, mount_moment: rodsPerBracket + instead }],
    ["ratedDepthIn", { mount_load: depth, mount_moment: depth + instead }],
    ["rodDiameterIn", { front_droop: "rod diameter of Made-up test rod" }],
    ["rodLengthInsideShelfIn", {
        rod_tip_bending:
          "rod length inside the shelf of Made-up test rod, measured from the shelf's back edge and not counting any part inside the wall",
      }],
    ["ratedMomentLbIn", {}],
    // There is no rated moment here, so what one would apply to doesn't matter.
    ["ratedMomentBasis", {}],
  ] as [keyof MadeUp, Partial<Record<string, string>>][])("%s", (key, affected) => {
    // 300 lb over a bracket of 2 is 150 lb per rod, so everything else passes.
    const hardware = { loadRatingLb: 300, ratingBasis: "per_bracket", rodsPerBracket: 2 } as const;
    const input = shelf({ hardware: { ...hardware, [key]: null } });
    for (const [id, check] of checks) {
      const result = check(input);
      const missing = affected[id];
      expect(result.status).toBe(missing ? "cannot_verify" : "pass");
      expect(missingFrom(result)).toEqual(missing ? [missing] : []);
    }
  });
});

describe.each(checks)("%s", (id, check) => {
  it("carries its ID, working and assumptions", () => {
    const result = measured(check(shelf()));
    expect(result.id).toBe(id);
    expect(result.formula).toContain("<=");
    expect(result.assumptions).toContain("Rods are rigidly fixed at the wall.");
    expect(inputValue(result, "Line load")).toBeCloseTo(3.6199833, 6);
  });

  it("can't verify mixed hardware, even if every kind is known", () => {
    const input = shelf();
    const [first, ...rest] = input.design.mountingPoints;
    const mountingPoints = [{ ...first!, hardwareId: "made-up-other" }, ...rest];
    const mixed = {
      ...input,
      design: { ...input.design, mountingPoints },
      hardware: [...input.hardware, madeUpHardware({ id: "made-up-other" })],
    };
    expect(missingFrom(check(mixed))).toEqual([
      "the same hardware for every rod (the design uses made-up-other, made-up-rod)",
    ]);
  });

  it("can't verify unknown hardware", () => {
    expect(missingFrom(check({ ...shelf(), hardware: [] }))).toEqual([
      "hardware data for 'made-up-rod'",
    ]);
  });

  it("names what is missing from the slab and the hardware together", () => {
    expect(missingFrom(check({ ...shelf({ rods: [24] }), hardware: [] }))).toEqual([
      "at least 2 rods (the design has 1)",
      "hardware data for 'made-up-rod'",
    ]);
  });

  it("gives the same numbers whatever order the rods are listed in", () => {
    const input = shelf({ rods: [5, 20, 43] });
    const mountingPoints = [...input.design.mountingPoints].reverse();
    expect(check({ ...input, design: { ...input.design, mountingPoints } })).toEqual(check(input));
  });

  it("never throws or passes on sizes too large to calculate", () => {
    const big = 1e200;
    const input = shelf({
      size: [big, big, big],
      rods: [0, big / 2, big],
      hardware: { ratedDepthIn: big, ratedMomentLbIn: big },
    });
    const result = check(input);
    expect(CheckResult.safeParse(result).error).toBeUndefined();
    expect(result.status).not.toBe("pass");
  });
});

describe("property: removing a value never earns a pass", () => {
  const random = seededRandom(1);
  const between = (low: number, high: number) => low + random() * (high - low);
  const pick = <T>(options: readonly T[]): T => options[Math.floor(random() * options.length)]!;

  const randomShelf = () => {
    const lengthIn = between(24, 96);
    const rods = Array.from({ length: pick([2, 3, 4]) }, () => between(0, lengthIn));
    return shelf({
      size: [lengthIn, between(5, 16), pick([0.75, 1, 1.5])],
      rods,
      loadLb: between(10, 300),
      materialId: pick(woodMaterials).id,
      hardware: {
        loadRatingLb: between(50, 600),
        ratingBasis: pick(["per_rod", "per_bracket", "per_pair"]),
        rodsPerBracket: pick([1, 2, 3]),
        ratedDepthIn: between(8, 16),
        ratedMomentLbIn: pick([null, between(100, 2000)]),
        ratedMomentBasis: pick(["per_rod", "per_bracket", "per_pair"]),
        rodDiameterIn: pick([0.5, 0.625, 0.75]),
        rodLengthInsideShelfIn: between(3, 10),
      },
    });
  };

  type Removal = { name: string; input: RodCheckInput };
  function removals(input: RodCheckInput): Removal[] {
    const [hardware] = input.hardware;
    const without = (key: keyof Hardware): Removal => ({
      name: key,
      input: { ...input, hardware: [{ ...hardware!, [key]: null }] },
    });
    const withoutWood = (key: "specificGravity" | "tensionPerpendicularPsi"): Removal => ({
      name: key,
      input: { ...input, materials: input.materials.map((wood) => ({ ...wood, [key]: null })) },
    });
    const oneRod = input.design.mountingPoints.slice(0, 1);
    return [
      without("loadRatingLb"),
      without("ratingBasis"),
      without("rodsPerBracket"),
      without("ratedDepthIn"),
      without("ratedMomentLbIn"),
      without("ratedMomentBasis"),
      without("rodDiameterIn"),
      without("rodLengthInsideShelfIn"),
      withoutWood("specificGravity"),
      withoutWood("tensionPerpendicularPsi"),
      { name: "hardware", input: { ...input, hardware: [] } },
      { name: "materials", input: { ...input, materials: [] } },
      { name: "rods", input: { ...input, design: { ...input.design, mountingPoints: oneRod } } },
    ];
  }

  /** What each check needs, written out separately from the code under test. */
  function needs(id: string, { hardware: [hardware] }: RodCheckInput): string[] {
    if (id === "rod_fit") return ["hardware", "rodDiameterIn"];
    const always = ["specificGravity", "hardware", "materials", "rods"];
    if (id === "front_droop") return [...always, "rodDiameterIn"];
    if (id === "rod_tip_bending") return [...always, "rodLengthInsideShelfIn", "tensionPerpendicularPsi"];
    // A rated moment is an alternative to the load rating, so only one of them is needed.
    // It still needs its own basis, and must not fall back to the load rating without it.
    if (id === "mount_moment" && hardware!.ratedMomentLbIn) {
      const shared = hardware!.ratedMomentBasis !== "per_rod";
      return [...always, "ratedMomentBasis", ...(shared ? ["rodsPerBracket"] : [])];
    }
    const rating = ["loadRatingLb", "ratingBasis", "ratedDepthIn"];
    if (hardware!.ratingBasis !== "per_rod") rating.push("rodsPerBracket");
    return [...always, ...rating];
  }

  const inputs = Array.from({ length: 300 }, randomShelf);

  it.each([...checks, ["rod_fit", checkRodFit] as const])("%s", (id, check) => {
    const seen = new Set<string>();
    for (const input of inputs) {
      const before = CheckResult.parse(check(input)).status;
      seen.add(before);
      const needed = needs(id, input);
      for (const removal of removals(input)) {
        const after = check(removal.input).status;
        const context = `${removal.name}: ${before} -> ${after}`;
        if (needed.includes(removal.name)) {
          expect(after, context).not.toBe("pass");
          if (before === "pass") expect(after, context).toBe("cannot_verify");
        } else if (!(id === "mount_moment" && removal.name === "ratedMomentLbIn")) {
          // The plan falls back to the load rating when there is no rated moment, and that
          // limit can be the higher one. Nothing else may change the result at all.
          expect(after, context).toBe(before);
        }
      }
    }
    // Guards against a generator that only ever produces one kind of result.
    expect(seen).toContain("pass");
    expect(seen).toContain("fail");
  });
});
