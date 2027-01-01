import type { BriefExtraction } from "@/agent/brief-extraction";

const nothing: BriefExtraction = {
  lengthIn: [],
  depthIn: [],
  loadLb: [],
  studPositionsIn: [],
  studSpacingIn: [],
  firstStudIn: [],
  hardwareName: [],
  loadRatingLb: [],
  ratingBasis: [],
  rodsPerBracket: [],
  ratedDepthIn: [],
  ratedMomentLbIn: [],
  ratedMomentBasis: [],
  rodDiameterIn: [],
  rodLengthInsideShelfIn: [],
  tools: [],
  noTools: [],
  budgetUsd: [],
  unknown: [],
};

/** What a model would return if it found only these claims. */
export const extraction = (claims: Partial<BriefExtraction> = {}): BriefExtraction => ({
  ...nothing,
  ...claims,
});
