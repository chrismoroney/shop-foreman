import type { CheckResult } from "../schema";
import {
  findHardware,
  prepareRods,
  readRodLength,
  rodAssumptions,
  type RodCheckInput,
} from "./hardware";
import { cannotVerify, compare, type Description } from "./shared";

export function checkRodTipBending(input: RodCheckInput): CheckResult {
  const { depthIn, thicknessIn } = input.design.slab;
  const safetyFactor = input.constants.rodTipSafetyFactor.value;
  const description: Description = {
    id: "rod_tip_bending",
    label: "Cross-grain bending past the rod tips",
    formula: `6 m / t^2 <= tension strength perpendicular to grain / ${safetyFactor}, where m = (w / b) c^2 / 2 per inch of length and c = b - r`,
    assumptions: [
      ...rodAssumptions,
      "Rod length is measured from the back edge of the shelf. Any part of a rod inside the wall doesn't count.",
      `The safety factor of ${safetyFactor} is a project judgment call, not a published limit.`,
    ],
  };

  // A rod that sticks out of the front is wrong whatever else is known, and
  // squaring a negative c would hide it. So compare the lengths instead.
  const found = findHardware(input);
  const knownLengthIn = found.ok ? found.values.rodLengthIn?.value : undefined;
  if (knownLengthIn !== undefined && knownLengthIn > depthIn) {
    return compare(
      { ...description, formula: "r <= b, so that the rods fit inside the shelf" },
      {
        actual: knownLengthIn,
        limit: depthIn,
        unit: "in",
        inputs: [
          { name: "Slab depth (b)", value: depthIn, unit: "in" },
          { name: "Rod length (r)", value: knownLengthIn, unit: "in" },
        ],
        information: [],
        suggestion: `The ${knownLengthIn} in rods are longer than the ${depthIn} in shelf depth. Use a deeper shelf or shorter rods.`,
      },
    );
  }

  const prepared = prepareRods(input, "tensionPerpendicularPsi", readRodLength);
  if (!prepared.ok) return cannotVerify(description, prepared.missing, prepared.inputs);
  const { statics, hardware: rodLengthIn } = prepared.values;
  const pastTipIn = depthIn - rodLengthIn;
  const momentPerInLb = ((statics.wLbPerIn / depthIn) * pastTipIn ** 2) / 2;

  return compare(description, {
    actual: (6 * momentPerInLb) / thicknessIn ** 2,
    limit: statics.wood.tensionPerpendicularPsi / safetyFactor,
    unit: "psi",
    inputs: [
      ...prepared.inputs,
      { name: "Wood past the rod tip (c)", value: pastTipIn, unit: "in" },
      { name: "Moment per inch of length (m)", value: momentPerInLb, unit: "lb-in/in" },
      { name: "Safety factor", value: safetyFactor, unit: "" },
    ],
    information: [],
    suggestion:
      "Use longer rods that still fit inside the shelf, a thicker slab, a shallower shelf or a wood that is stronger across the grain.",
  });
}
