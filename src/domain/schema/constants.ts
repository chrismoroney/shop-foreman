import { z } from "zod";
import { PublishedSource } from "./common";

/**
 * A factor taken from a formula in the approved plan, which cites no outside
 * publication for it. Kept out of `Source` so a hardware rating can't use it.
 */
export const PlanSource = z.strictObject({
  kind: z.literal("plan"),
  document: z.literal("docs/plan.md"),
  locator: z.string().min(1),
});

const SourcedConstant = z.strictObject({
  basis: z.literal("sourced"),
  value: z.number().positive(),
  source: z.discriminatedUnion("kind", [PublishedSource, PlanSource]),
});

/** A limit this project chose. It is not a published one, and the UI must say so. */
const JudgmentConstant = z.strictObject({
  basis: z.literal("project_judgment"),
  value: z.number().positive(),
  note: z.string().min(1),
});

/** Each key fixes its own basis, so a judgment call can't be relabeled as sourced. */
export const StructuralConstants = z.strictObject({
  steelModulusOfElasticityPsi: SourcedConstant,
  waterDensityLbPerFt3: SourcedConstant,
  /** Scales oven-dry weight up to weight at 12% moisture. */
  moistureWeightFactor: SourcedConstant,
  sagLimitInPerFt: SourcedConstant,
  /** Long-term sag over initial sag. Informational, not a check. */
  longTermSagFactor: SourcedConstant,
  woodBendingSafetyFactor: JudgmentConstant,
  rodTipSafetyFactor: JudgmentConstant,
  /** The front edge may droop by the shelf depth divided by this. */
  frontDroopDepthDivisor: JudgmentConstant,
  /** A rod may be as thick as the slab thickness times this. */
  rodFitThicknessFraction: JudgmentConstant,
  studAlignmentLimitIn: JudgmentConstant,
  slabAssemblyToleranceIn: JudgmentConstant,
});
export type StructuralConstants = z.infer<typeof StructuralConstants>;
