import { z } from "zod";
import { Id, SourcedNumber } from "./common";

/** What a rating applies to. Code converts it to one rod before using it. */
export const RatingBasis = z.enum(["per_rod", "per_bracket", "per_pair"]);
export type RatingBasis = z.infer<typeof RatingBasis>;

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
  ratingBasis: RatingBasis.nullable(),
  rodsPerBracket: z.number().int().positive().nullable(),
  /** Shelf depth the load rating was stated for. Ratings are never extrapolated past it. */
  ratedDepthIn: SourcedNumber.nullable(),
  ratedMomentLbIn: SourcedNumber.nullable(),
  /** What the rated moment applies to. Null when the spec does not say. */
  ratedMomentBasis: RatingBasis.nullable(),
  rodDiameterIn: SourcedNumber.nullable(),
  /**
   * The length inside the shelf, measured from the shelf's back edge. Anything
   * inside the wall isn't counted, so this is often less than the rod's full length.
   */
  rodLengthInsideShelfIn: SourcedNumber.nullable(),
});
export type Hardware = z.infer<typeof Hardware>;
