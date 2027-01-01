import { checkData } from "@/data";
import type { ReviewInput } from "@/domain/run-checks";
import { sampleBrief, sampleDesign } from "@/domain/sample";
import { Design, Hardware, type ProjectBrief } from "@/domain/schema";

/** The two rod diameters in the plan's worked example. */
export const madeUpRodDiametersIn = [0.5, 0.75] as const;

/**
 * MADE-UP hardware, for the demo only. It is not a real product, and it is kept
 * out of src/data so that the app can never offer it. The plan gives the two
 * diameters and the 6 in length inside the shelf. The rating and its depth are invented here.
 */
function madeUpHardware(rodDiameterIn: number): Hardware {
  const madeUp = (value: number) => ({
    value,
    source: { kind: "user", note: "MADE UP for the demo, not a real specification" },
  });
  return Hardware.parse({
    id: "made-up-rod",
    name: `Made-up ${rodDiameterIn} in rod`,
    manufacturer: null,
    loadRatingLb: madeUp(100),
    ratingBasis: "per_rod",
    rodsPerBracket: null,
    ratedDepthIn: madeUp(12),
    ratedMomentLbIn: null,
    ratedMomentBasis: null,
    rodDiameterIn: madeUp(rodDiameterIn),
    rodLengthInsideShelfIn: madeUp(6),
  });
}

/** The worked example in docs/plan.md: the sample shelf in yellow-poplar, with 160 lb on it. */
export function workedExample(rodDiameterIn: number): ReviewInput {
  const hardware = madeUpHardware(rodDiameterIn);
  const brief: ProjectBrief = { ...sampleBrief, hardwareId: hardware.id };
  return {
    ...checkData,
    design: Design.parse({
      ...sampleDesign,
      parts: sampleDesign.parts.map((part) => ({ ...part, materialId: "yellow-poplar" })),
      mountingPoints: sampleDesign.mountingPoints.map((point) => ({
        ...point,
        hardwareId: hardware.id,
      })),
    }),
    brief,
    hardware: [hardware],
  };
}
