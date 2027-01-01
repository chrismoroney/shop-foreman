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
import type { Overhang } from "./statics";

export function checkOverhangSag(input: SlabCheckInput): CheckResult {
  const { constants } = input;
  const description: Description = {
    id: "overhang_sag",
    label: "Sag at the overhanging ends",
    formula: `w a^3 (4S + 3a) / (24 E I) <= ${constants.sagLimitInPerFt.value} in per ft of 2a, where I = b t^3 / 12`,
    assumptions: [
      ...slabAssumptions,
      "Each end is worked out from its own overhang and the span next to it. Load on the other spans and the other overhang can add to or reduce the real sag, and is not counted.",
    ],
  };

  const prepared = prepareSlab(input, "modulusOfElasticityPsi");
  if (!prepared.ok) return cannotVerify(description, prepared.missing, prepared.inputs);
  const { wood, layout, wLbPerIn, inertiaIn4, inputs } = prepared.statics;

  // The worst end is the one that uses most of its own limit, which is not
  // always the longer one. Sag / limit is proportional to a^2 (4S + 3a).
  const severity = ({ lengthIn: a, neighborSpanIn: s }: Overhang) => a ** 2 * (4 * s + 3 * a);
  const [left, right] = layout.overhangs;
  const worst = severity(right) > severity(left) ? right : left;
  const { lengthIn: overhangIn, neighborSpanIn } = worst;

  return compare(description, {
    actual:
      (wLbPerIn * overhangIn ** 3 * (4 * neighborSpanIn + 3 * overhangIn)) /
      (24 * wood.modulusOfElasticityPsi * inertiaIn4),
    limit: sagLimitIn(2 * overhangIn, constants),
    unit: "in",
    inputs: [
      ...inputs,
      { name: "Moment of inertia (I)", value: inertiaIn4, unit: "in^4" },
      { name: `Overhang, ${worst.side} end (a)`, value: overhangIn, unit: "in" },
      { name: "Span next to it (S)", value: neighborSpanIn, unit: "in" },
      { name: "Sag limit", value: constants.sagLimitInPerFt.value, unit: "in per ft" },
    ],
    information: [],
    suggestion: `Shorten the ${inches(overhangIn)} overhang at the ${worst.side} end by placing a rod closer to that end than ${worst.rod.id}, or use a thicker slab or a stiffer wood.`,
  });
}
