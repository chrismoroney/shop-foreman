import { z } from "zod";
import { DraftField } from "@/domain/intake";
import { RatingBasis, Tool } from "@/domain/schema";

/** The user's exact words, copied from the message. */
const Quote = z.string().min(1);

/** In the field's unit: inches, pounds, lb-in, dollars or a count. */
const NumberClaim = z.strictObject({ value: z.number(), quote: Quote });
const BasisClaim = z.strictObject({ value: RatingBasis, quote: Quote });

/**
 * What the model returns for one chat message. Every list is empty if the
 * message doesn't mention the field. Two different values for one field are
 * both listed, so that code can see the contradiction. Nothing here is used
 * until verifyExtraction has compared it with the message.
 */
export const BriefExtraction = z.strictObject({
  lengthIn: z.array(NumberClaim),
  depthIn: z.array(NumberClaim),
  loadLb: z.array(NumberClaim),
  /** One claim for each stud. */
  studPositionsIn: z.array(NumberClaim),
  studSpacingIn: z.array(NumberClaim),
  firstStudIn: z.array(NumberClaim),
  /** The quote itself is the name. */
  hardwareName: z.array(z.strictObject({ quote: Quote })),
  loadRatingLb: z.array(NumberClaim),
  ratingBasis: z.array(BasisClaim),
  rodsPerBracket: z.array(NumberClaim),
  ratedDepthIn: z.array(NumberClaim),
  ratedMomentLbIn: z.array(NumberClaim),
  ratedMomentBasis: z.array(BasisClaim),
  rodDiameterIn: z.array(NumberClaim),
  rodLengthInsideShelfIn: z.array(NumberClaim),
  tools: z.array(z.strictObject({ value: Tool, quote: Quote })),
  /** The words saying that the user has no tools at all. */
  noTools: z.array(z.strictObject({ quote: Quote })),
  budgetUsd: z.array(NumberClaim),
  /** Fields the user said they don't know. */
  unknown: z.array(z.strictObject({ field: DraftField, quote: Quote })),
});
export type BriefExtraction = z.infer<typeof BriefExtraction>;
