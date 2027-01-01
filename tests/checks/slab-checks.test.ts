import { describe, expect, it } from "vitest";
import { structuralConstants, woodMaterials } from "@/data";
import { checkOverhangSag, checkSag, checkWoodBending, type SlabCheckInput } from "@/domain/checks";
import { sampleDesign } from "@/domain/sample";
import { CheckResult, Design, type WoodMaterial } from "@/domain/schema";
import { solveEndMovements } from "../support/beam-solver";
import { seededRandom } from "../support/seeded-random";

const checks = [
  ["sag", checkSag],
  ["overhang_sag", checkOverhangSag],
  ["wood_bending", checkWoodBending],
] as const;

interface Shelf {
  /** Length, depth, thickness. */
  size: [number, number, number];
  rods: number[];
  loadLb: number;
  /** One per part. */
  materialIds?: string[];
  materials?: readonly WoodMaterial[];
}

/** Builds the input through the Design schema, so every case is one the app could see. */
function shelf({ size, rods, loadLb, materialIds, materials }: Shelf): SlabCheckInput {
  const [lengthIn, depthIn, thicknessIn] = size;
  const [part] = sampleDesign.parts;
  const design = Design.parse({
    ...sampleDesign,
    slab: { lengthIn, depthIn, thicknessIn },
    parts: (materialIds ?? ["pine-eastern-white"]).map((materialId, i) => ({
      ...part,
      id: `part-${i + 1}`,
      materialId,
    })),
    mountingPoints: rods.map((xIn, i) => ({ id: `rod-${i + 1}`, xIn, hardwareId: "example-rod" })),
  });
  return {
    design,
    load: { totalLb: loadLb, distribution: "uniform", basis: "user_stated" },
    materials: materials ?? woodMaterials,
    constants: structuralConstants,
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

// The plan's worked example: w = 3.61998 lb/in, I = 3.1640625 in^4, E = 1.58e6 psi.
const example = shelf({
  size: [48, 11.25, 1.5],
  rods: [8, 24, 40],
  loadLb: 160,
  materialIds: ["yellow-poplar"],
});

// A thin pine slab with easy numbers: 96 x 12 x 1 in, I = 12 x 1 / 12 = 1 in^4,
// E = 1.24e6 psi, modulus of rupture 8600 psi.
// Self-weight: 1152 in^3 = 2/3 ft^3, and 2/3 x 0.35 x 62.4 x 1.12 = 16.3072 lb.
const thin = (rods: number[], loadLb: number) => shelf({ size: [96, 12, 1], rods, loadLb });

describe("checkSag", () => {
  it("matches the plan's worked example", () => {
    // 5 x 3.61998 x 16^4 / (384 x 1.58e6 x 3.1640625)
    //   = 1,186,196 / 1,919,700,000 = 0.0006179 in
    // limit 0.02 x 16 / 12 = 0.0266667 in
    const result = measured(checkSag(example));
    expect(result.status).toBe("pass");
    expect(result.actual).toBeCloseTo(0.0006179, 7);
    expect(result.limit).toBeCloseTo(0.0266667, 7);
  });

  it("reports twice the initial sag as information, outside the verdict", () => {
    // Chosen so that sag < limit < 2 x sag, to show the estimate can't fail the check.
    // 96 x 12 x 2: I = 12 x 8 / 12 = 8 in^4, self-weight 2 x 16.3072 = 32.6144 lb
    // w = (567.3856 + 32.6144) / 96 = 6.25 lb/in, S = 48, S^4 = 5,308,416
    // 5 x 6.25 x 5,308,416 / (384 x 1.24e6 x 8) = 165,888,000 / 3,809,280,000 = 0.0435484 in
    // limit 0.02 x 48 / 12 = 0.08 in, long term 2 x 0.0435484 = 0.0870968 in
    const input = shelf({ size: [96, 12, 2], rods: [0, 48, 96], loadLb: 567.3856 });
    const result = measured(checkSag(input));
    expect(result.status).toBe("pass");
    expect(result.actual).toBeCloseTo(0.0435484, 7);
    expect(result.limit).toBeCloseTo(0.08, 10);
    expect(result.information).toHaveLength(1);
    expect(result.information[0]?.value).toBeCloseTo(0.0870968, 7);
  });

  it("fails a thin slab on two far-apart rods and says which span to shorten", () => {
    // w = (100 + 16.3072) / 96 = 1.2115333 lb/in, S = 96, S^4 = 84,934,656
    // 5 x 1.2115333 x 84,934,656 / (384 x 1.24e6 x 1) = 514,505,834 / 476,160,000 = 1.08053 in
    // limit 0.02 x 96 / 12 = 0.16 in
    const result = measured(checkSag(thin([96, 0], 100)));
    expect(result.status).toBe("fail");
    expect(result.actual).toBeCloseTo(1.08053, 5);
    expect(result.limit).toBeCloseTo(0.16, 10);
    expect(result).toMatchObject({
      suggestion: expect.stringContaining("96 in span between rod-2 and rod-1"),
    });
  });

  it("uses the longest of unequal spans", () => {
    expect(inputValue(checkSag(thin([70, 0, 20], 100)), "Longest span")).toBe(50);
  });
});

describe("checkOverhangSag", () => {
  it("matches the plan's worked example", () => {
    // 3.61998 x 8^3 x (4 x 16 + 3 x 8) / (24 x 1.58e6 x 3.1640625)
    //   = 3.61998 x 512 x 88 / 119,981,250 = 163,101.8 / 119,981,250 = 0.0013594 in
    // limit 0.02 x (2 x 8) / 12 = 0.0266667 in
    const result = measured(checkOverhangSag(example));
    expect(result.status).toBe("pass");
    expect(result.actual).toBeCloseTo(0.0013594, 7);
    expect(result.limit).toBeCloseTo(0.0266667, 7);
    // That is the overhang's own load. The whole beam, with M0 = -32 w and M1 = -16 w:
    //   w 8^4 / 8 = 512 w
    //   8 x (32 x 16 / 3 + 16 x 16 / 6 - 16^3 / 24) w = 8 x 42.6667 w = 341.333 w
    //   853.333 x 3.61998 / (1.58e6 x 3.1640625) = 3,089.05 / 4,999,218.75 = 0.00061791 in
    expect(inputValue(result, "End movement from the whole beam")).toBeCloseTo(0.00061791, 8);
  });

  it("uses the whole beam where the overhang's own load gives too little", () => {
    // The same slab on rods at 16 and 32. a = S = 16, M0 = M1 = -w 16^2 / 2 = -128 w
    //   w 16^4 / 8 = 8192 w
    //   16 x (128 x 16 / 3 + 128 x 16 / 6 - 16^3 / 24) w = 16 x 853.333 w = 13,653.33 w
    //   21,845.33 x 3.61998 / 4,999,218.75 = 0.0158184 in
    // The overhang's own load: 16^3 x (64 + 48) / 24 = 19,114.67 w, or 0.0138411 in
    // Limit 0.02 x 32 / 12 = 0.0533333 in
    const input = shelf({
      size: [48, 11.25, 1.5],
      rods: [16, 32],
      loadLb: 160,
      materialIds: ["yellow-poplar"],
    });
    const result = measured(checkOverhangSag(input));
    expect(result.status).toBe("pass");
    expect(result.actual).toBeCloseTo(0.0158184, 7);
    expect(result.limit).toBeCloseTo(0.0533333, 7);
    expect(inputValue(result, "End sag from the overhang's load alone")).toBeCloseTo(0.0138411, 7);
  });

  it("fails an end that a long span levers up, and blames the span", () => {
    // 96 x 12 x 1 pine on rods at 2 and 94: a = 2, S = 92, M0 = M1 = -2 w, w = 1.2115333
    //   w 2^4 / 8 = 2 w
    //   2 x (2 x 92 / 3 + 2 x 92 / 6 - 92^3 / 24) w = 2 x (92 - 32,445.33) w = -64,706.67 w
    //   -64,704.67 x 1.2115333 / 1.24e6 = -0.0632195 in, so it rises
    // The overhang's own load gives only 8 x (368 + 6) / 24 x w / 1.24e6 = 0.0001218 in
    // Limit 0.02 x 4 / 12 = 0.0066667 in
    const result = measured(checkOverhangSag(thin([2, 94], 100)));
    expect(result).toMatchObject({
      status: "fail",
      suggestion: expect.stringContaining("92 in span"),
    });
    expect(result.actual).toBeCloseTo(0.0632195, 6);
    expect(result.limit).toBeCloseTo(0.0066667, 7);
    expect(inputValue(result, "End movement from the whole beam")).toBeCloseTo(-0.0632195, 6);
  });

  it("matches a separate beam solver on random layouts", () => {
    const random = seededRandom(2);
    const between = (low: number, high: number) => low + random() * (high - low);
    const governed = { wholeBeam: 0, overhangOnly: 0, rising: 0 };
    for (let n = 0; n < 400; n++) {
      const lengthIn = between(24, 96);
      const count = 2 + Math.floor(random() * 4);
      // One rod in each equal slice of the shelf, and at least 1 in between neighbors.
      const slice = lengthIn / count;
      const rods = Array.from({ length: count }, (_, i) => between(i * slice, (i + 1) * slice - 1));
      const result = checkOverhangSag(
        shelf({ size: [lengthIn, between(5, 16), between(0.75, 2)], rods, loadLb: between(10, 300) }),
      );
      const { actual, limit } = measured(result);
      const w = inputValue(result, "Line load")!;
      const stiffness = 1.24e6 * inputValue(result, "Moment of inertia")!;
      const { leftIn, rightIn } = solveEndMovements(lengthIn, rods, w, stiffness);

      const ends = [
        { side: "left", movementIn: leftIn, a: rods[0]!, s: rods[1]! - rods[0]! },
        { side: "right", movementIn: rightIn, a: lengthIn - rods.at(-1)!, s: rods.at(-1)! - rods.at(-2)! },
      ].map((end) => {
        const ownLoadIn = (w * end.a ** 3 * (4 * end.s + 3 * end.a)) / (24 * stiffness);
        const sagIn = Math.max(Math.abs(end.movementIn), ownLoadIn);
        // 0.02 in per ft of 2a
        return { ...end, ownLoadIn, sagIn, limitIn: (0.02 * 2 * end.a) / 12 };
      });
      const [left, right] = ends as [(typeof ends)[number], (typeof ends)[number]];
      const worst = right.sagIn / right.limitIn > left.sagIn / left.limitIn ? right : left;

      const context = `rods ${rods.join(", ")} on ${lengthIn} in`;
      expect(inputValue(result, `Overhang, ${worst.side} end`), context).toBeCloseTo(worst.a, 9);
      const movementIn = inputValue(result, "End movement from the whole beam")!;
      expect(Math.abs(movementIn - worst.movementIn), context).toBeLessThan(1e-9);
      expect(Math.abs(actual - worst.sagIn), context).toBeLessThan(1e-9);
      expect(limit, context).toBeCloseTo(worst.limitIn, 9);

      if (worst.sagIn === worst.ownLoadIn) governed.overhangOnly += 1;
      else governed.wholeBeam += 1;
      if (worst.movementIn < 0) governed.rising += 1;
    }
    // Guards against a generator that never reaches one of the cases.
    for (const times of Object.values(governed)) expect(times).toBeGreaterThan(20);
  });

  it("has a test solver that agrees with the reference values and the textbook", () => {
    // From a separate solver, for w = 3.62 and E I = 1.58e6 x 3.1640625: 0.015818 and 0.000618 in
    const stiffness = 1.58e6 * 3.1640625;
    const two = solveEndMovements(48, [16, 32], 3.62, stiffness);
    expect(two.leftIn).toBeCloseTo(0.015818, 6);
    expect(two.rightIn).toBeCloseTo(0.015818, 6);
    const three = solveEndMovements(48, [8, 24, 40], 3.62, stiffness);
    expect(three.leftIn).toBeCloseTo(0.000618, 6);
    expect(three.rightIn).toBeCloseTo(0.000618, 6);
    // One overhang, a = 5 and S = 15, w = E I = 1, M0 = -12.5, M1 = 0:
    // 625 / 8 + 5 x (12.5 x 15 / 3 - 3375 / 24) = 78.125 + 5 x (62.5 - 140.625) = -312.5
    expect(solveEndMovements(20, [0, 15], 1, 1).rightIn).toBeCloseTo(-312.5, 6);
  });

  it("passes with zero sag when the rods are at the shelf ends", () => {
    const result = measured(checkOverhangSag(thin([0, 96], 100)));
    expect(result).toMatchObject({ status: "pass", actual: 0, limit: 0 });
  });

  it("fails a long overhang, and ignores the end with a rod on it", () => {
    // w = 1.2115333, a = 48, S = 48:
    // 1.2115333 x 110,592 x (192 + 144) / (24 x 1.24e6 x 1)
    //   = 45,019,260 / 29,760,000 = 1.51274 in
    // The whole beam, with M0 = -48^2 / 2 w = -1152 w and M1 = 0, gives a little less:
    //   48^4 / 8 + 48 x (1152 x 48 / 3 - 48^3 / 24) = 663,552 + 663,552 = 1,327,104 w = 1.29664 in
    // limit 0.02 x 96 / 12 = 0.16 in
    const result = measured(checkOverhangSag(thin([0, 48], 100)));
    expect(result.status).toBe("fail");
    expect(result.actual).toBeCloseTo(1.51274, 5);
    expect(result.limit).toBeCloseTo(0.16, 10);
    expect(result).toMatchObject({
      suggestion: expect.stringContaining("48 in overhang at the right end"),
    });
  });

  it("picks the end that uses most of its limit, even if its overhang is shorter", () => {
    // Overhangs 10 (next to a span of 8) and 9 (next to a span of 30).
    // Middle moment: 8(-50) + 2(38)M + 30(-40.5) = -(512 + 27,000) / 4, so M = -69.25 (x w)
    // Left:  whole beam 10^4 / 8 + 10 x (50 x 8/3 + 69.25 x 8/6 - 512/24) = 1250 + 2043.3 = 3293.3
    //        own load 1000 x 62 / 24 = 2583.3, so 3293.3 / 10 = 329.3 per inch of overhang
    // Right: whole beam 9^4 / 8 + 9 x (40.5 x 10 + 69.25 x 5 - 1125) = 820.1 - 3363.8 = -2543.6
    //        own load 729 x 147 / 24 = 4465.1, so 4465.1 / 9 = 496.1 per inch of overhang
    // The limit is proportional to the overhang, so the right end uses more of it.
    const result = checkOverhangSag(shelf({ size: [57, 12, 1], rods: [10, 18, 48], loadLb: 50 }));
    expect(inputValue(result, "Overhang, right end")).toBe(9);
    expect(inputValue(result, "Span next to it")).toBe(30);
  });
});

describe("checkWoodBending", () => {
  it("matches the plan's worked example", () => {
    // Span: w x 16^2 / 8 = 32 w. Overhang: w x 8^2 / 2 = 32 w. Middle support: 16 w.
    // M = 32 x 3.61998 = 115.839 lb-in
    // 6 x 115.839 / (11.25 x 1.5^2) = 695.037 / 25.3125 = 27.4582 psi
    // limit 10,100 / 4 = 2525 psi
    const result = measured(checkWoodBending(example));
    expect(result.status).toBe("pass");
    expect(inputValue(result, "Governing moment")).toBeCloseTo(115.839, 3);
    expect(result.actual).toBeCloseTo(27.4582, 4);
    expect(result.limit).toBe(2525);
  });

  it("fails when a long span is overloaded", () => {
    // w = (400 + 16.3072) / 96 = 4.3365333 lb/in
    // M = 4.3365333 x 96^2 / 8 = 4995.6864 lb-in
    // 6 x 4995.6864 / (12 x 1) = 2497.8432 psi, limit 8600 / 4 = 2150 psi
    const result = measured(checkWoodBending(thin([0, 96], 400)));
    expect(result.status).toBe("fail");
    expect(result.actual).toBeCloseTo(2497.8432, 4);
    expect(result.limit).toBe(2150);
    expect(result).toMatchObject({
      suggestion: expect.stringContaining("96 in span between rod-1 and rod-2"),
    });
  });

  it("fails on the overhang when that bends the wood more than the span does", () => {
    // w = 4.3365333, S = 32, a = 64. Span: 128 w. Overhang: 2048 w = 8881.2203 lb-in
    // 6 x 8881.2203 / 12 = 4440.6101 psi
    const result = measured(checkWoodBending(thin([0, 32], 400)));
    expect(result.status).toBe("fail");
    expect(result.actual).toBeCloseTo(4440.6101, 3);
    expect(result).toMatchObject({
      suggestion: expect.stringContaining("64 in overhang at the right end"),
    });
  });

  it("includes the continuous-beam support moment", () => {
    // Two equal 48 in spans: w x 48^2 / 8 = 288 w over the middle rod, the same as the span
    // moment. w = 1.2115333, so 348.9216 lb-in.
    const result = checkWoodBending(thin([0, 48, 96], 100));
    expect(inputValue(result, "Largest support moment")).toBeCloseTo(348.9216, 4);
    expect(inputValue(result, "Governing moment")).toBeCloseTo(348.9216, 4);
  });
});

describe.each(checks)("%s", (id, check) => {
  it("carries its ID, working and assumptions", () => {
    const result = measured(check(example));
    expect(result.id).toBe(id);
    expect(result.formula).toContain("<=");
    expect(result.assumptions.length).toBeGreaterThan(0);
    for (const [name, value] of [
      ["Slab length", 48],
      ["Slab depth", 11.25],
      ["Slab thickness", 1.5],
      ["User load", 160],
      ["Specific gravity", 0.42],
      ["Water density", 62.4],
      ["Moisture weight factor", 1.12],
    ] as const) {
      expect(inputValue(result, name)).toBe(value);
    }
  });

  it("gives the same numbers whatever order the rods are listed in", () => {
    const { design } = example;
    const reversed = { ...design, mountingPoints: [...design.mountingPoints].reverse() };
    expect(check({ ...example, design: reversed })).toEqual(check(example));
  });

  it("can't verify a shelf on one rod", () => {
    expect(missingFrom(check(thin([48], 100)))).toEqual(["at least 2 rods (the design has 1)"]);
  });

  it("can't verify rods that share a position", () => {
    expect(missingFrom(check(thin([10, 80, 10], 100)))).toEqual([
      expect.stringContaining("different position for every rod"),
    ]);
  });

  it("can't verify an unknown or mixed wood", () => {
    const size: Shelf["size"] = [48, 11.25, 1.5];
    const unknown = shelf({ size, rods: [8, 40], loadLb: 50, materialIds: ["mystery-wood"] });
    expect(missingFrom(check(unknown))).toEqual(["wood data for material 'mystery-wood'"]);

    const materialIds = ["oak-white", "pine-loblolly"];
    const mixed = shelf({ size, rods: [8, 40], loadLb: 50, materialIds });
    expect(missingFrom(check(mixed))).toEqual([
      "one wood species for the whole slab (its parts use oak-white, pine-loblolly)",
    ]);
  });

  it("names every missing value at once", () => {
    const materials = woodMaterials.map((wood) => ({
      ...wood,
      specificGravity: null,
      modulusOfElasticityPsi: null,
      modulusOfRupturePsi: null,
    }));
    const input = shelf({ size: [48, 12, 1], rods: [24], loadLb: 50, materials });
    const strength = id === "wood_bending" ? "modulus of rupture" : "modulus of elasticity (e)";
    expect(missingFrom(check(input))).toEqual([
      "specific gravity for Pine, eastern white",
      `${strength} for Pine, eastern white`,
      "at least 2 rods (the design has 1)",
    ]);
  });

  it("still verifies when the only unknown value is one it doesn't use", () => {
    const unused = id === "wood_bending" ? "modulusOfElasticityPsi" : "modulusOfRupturePsi";
    const materials = woodMaterials.map((wood) => ({
      ...wood,
      [unused]: null,
      tensionPerpendicularPsi: null,
    }));
    expect(check({ ...example, materials }).status).toBe("pass");
  });

  it("never throws or passes on sizes too extreme to calculate", () => {
    for (const size of [1e-200, 1e200]) {
      const input = shelf({ size: [size, size, size], rods: [0, size / 2, size], loadLb: 1 });
      const result = check(input);
      expect(CheckResult.safeParse(result).error).toBeUndefined();
      expect(result.status).toBe("cannot_verify");
    }
  });
});
