import { roundLengthIn } from "../length";
import type { CheckResult, Design, ProjectBrief, StructuralConstants } from "../schema";
import { cannotVerify, compare, constantInput, fromBrief, type Description, type NamedNumber } from "./shared";

export interface StudAlignmentInput {
  design: Pick<Design, "mountingPoints">;
  /** Stud centers from the shelf's left end. Null means the user doesn't know them. */
  studPositionsIn: ProjectBrief["studPositionsIn"];
  constants: StructuralConstants;
}

export function checkStudAlignment({
  design,
  studPositionsIn,
  constants,
}: StudAlignmentInput): CheckResult {
  const limitIn = constants.studAlignmentLimitIn.value;
  const description: Description = {
    id: "stud_alignment",
    label: "Rods line up with studs",
    formula: `distance from a rod to the nearest stud center <= ${limitIn} in, for the worst rod`,
    assumptions: [
      "Stud positions are the centers you gave, measured from the shelf's left end. Confirm them before you drill.",
      constants.studAlignmentLimitIn.note,
    ],
  };

  const studs = studPositionsIn ?? [];
  const inputs: NamedNumber[] = [
    ...design.mountingPoints.map(({ id, xIn }) => ({
      name: `Position of ${id}`,
      value: xIn,
      unit: "in",
    })),
    ...studs.map((value, i) => ({ name: `Stud ${i + 1} center`, value, unit: "in", source: fromBrief })),
    constantInput("Largest distance allowed", constants.studAlignmentLimitIn, "in"),
  ];
  const rods = design.mountingPoints.map(({ id, xIn }) => {
    const distancesIn = studs.map((studIn) => roundLengthIn(Math.abs(xIn - studIn)));
    const distanceIn = Math.min(...distancesIn);
    return { id, distanceIn, nearestStudIn: studs[distancesIn.indexOf(distanceIn)] };
  });

  const missing: string[] = [];
  if (studs.length === 0) missing.push("stud positions, measured from the shelf's left end");
  if (rods.length === 0) missing.push("at least 1 rod");
  if (missing.length > 0) return cannotVerify(description, missing, inputs);

  const worst = rods.reduce((a, b) => (b.distanceIn > a.distanceIn ? b : a));
  return compare(description, {
    actual: worst.distanceIn,
    limit: limitIn,
    unit: "in",
    inputs,
    information: rods.map(({ id, distanceIn }) => ({
      name: `Distance from ${id} to the nearest stud center`,
      value: distanceIn,
      unit: "in",
    })),
    suggestion: `Move ${worst.id} onto a stud center. The nearest is at ${worst.nearestStudIn} in.`,
  });
}
