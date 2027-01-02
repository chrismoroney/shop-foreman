import type { CheckResult, Design, Hardware, StructuralConstants } from "../schema";
import { findHardware, readRodDiameter } from "./hardware";
import { cannotVerify, compare, constantInput, type Description } from "./shared";

export interface RodFitInput {
  design: Pick<Design, "slab" | "mountingPoints">;
  hardware: readonly Hardware[];
  constants: StructuralConstants;
}

/** Nothing else compares the rod with the slab it goes into, and a thicker rod helps the droop. */
export function checkRodFit({ design, hardware, constants }: RodFitInput): CheckResult {
  const { thicknessIn } = design.slab;
  const fraction = constants.rodFitThicknessFraction.value;
  const description: Description = {
    id: "rod_fit",
    label: "Rods fit the slab's thickness",
    formula: `D <= t x ${fraction}`,
    assumptions: [
      "Every rod uses the same hardware.",
      "This compares sizes only. Whether the wood above and below a rod could split is not checked.",
      constants.rodFitThicknessFraction.note,
    ],
  };
  const slabInputs = [
    { name: "Slab thickness (t)", value: thicknessIn, unit: "in" },
    constantInput(
      "Largest rod, as a share of the thickness",
      constants.rodFitThicknessFraction,
      "",
    ),
  ];

  const found = findHardware({ design, hardware });
  const diameter = found.ok ? readRodDiameter(found.values) : found;
  const inputs = [...slabInputs, ...diameter.inputs];
  if (!diameter.ok) return cannotVerify(description, diameter.missing, inputs);

  return compare(description, {
    actual: diameter.values,
    limit: thicknessIn * fraction,
    unit: "in",
    inputs,
    information: [],
    suggestion: `Use a slab at least ${diameter.values / fraction} in thick, or thinner rods.`,
  });
}
