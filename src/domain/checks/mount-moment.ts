import type { CheckResult, Hardware } from "../schema";
import {
  findUplift,
  prepareRods,
  ratingAssumptions,
  readRating,
  readSharing,
  upliftAssumption,
  worstRod,
  type Reading,
  type RodCheckInput,
} from "./hardware";
import { cannotVerify, compare, type Description } from "./shared";

/**
 * A rated moment is used at any depth, since the moment already accounts for the
 * depth. One that can't be converted to one rod is an unknown, not a reason to
 * use the load rating instead. Without any rated moment, the limit comes from
 * the load rating and the depth it was stated for, so that rating's rules apply.
 */
function readMomentLimit(hardware: Hardware, shelfDepthIn: number): Reading<number> {
  if (hardware.ratedMomentLbIn) {
    const { value: stated, source } = hardware.ratedMomentLbIn;
    const statedInput = { name: "Rated moment as stated", value: stated, unit: "lb-in", source };
    const sharing = readSharing(hardware, hardware.ratedMomentBasis, "rated moment");
    const inputs = [statedInput, ...sharing.inputs];
    if (!sharing.ok) return { ...sharing, inputs };
    const value = stated / sharing.values;
    inputs.push({ name: "Rated moment per rod", value, unit: "lb-in" });
    return { ok: true, values: value, inputs };
  }

  const rating = readRating(hardware, shelfDepthIn);
  if (!rating.ok) {
    const missing = rating.missing.map((item) => `${item}, or a rated moment instead`);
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
      "A rated moment replaces the one worked out from the load rating, and is used at any shelf depth.",
      upliftAssumption,
    ],
  };
  const uplift = findUplift(input);

  const prepared = prepareRods(input, "specificGravity", (hardware) =>
    readMomentLimit(hardware, depthIn),
  );
  if (!prepared.ok) {
    return cannotVerify(description, [...prepared.missing, ...uplift.missing], prepared.inputs);
  }
  const { statics, hardware: limitLbIn } = prepared.values;
  const { worst, inputs } = worstRod(statics);

  const inputsUsed = [...prepared.inputs, ...inputs];
  const result = compare(description, {
    actual: (worst.loadLb * depthIn) / 2,
    limit: limitLbIn,
    unit: "lb-in",
    inputs: inputsUsed,
    information: uplift.information,
    suggestion: `Use a shallower shelf, take load off ${worst.rod.id} by adding a rod near it, or use hardware with a higher rating.`,
  });
  return result.status === "pass" && uplift.missing.length > 0
    ? cannotVerify(description, uplift.missing, inputsUsed)
    : result;
}
