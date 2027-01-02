import { roundLengthIn } from "../length";
import type { CheckResult, Design, ProjectBrief, StructuralConstants } from "../schema";
import { cannotVerify, compare, constantInput, fromBrief, type Description, type NamedNumber } from "./shared";

export interface MatchesRequestInput {
  design: Pick<Design, "slab" | "mountingPoints">;
  brief: Pick<ProjectBrief, "lengthIn" | "depthIn" | "hardwareId">;
  constants: StructuralConstants;
}

/**
 * The other checks only ask whether the design works. This one asks whether it
 * is the shelf the user wanted, since a smaller one is an easy way to pass.
 */
export function checkMatchesRequest({ design, brief, constants }: MatchesRequestInput): CheckResult {
  const { slab, mountingPoints } = design;
  const { hardwareId } = brief;
  const toleranceIn = constants.slabAssemblyToleranceIn.value;
  const description: Description = {
    id: "matches_request",
    label: "Design matches your request",
    formula: `number of differences from the request <= 0. Slab length and depth must each be within ${toleranceIn} in, and every rod must use the requested hardware`,
    assumptions: [
      "Each rod with other hardware counts as one difference.",
      "The load, studs, tools and budget you gave are used directly by the other checks. A request has no thickness or wood in it, so those aren't compared.",
      constants.slabAssemblyToleranceIn.note,
    ],
  };

  const inputs: NamedNumber[] = [
    { name: "Requested length", value: brief.lengthIn, unit: "in", source: fromBrief },
    { name: "Slab length (L)", value: slab.lengthIn, unit: "in" },
    { name: "Requested depth", value: brief.depthIn, unit: "in", source: fromBrief },
    { name: "Slab depth (b)", value: slab.depthIn, unit: "in" },
    { name: "Number of rods", value: mountingPoints.length, unit: "" },
    constantInput("Largest size difference allowed", constants.slabAssemblyToleranceIn, "in"),
  ];

  const differs = (a: number, b: number) => roundLengthIn(Math.abs(a - b)) > toleranceIn;
  const differences: string[] = [];
  if (differs(slab.lengthIn, brief.lengthIn)) {
    differences.push(`the slab is ${slab.lengthIn} in long, not ${brief.lengthIn} in`);
  }
  if (differs(slab.depthIn, brief.depthIn)) {
    differences.push(`the slab is ${slab.depthIn} in deep, not ${brief.depthIn} in`);
  }
  if (hardwareId !== null) {
    const others = mountingPoints.filter((rod) => rod.hardwareId !== hardwareId);
    differences.push(
      ...others.map((rod) => `${rod.id} uses '${rod.hardwareId}', not '${hardwareId}'`),
    );
    inputs.push({
      name: `Rods using the requested hardware, '${hardwareId}'`,
      value: mountingPoints.length - others.length,
      unit: "",
    });
  }

  // A size that is already wrong is a fail, whatever the hardware turns out to be.
  const hardwareMissing = "the hardware you want to use";
  if (hardwareId === null && differences.length === 0) {
    return cannotVerify(description, [hardwareMissing], inputs);
  }
  const alsoNeeded = hardwareId === null ? ` Also needed: ${hardwareMissing}.` : "";
  return compare(description, {
    actual: differences.length,
    limit: 0,
    unit: "differences",
    inputs,
    information: [],
    suggestion: `Change the design to match the request: ${differences.join("; ")}.${alsoNeeded}`,
  });
}
