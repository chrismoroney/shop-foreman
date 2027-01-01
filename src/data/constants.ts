import { StructuralConstants } from "@/domain/schema";

export const structuralConstants: StructuralConstants = StructuralConstants.parse({
  steelModulusOfElasticityPsi: {
    basis: "sourced",
    value: 29_000_000,
    source: {
      kind: "published",
      title:
        "American Institute of Steel Construction, Specification for the Design, Fabrication, and Erection of Structural Steel for Buildings",
      url: "https://www.aisc.org/globalassets/aisc/manual/15th-ed-ref-list/specification-for-the-design-fabrication-and-erection-of-structural-steel-for-buildings.pdf",
      locator: "Symbol list, E (printed as 29,000 ksi)",
    },
  },
  waterDensityLbPerFt3: {
    basis: "sourced",
    value: 62.4,
    source: { kind: "plan", document: "docs/plan.md", locator: "Checks, self-weight formula" },
  },
  moistureWeightFactor: {
    basis: "sourced",
    value: 1.12,
    source: { kind: "plan", document: "docs/plan.md", locator: "Checks, self-weight formula" },
  },
  sagLimitInPerFt: {
    basis: "sourced",
    value: 0.02,
    source: {
      kind: "published",
      title: "The Sagulator",
      url: "https://woodbin.com/calcs/sagulator/",
      locator: "Target sag, 0.02 in per foot or less",
    },
  },
  longTermSagFactor: {
    basis: "sourced",
    value: 2,
    source: {
      kind: "published",
      title: "USDA Forest Products Laboratory, Wood Handbook, FPL-GTR-282 (2021)",
      url: "https://research.fs.usda.gov/download/treesearch/62244.pdf",
      locator:
        "Chapter 5, Creep and Relaxation: added deformation over several years may approximately equal the initial deformation, so the total is about 2x",
    },
  },
  woodBendingSafetyFactor: {
    basis: "project_judgment",
    value: 4,
    note: "Bending stress is limited to a quarter of the modulus of rupture. Not a published limit.",
  },
  rodTipSafetyFactor: {
    basis: "project_judgment",
    value: 4,
    note: "Cross-grain stress is limited to a quarter of the tension strength perpendicular to grain. Not a published limit.",
  },
  frontDroopDepthDivisor: {
    basis: "project_judgment",
    value: 180,
    note: "The front edge may droop by up to the shelf depth / 180. Not a published limit.",
  },
  rodFitThicknessFraction: {
    basis: "project_judgment",
    value: 0.5,
    note: "A rod may be up to half as thick as the slab, to leave wood above and below it. Not a published limit.",
  },
  studAlignmentLimitIn: {
    basis: "project_judgment",
    value: 0.25,
    note: "A rod may sit up to 0.25 in from a stud center. Not a published limit.",
  },
  slabAssemblyToleranceIn: {
    basis: "project_judgment",
    value: 0.01,
    note: "Parts may differ from the slab size, and the slab from the size asked for, by up to 0.01 in. Not a published limit.",
  },
} satisfies StructuralConstants);
