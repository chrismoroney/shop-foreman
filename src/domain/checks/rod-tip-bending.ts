import type { CheckResult } from "../schema";
import {
  findHardware,
  prepareRods,
  readRodLength,
  rodLengthName,
  rodAssumptions,
  type RodCheckInput,
} from "./hardware";
import { cannotVerify, compare, constantInput, type Description } from "./shared";

export function checkRodTipBending(input: RodCheckInput): CheckResult {
  const { depthIn, thicknessIn } = input.design.slab;
  const safetyFactor = input.constants.rodTipSafetyFactor.value;
  const description: Description = {
    id: "rod_tip_bending",
    label: "Cross-grain bending past the rod tips",
    formula: `6 m / t^2 <= tension strength perpendicular to grain / ${safetyFactor}, where m = (w / b) c^2 / 2 per inch of length and c = b - r`,
    assumptions: [
      ...rodAssumptions,
      "Rod length means the length inside the shelf, measured from the shelf's back edge. Any part of a rod inside the wall doesn't count.",
      input.constants.rodTipSafetyFactor.note,
    ],
  };

  // A rod that sticks out of the front is wrong whatever else is known, and
  // squaring a negative c would hide it. So compare the lengths instead.
  const found = findHardware(input);
  const known = found.ok ? found.values.rodLengthInsideShelfIn : null;
  if (known && known.value > depthIn) {
    const knownLengthIn = known.value;
    return compare(
      { ...description, formula: "r <= b, so that the rods fit inside the shelf" },
      {
        actual: knownLengthIn,
        limit: depthIn,
        unit: "in",
        inputs: [
          { name: "Slab depth (b)", value: depthIn, unit: "in" },
          { name: rodLengthName, ...known, unit: "in" },
        ],
        information: [],
        suggestion: `The rods reach ${knownLengthIn} in from the shelf's back edge, past the ${depthIn} in shelf depth. Use a deeper shelf or shorter rods.`,
      },
    );
  }

  const factorInput = constantInput("Safety factor", input.constants.rodTipSafetyFactor, "");
  const prepared = prepareRods(input, "tensionPerpendicularPsi", readRodLength);
  if (!prepared.ok) return cannotVerify(description, prepared.missing, [...prepared.inputs, factorInput]);
  const { statics, hardware: rodLengthInsideShelfIn } = prepared.values;
  const pastTipIn = depthIn - rodLengthInsideShelfIn;
  const momentPerInLb = ((statics.wLbPerIn / depthIn) * pastTipIn ** 2) / 2;

  return compare(description, {
    actual: (6 * momentPerInLb) / thicknessIn ** 2,
    limit: statics.wood.tensionPerpendicularPsi / safetyFactor,
    unit: "psi",
    inputs: [
      ...prepared.inputs,
      { name: "Wood past the rod tip (c)", value: pastTipIn, unit: "in" },
      { name: "Moment per inch of length (m)", value: momentPerInLb, unit: "lb-in/in" },
      factorInput,
    ],
    information: [],
    suggestion:
      "Use rods that reach further into the shelf without going past its front edge, a thicker slab, a shallower shelf or a wood that is stronger across the grain.",
  });
}
