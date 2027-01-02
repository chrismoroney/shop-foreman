import type { CheckResult } from "../schema";
import {
  cannotVerify,
  compare,
  constantInput,
  inches,
  prepareSlab,
  sagLimitIn,
  slabAssumptions,
  type Description,
  type SlabCheckInput,
} from "./shared";
import { endMovements, type EndMovement } from "./statics";

export function checkOverhangSag(input: SlabCheckInput): CheckResult {
  const { constants } = input;
  const description: Description = {
    id: "overhang_sag",
    label: "Sag at the overhanging ends",
    formula: `the larger of |w a^4 / (8 E I) + a (-M0 S / 3 - M1 S / 6 - w S^3 / 24) / (E I)| and w a^3 (4S + 3a) / (24 E I) <= ${constants.sagLimitInPerFt.value} in per ft of 2a, where I = b t^3 / 12`,
    assumptions: [
      ...slabAssumptions,
      "The first formula is the real movement of the end with the load over the whole shelf. M0 and M1 are the moments at the end rod and the next one. An end that rises counts the same as one that drops.",
      "The second formula counts only the load on the overhang. It is kept as a minimum, because a shelf loaded mostly at an end doesn't get the help of weight between the rods.",
    ],
  };

  const prepared = prepareSlab(input, "modulusOfElasticityPsi");
  if (!prepared.ok) return cannotVerify(description, prepared.missing, prepared.inputs);
  const { wood, layout, wLbPerIn, inertiaIn4, inputs } = prepared.statics;

  // The worst end is the one that uses most of its own limit, which is not
  // always the longer one.
  const measure = (end: EndMovement) => {
    const actual = Math.max(Math.abs(end.fullBeamIn), end.overhangOnlyIn);
    const limit = sagLimitIn(2 * end.overhang.lengthIn, constants);
    // With no overhang both are 0. An overflow comes first, so it reaches the result.
    const used = Number.isFinite(actual) ? (actual === 0 ? 0 : actual / limit) : Infinity;
    return { ...end, actual, limit, used };
  };
  const stiffness = wood.modulusOfElasticityPsi * inertiaIn4;
  const [left, right] = endMovements(layout, wLbPerIn, stiffness);
  const [leftEnd, rightEnd] = [measure(left), measure(right)];
  const worst = rightEnd.used > leftEnd.used ? rightEnd : leftEnd;
  const { side, rod, lengthIn: overhangIn, neighborSpanIn } = worst.overhang;

  // A rising end is caused by the span, so a shorter overhang wouldn't fix it.
  const rises = -worst.fullBeamIn > worst.overhangOnlyIn;
  const change = rises
    ? `The ${side} end is levered up by the sag of the ${inches(neighborSpanIn)} span next to it. Shorten that span by adding a rod or moving ${rod.id} inward`
    : `Shorten the ${inches(overhangIn)} overhang at the ${side} end by placing a rod closer to that end than ${rod.id}`;

  return compare(description, {
    actual: worst.actual,
    limit: worst.limit,
    unit: "in",
    inputs: [
      ...inputs,
      { name: "Moment of inertia (I)", value: inertiaIn4, unit: "in^4" },
      { name: `Overhang, ${side} end (a)`, value: overhangIn, unit: "in" },
      { name: "Span next to it (S)", value: neighborSpanIn, unit: "in" },
      { name: `Moment at the end rod, ${rod.id} (M0)`, value: worst.endMomentLbIn, unit: "lb-in" },
      { name: "Moment at the next rod (M1)", value: worst.nextMomentLbIn, unit: "lb-in" },
      { name: "End movement from the whole beam, downward positive", value: worst.fullBeamIn, unit: "in" },
      { name: "End sag from the overhang's load alone", value: worst.overhangOnlyIn, unit: "in" },
      constantInput("Sag limit", constants.sagLimitInPerFt, "in per ft"),
    ],
    information: [],
    suggestion: `${change}, or use a thicker slab or a stiffer wood.`,
  });
}
