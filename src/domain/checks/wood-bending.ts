import type { CheckResult } from "../schema";
import {
  cannotVerify,
  compare,
  constantInput,
  inches,
  prepareSlab,
  slabAssumptions,
  type Description,
  type SlabCheckInput,
} from "./shared";
import { solveContinuousBeam } from "./statics";

export function checkWoodBending(input: SlabCheckInput): CheckResult {
  const safetyFactor = input.constants.woodBendingSafetyFactor.value;
  const description: Description = {
    id: "wood_bending",
    label: "Bending stress in the wood",
    formula: `6 M / (b t^2) <= modulus of rupture / ${safetyFactor}, where M is the largest of w S^2 / 8, w a^2 / 2 and the continuous-beam support moments`,
    assumptions: [
      ...slabAssumptions,
      input.constants.woodBendingSafetyFactor.note,
    ],
  };

  const factorInput = constantInput("Safety factor", input.constants.woodBendingSafetyFactor, "");
  const prepared = prepareSlab(input, "modulusOfRupturePsi");
  if (!prepared.ok) return cannotVerify(description, prepared.missing, [...prepared.inputs, factorInput]);
  const { wood, layout, wLbPerIn, inputs } = prepared.statics;
  const { depthIn, thicknessIn } = input.design.slab;

  const span = layout.spans.reduce((a, b) => (b.lengthIn > a.lengthIn ? b : a));
  const overhang = layout.overhangs.reduce((a, b) => (b.lengthIn > a.lengthIn ? b : a));
  const support = solveContinuousBeam(layout, wLbPerIn).reduce((a, b) =>
    Math.abs(b.momentLbIn) > Math.abs(a.momentLbIn) ? b : a,
  );

  const spanMoment = (wLbPerIn * span.lengthIn ** 2) / 8;
  const overhangMoment = (wLbPerIn * overhang.lengthIn ** 2) / 2;
  const supportMoment = Math.abs(support.momentLbIn);
  const momentLbIn = Math.max(spanMoment, overhangMoment, supportMoment);

  let change = `add a rod near ${support.id}, where bending peaks`;
  if (momentLbIn === spanMoment) {
    change = `shorten the ${inches(span.lengthIn)} span between ${span.left.id} and ${span.right.id}, for example with another rod between them`;
  } else if (momentLbIn === overhangMoment) {
    change = `shorten the ${inches(overhang.lengthIn)} overhang at the ${overhang.side} end by placing a rod closer to that end than ${overhang.rod.id}`;
  }

  return compare(description, {
    actual: (6 * momentLbIn) / (depthIn * thicknessIn ** 2),
    limit: wood.modulusOfRupturePsi / safetyFactor,
    unit: "psi",
    inputs: [
      ...inputs,
      { name: "Longest span (S)", value: span.lengthIn, unit: "in" },
      { name: "Longest overhang (a)", value: overhang.lengthIn, unit: "in" },
      { name: "Span moment, w S^2 / 8", value: spanMoment, unit: "lb-in" },
      { name: "Overhang moment, w a^2 / 2", value: overhangMoment, unit: "lb-in" },
      { name: "Largest support moment, continuous beam", value: supportMoment, unit: "lb-in" },
      { name: "Governing moment (M)", value: momentLbIn, unit: "lb-in" },
      factorInput,
    ],
    information: [],
    suggestion: `Use a thicker slab or a stronger wood, or ${change}.`,
  });
}
