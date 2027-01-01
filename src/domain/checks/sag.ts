import type { CheckResult } from "../schema";
import {
  cannotVerify,
  compare,
  inches,
  prepareSlab,
  sagLimitIn,
  slabAssumptions,
  type Description,
  type SlabCheckInput,
} from "./shared";

export function checkSag(input: SlabCheckInput): CheckResult {
  const { constants } = input;
  const description: Description = {
    id: "sag",
    label: "Sag between rods",
    formula: `5 w S^4 / (384 E I) <= ${constants.sagLimitInPerFt.value} in per ft of S, where I = b t^3 / 12`,
    assumptions: [
      ...slabAssumptions,
      "Each span is treated as simply supported, which is conservative.",
      "The limit applies to the initial sag. The long-term estimate is information only.",
    ],
  };

  const prepared = prepareSlab(input, "modulusOfElasticityPsi");
  if (!prepared.ok) return cannotVerify(description, prepared.missing, prepared.inputs);
  const { wood, layout, wLbPerIn, inertiaIn4, inputs } = prepared.statics;

  // Sag grows with S^4 and the limit with S, so the longest span is the worst.
  const worst = layout.spans.reduce((a, b) => (b.lengthIn > a.lengthIn ? b : a));
  const spanIn = worst.lengthIn;
  const sagIn =
    (5 * wLbPerIn * spanIn ** 4) / (384 * wood.modulusOfElasticityPsi * inertiaIn4);
  const longTermFactor = constants.longTermSagFactor.value;

  return compare(description, {
    actual: sagIn,
    limit: sagLimitIn(spanIn, constants),
    unit: "in",
    inputs: [
      ...inputs,
      { name: "Moment of inertia (I)", value: inertiaIn4, unit: "in^4" },
      { name: "Longest span (S)", value: spanIn, unit: "in" },
      { name: "Sag limit", value: constants.sagLimitInPerFt.value, unit: "in per ft" },
    ],
    information: [
      {
        name: `Long-term sag estimate (${longTermFactor}x initial)`,
        value: longTermFactor * sagIn,
        unit: "in",
      },
    ],
    suggestion: `Shorten the ${inches(spanIn)} span between ${worst.left.id} and ${worst.right.id}, for example with another rod between them, or use a thicker slab or a stiffer wood.`,
  });
}
