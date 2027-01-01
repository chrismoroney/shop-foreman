import { z } from "zod";
import { Id, SourcedNumber } from "./common";

/**
 * A hidden-rod shelf bracket. Every physical value is either sourced or null.
 * Null makes the checks that need it return cannot_verify, never pass.
 */
export const Hardware = z.strictObject({
  id: Id,
  name: z.string().min(1),
  manufacturer: z.string().min(1).nullable(),
  loadRatingLb: SourcedNumber.nullable(),
  /** What the load rating applies to. Null when the spec does not say. */
  ratingBasis: z.enum(["per_rod", "per_bracket", "per_pair"]).nullable(),
  rodsPerBracket: z.number().int().positive().nullable(),
  /** Shelf depth the load rating was stated for. Ratings are never extrapolated past it. */
  ratedDepthIn: SourcedNumber.nullable(),
  ratedMomentLbIn: SourcedNumber.nullable(),
  rodDiameterIn: SourcedNumber.nullable(),
  rodLengthIn: SourcedNumber.nullable(),
});
export type Hardware = z.infer<typeof Hardware>;
