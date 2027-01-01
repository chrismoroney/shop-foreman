import { z } from "zod";
import { Id, PublishedNumber } from "./common";

/**
 * Clear, straight-grained wood at 12% moisture. Null means the source gives no
 * value, so the checks that need it return cannot_verify.
 */
export const WoodMaterial = z.strictObject({
  id: Id,
  name: z.string().min(1),
  /** Oven-dry weight over volume at 12% moisture, relative to water. */
  specificGravity: PublishedNumber.nullable(),
  modulusOfRupturePsi: PublishedNumber.nullable(),
  modulusOfElasticityPsi: PublishedNumber.nullable(),
  tensionPerpendicularPsi: PublishedNumber.nullable(),
});
export type WoodMaterial = z.infer<typeof WoodMaterial>;
