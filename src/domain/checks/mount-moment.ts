import type { CheckResult, Hardware } from "../schema";
import {
  prepareRods,
  ratingAssumptions,
  readRating,
  worstRod,
  type Reading,
  type RodCheckInput,
} from "./hardware";
import { cannotVerify, compare, type Description } from "./shared";

/**
 * A rated moment is used as stated, at any depth, since the moment already
 * accounts for the depth. Without one, the limit comes from the load rating and
 * the depth it was stated for, so the load rating's own rules apply.
 */
function readMomentLimit(hardware: Hardware, shelfDepthIn: number): Reading<number> {
  if (hardware.ratedMomentLbIn) {
    const { value } = hardware.ratedMomentLbIn;
    const inputs = [{ name: "Rated moment per rod", value, unit: "lb-in" }];
    return { ok: true, values: value, inputs };
  }

  const rating = readRating(hardware, shelfDepthIn);
  if (!rating.ok) {
    const missing = rating.missing.map((item) => `${item}, or a rated moment per rod instead`);
    return { ...rating, missing };
  }
  const { perRodLb, ratedDepthIn } = rating.values;
  const value = (perRodLb * ratedDepthIn) / 2;
  const derived = { name: "Moment per rod, from the load rating", value, unit: "lb-in" };
  return { ok: true, values: value, inputs: [...rating.inputs, derived] };
}

export function checkMountMoment(input: RodCheckInput): CheckResult {
  const { depthIn } = input.design.slab;
  const description: Description = {
    id: "mount_moment",
    label: "Moment on one rod at the wall",
    formula:
      "R b / 2 <= rated moment per rod or, if none is stated, rating per rod x rated depth / 2, for the worst rod",
    assumptions: [
      ...ratingAssumptions,
      "A rated moment is for one rod. It replaces the one worked out from the load rating.",
    ],
  };

  const prepared = prepareRods(input, "specificGravity", (hardware) =>
    readMomentLimit(hardware, depthIn),
  );
  if (!prepared.ok) return cannotVerify(description, prepared.missing, prepared.inputs);
  const { statics, hardware: limitLbIn } = prepared.values;
  const { worst, inputs } = worstRod(statics);

  return compare(description, {
    actual: (worst.loadLb * depthIn) / 2,
    limit: limitLbIn,
    unit: "lb-in",
    inputs: [...prepared.inputs, ...inputs],
    information: [],
    suggestion: `Use a shallower shelf, take load off ${worst.rod.id} by adding a rod near it, or use hardware with a higher rating.`,
  });
}
