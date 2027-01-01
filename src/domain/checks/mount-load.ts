import type { CheckResult } from "../schema";
import {
  prepareRods,
  ratingAssumptions,
  readRating,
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
    assumptions: ratingAssumptions,
  };

  const prepared = prepareRods(input, "specificGravity", (hardware) =>
    readRating(hardware, input.design.slab.depthIn),
  );
  if (!prepared.ok) return cannotVerify(description, prepared.missing, prepared.inputs);
  const { statics, hardware: rating } = prepared.values;
  const { worst, loads, inputs } = worstRod(statics);

  return compare(description, {
    actual: worst.loadLb,
    limit: rating.perRodLb,
    unit: "lb",
    inputs: [...prepared.inputs, ...inputs],
    information: loads
      .filter(({ reactionLb }) => reactionLb < 0)
      .map(({ rod, reactionLb }) => ({
        name: `Upward push on ${rod.id}, which a load rating may not cover`,
        value: -reactionLb,
        unit: "lb",
      })),
    suggestion: `Take load off ${worst.rod.id} by adding a rod near it or spacing the rods more evenly, or use hardware with a higher rating.`,
  });
}
