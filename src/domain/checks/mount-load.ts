import type { CheckResult } from "../schema";
import {
  findUplift,
  prepareRods,
  ratingAssumptions,
  readRating,
  upliftAssumption,
  worstRod,
  type RodCheckInput,
} from "./hardware";
import { cannotVerify, compare, type Description } from "./shared";

export function checkMountLoad(input: RodCheckInput): CheckResult {
  const description: Description = {
    id: "mount_load",
    label: "Load on one rod",
    formula:
      "R <= rating per rod, where R is the larger of the continuous-beam reaction and the tributary share, for the worst rod",
    assumptions: [...ratingAssumptions, upliftAssumption],
  };
  const uplift = findUplift(input);

  const prepared = prepareRods(input, "specificGravity", (hardware) =>
    readRating(hardware, input.design.slab.depthIn),
  );
  if (!prepared.ok) {
    return cannotVerify(description, [...prepared.missing, ...uplift.missing], prepared.inputs);
  }
  const { statics, hardware: rating } = prepared.values;
  const { worst, inputs } = worstRod(statics);

  const inputsUsed = [...prepared.inputs, ...inputs];
  const result = compare(description, {
    actual: worst.loadLb,
    limit: rating.perRodLb,
    unit: "lb",
    inputs: inputsUsed,
    information: uplift.information,
    suggestion: `Take load off ${worst.rod.id} by adding a rod near it or spacing the rods more evenly, or use hardware with a higher rating.`,
  });
  return result.status === "pass" && uplift.missing.length > 0
    ? cannotVerify(description, uplift.missing, inputsUsed)
    : result;
}
