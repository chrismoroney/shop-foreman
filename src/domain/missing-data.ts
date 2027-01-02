import { runChecks, type ReviewInput } from "./run-checks";
import type { CheckId, CheckResult, Design, WoodMaterial } from "./schema";

const isComplete = (wood: WoodMaterial): boolean =>
  wood.specificGravity !== null &&
  wood.modulusOfElasticityPsi !== null &&
  wood.modulusOfRupturePsi !== null &&
  wood.tensionPerpendicularPsi !== null;

/**
 * A design with nothing in it that could stop a check from being calculated: one
 * board of a fully documented wood, and two evenly placed rods. It may well fail.
 */
function plainDesign({ design, brief, hardware, materials, stock }: ReviewInput): Design {
  const { lengthIn } = brief;
  const part = design.parts[0]!;
  const hardwareId = brief.hardwareId ?? design.mountingPoints[0]!.hardwareId;
  const ratedDepthIn = hardware.find(({ id }) => id === hardwareId)?.ratedDepthIn?.value;
  // A shelf deeper than its rating covers is the design's problem, not missing data.
  const depthIn = Math.min(brief.depthIn, ratedDepthIn ?? Infinity);
  const thicknessIn = stock[0]?.actualThicknessIn.value ?? design.slab.thicknessIn;
  return {
    revision: design.revision,
    slab: { lengthIn, depthIn, thicknessIn },
    parts: [
      {
        id: "slab",
        role: "slab",
        materialId: (materials.find(isComplete) ?? materials[0])?.id ?? part.materialId,
        stockId: stock[0]?.id ?? part.stockId,
        lengthIn,
        widthIn: depthIn,
        thicknessIn,
        grain: "along_length",
        quantity: 1,
      },
    ],
    joints: [],
    mountingPoints: [
      { id: "rod-1", xIn: lengthIn / 4, hardwareId },
      { id: "rod-2", xIn: (3 * lengthIn) / 4, hardwareId },
    ],
    assumptions: [],
    rationale: "Used only to find out which data is missing.",
  };
}

/**
 * Sorts what a check couldn't verify into what a different design would fix, and
 * what only more data can. It runs the real checks on a plain design: whatever
 * is still missing there is not the design's fault. So the rules about missing
 * values stay in the checks, and a new check is covered without a change here.
 */
export function missingFromDesign(
  review: ReviewInput,
  results: readonly CheckResult[],
): Map<CheckId, string[]> {
  const unavoidable = new Map(
    runChecks({ ...review, design: plainDesign(review) }).results.map((result) => [
      result.id,
      result.status === "cannot_verify" ? result.missing : [],
    ]),
  );
  return new Map(
    results.flatMap((result) => {
      if (result.status !== "cannot_verify") return [];
      const fixable = result.missing.filter((item) => !unavoidable.get(result.id)?.includes(item));
      return fixable.length > 0 ? [[result.id, fixable] as const] : [];
    }),
  );
}
