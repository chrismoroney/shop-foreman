import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  hardwareCatalog,
  lumberDefaults,
  lumberStock,
  referenceLoads,
  structuralConstants,
  woodMaterials,
} from "@/data";
import { parseCatalog } from "@/data/catalog";
import { sampleDesign } from "@/domain/sample";
import {
  Hardware,
  LumberDefaults,
  LumberStock,
  ReferenceLoad,
  StructuralConstants,
  WoodMaterial,
} from "@/domain/schema";

const catalogs = [
  { name: "wood materials", schema: z.array(WoodMaterial), entries: woodMaterials },
  { name: "lumber stock", schema: z.array(LumberStock), entries: lumberStock },
  { name: "reference loads", schema: z.array(ReferenceLoad), entries: referenceLoads },
  { name: "hardware", schema: z.array(Hardware), entries: hardwareCatalog },
];

describe("data files", () => {
  it.each(catalogs)("$name parse and have unique IDs", ({ schema, entries }) => {
    expect(schema.safeParse(entries).error).toBeUndefined();
    const ids = entries.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("parse for the constants and lumber defaults", () => {
    expect(StructuralConstants.safeParse(structuralConstants).error).toBeUndefined();
    expect(LumberDefaults.safeParse(lumberDefaults).error).toBeUndefined();
  });

  it("refuse to load with a duplicate ID", () => {
    const [load] = referenceLoads;
    expect(() => parseCatalog(ReferenceLoad, [load!, load!])).toThrow("duplicate id 'books'");
  });

  it("cover the sample design, whose part is the full size of its stock", () => {
    for (const part of sampleDesign.parts) {
      expect(woodMaterials.map(({ id }) => id)).toContain(part.materialId);
      const stock = lumberStock.find(({ id }) => id === part.stockId);
      expect(stock?.actualThicknessIn.value).toBe(part.thicknessIn);
      expect(stock?.actualWidthIn.value).toBe(part.widthIn);
    }
  });

  it("list no hardware until there is a manufacturer spec to cite", () => {
    expect(hardwareCatalog).toEqual([]);
  });
});

describe("wood materials", () => {
  // Retyped from the table in docs/plan.md: name, specific gravity, modulus of
  // rupture (psi), modulus of elasticity (10^6 psi), tension perpendicular (psi).
  it.each([
    ["Yellow-poplar", 0.42, 10100, 1.58, 540],
    ["Oak, northern red", 0.63, 14300, 1.82, 800],
    ["Oak, white", 0.68, 15200, 1.78, 800],
    ["Maple, red", 0.54, 13400, 1.64, null],
    ["Maple, sugar", 0.63, 15800, 1.83, null],
    ["Walnut, black", 0.55, 14600, 1.68, 690],
    ["Douglas-fir, coast", 0.48, 12400, 1.95, 340],
    ["Pine, eastern white", 0.35, 8600, 1.24, 310],
    ["Pine, loblolly", 0.51, 12800, 1.79, 470],
  ])("%s matches the plan", (name, gravity, rupture, elasticityMillions, tension) => {
    const wood = woodMaterials.find((material) => material.name === name);
    expect(wood?.specificGravity?.value).toBe(gravity);
    expect(wood?.modulusOfRupturePsi?.value).toBe(rupture);
    expect(wood?.modulusOfElasticityPsi?.value).toBeCloseTo(elasticityMillions * 1e6, 3);
    // Undefined would mean the species is missing, which is not the same as null.
    expect(wood && (wood.tensionPerpendicularPsi?.value ?? null)).toBe(tension);
    expect(wood?.specificGravity?.source.locator).toContain(`Table 5-3b, ${name}, 12%`);
  });

  it("has only the plan's nine species", () => {
    expect(woodMaterials).toHaveLength(9);
  });

  it("rejects a value with no published source", () => {
    const [wood] = woodMaterials;
    const withGravity = (specificGravity: unknown) =>
      WoodMaterial.safeParse({ ...wood, specificGravity }).success;
    expect(withGravity(null)).toBe(true);
    expect(withGravity(0.42)).toBe(false);
    expect(withGravity({ value: 0.42, source: { kind: "user", note: "a guess" } })).toBe(false);
  });
});

describe("lumber stock", () => {
  it.each([
    ["1x4", 0.75, 3.5],
    ["1x6", 0.75, 5.5],
    ["1-1/4x8", 1, 7.25],
    ["2x10", 1.5, 9.25],
    ["2x12", 1.5, 11.25],
  ])("%s has the plan's actual size", (nominalName, thicknessIn, widthIn) => {
    const stock = lumberStock.find((entry) => entry.nominalName === nominalName);
    expect(stock?.actualThicknessIn.value).toBe(thicknessIn);
    expect(stock?.actualWidthIn.value).toBe(widthIn);
  });

  it("labels the kerf and sold lengths as assumptions", () => {
    expect(lumberDefaults.kerfIn).toMatchObject({ basis: "assumption", value: 1 / 8 });
    for (const { soldLengthsIn } of [lumberDefaults, ...lumberStock]) {
      expect(soldLengthsIn.basis).toBe("assumption");
      expect(soldLengthsIn.value).toEqual([6 * 12, 8 * 12, 10 * 12, 12 * 12]);
    }
  });
});

describe("constants", () => {
  it("match the plan and say where each came from", () => {
    const summary = Object.fromEntries(
      Object.entries(structuralConstants).map(([key, constant]) => [
        key,
        [constant.value, constant.basis === "sourced" ? constant.source.kind : constant.basis],
      ]),
    );
    expect(summary).toEqual({
      steelModulusOfElasticityPsi: [29_000 * 1000, "published"],
      waterDensityLbPerFt3: [62.4, "plan"],
      moistureWeightFactor: [1.12, "plan"],
      sagLimitInPerFt: [0.02, "published"],
      longTermSagFactor: [2, "published"],
      woodBendingSafetyFactor: [4, "project_judgment"],
      rodTipSafetyFactor: [4, "project_judgment"],
      frontDroopDepthDivisor: [180, "project_judgment"],
      rodFitThicknessFraction: [0.5, "project_judgment"],
      studAlignmentLimitIn: [0.25, "project_judgment"],
      slabAssemblyToleranceIn: [0.01, "project_judgment"],
    });
  });

  it("reproduce the self-weight in the plan's worked example", () => {
    // 48 x 11.25 x 1.5 = 810 in3; / 1728 = 0.46875 ft3
    // 0.46875 x 0.42 x 62.4 x 1.12 = 13.759 lb
    const poplar = woodMaterials.find(({ id }) => id === "yellow-poplar");
    const selfWeightLb =
      ((48 * 11.25 * 1.5) / 1728) *
      (poplar?.specificGravity?.value ?? NaN) *
      structuralConstants.waterDensityLbPerFt3.value *
      structuralConstants.moistureWeightFactor.value;
    expect(selfWeightLb).toBeCloseTo(13.759, 3);
  });

  it("can't relabel a judgment call as sourced", () => {
    const { sagLimitInPerFt } = structuralConstants;
    const relabeled = { ...structuralConstants, woodBendingSafetyFactor: sagLimitInPerFt };
    expect(StructuralConstants.safeParse(relabeled).success).toBe(false);
  });
});

describe("reference loads", () => {
  it("has the plan's range for books, and rejects a reversed one", () => {
    const books = referenceLoads.find(({ id }) => id === "books");
    expect(books).toMatchObject({ minLbPerFt: 20, maxLbPerFt: 40 });
    expect(ReferenceLoad.safeParse({ ...books, minLbPerFt: 41 }).success).toBe(false);
  });
});
