import type { CheckResult } from "../schema";
import {
  prepareRods,
  readRodDiameter,
  rodAssumptions,
  worstRod,
  type RodCheckInput,
} from "./hardware";
import { cannotVerify, compare, constantInput, type Description } from "./shared";

export function checkFrontDroop(input: RodCheckInput): CheckResult {
  const { constants, design } = input;
  const divisor = constants.frontDroopDepthDivisor.value;
  const description: Description = {
    id: "front_droop",
    label: "Droop at the front edge",
    formula: `R b^3 / (8 Es Is) <= b / ${divisor}, where Is = pi D^4 / 64`,
    assumptions: [
      ...rodAssumptions,
      "Rods are solid round steel.",
      "One rod carries the worst load alone, spread over the full shelf depth, as if it reached the front edge. Any help from the wood is ignored.",
      constants.frontDroopDepthDivisor.note,
    ],
  };

  const limitInput = constantInput("Droop limit divisor", constants.frontDroopDepthDivisor, "");
  const prepared = prepareRods(input, "specificGravity", readRodDiameter);
  if (!prepared.ok) return cannotVerify(description, prepared.missing, [...prepared.inputs, limitInput]);
  const { statics, hardware: diameterIn } = prepared.values;
  const { worst, inputs } = worstRod(statics);
  const { depthIn } = design.slab;
  const steelPsi = constants.steelModulusOfElasticityPsi.value;
  const rodInertiaIn4 = (Math.PI * diameterIn ** 4) / 64;

  return compare(description, {
    actual: (worst.loadLb * depthIn ** 3) / (8 * steelPsi * rodInertiaIn4),
    limit: depthIn / divisor,
    unit: "in",
    inputs: [
      ...prepared.inputs,
      ...inputs,
      constantInput("Modulus of elasticity of steel (Es)", constants.steelModulusOfElasticityPsi, "psi"),
      { name: "Moment of inertia of one rod (Is)", value: rodInertiaIn4, unit: "in^4" },
      limitInput,
    ],
    information: [],
    suggestion: `Use thicker rods or a shallower shelf, or take load off ${worst.rod.id} by adding a rod near it.`,
  });
}
