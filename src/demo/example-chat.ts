import type { BriefExtraction } from "@/agent/brief-extraction";
import type { DesignProposal } from "@/domain/schema";
import { workedExample } from "./worked-example";

/**
 * The script for the page's demo mode: the worked example in docs/plan.md, told
 * as a chat. Only the model's replies are scripted. Code verifies the quotes,
 * picks the questions and runs the checks, as it would for a real model.
 *
 * The hardware is MADE UP. See worked-example.ts for where its numbers come from.
 */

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

export interface ExampleMessage {
  message: string;
  extraction: BriefExtraction;
}

const studs = "8, 24 and 40 in";
const dontKnow = "I don't know the rated moment or my budget";

export const exampleMessages: readonly ExampleMessage[] = [
  {
    message: "I want a floating shelf for heavy books, 48 in long and 11 1/4 in deep.",
    extraction: {
      ...nothing,
      lengthIn: [{ value: 48, quote: "48 in long" }],
      depthIn: [{ value: 11.25, quote: "11 1/4 in deep" }],
    },
  },
  {
    message: "About 160 lb in total.",
    extraction: { ...nothing, loadLb: [{ value: 160, quote: "160 lb in total" }] },
  },
  {
    message: `The studs are at ${studs}.`,
    extraction: {
      ...nothing,
      studPositionsIn: [8, 24, 40].map((value) => ({ value, quote: studs })),
    },
  },
  {
    message:
      "A made-up 3/4 in rod. Pretend it is rated 100 lb per rod for shelves 12 in deep, with 6 in of each rod inside the shelf.",
    extraction: {
      ...nothing,
      hardwareName: [{ quote: "made-up 3/4 in rod" }],
      rodDiameterIn: [{ value: 0.75, quote: "3/4 in rod" }],
      loadRatingLb: [{ value: 100, quote: "100 lb per rod" }],
      ratingBasis: [{ value: "per_rod", quote: "100 lb per rod" }],
      ratedDepthIn: [{ value: 12, quote: "12 in deep" }],
      rodLengthInsideShelfIn: [{ value: 6, quote: "6 in of each rod inside the shelf" }],
    },
  },
  {
    message: `${dontKnow}. I have a miter saw, a drill, a stud finder and a level.`,
    extraction: {
      ...nothing,
      unknown: [
        { field: "ratedMomentLbIn", quote: dontKnow },
        { field: "budgetUsd", quote: dontKnow },
      ],
      tools: [
        { value: "miter_saw", quote: "a miter saw" },
        { value: "drill", quote: "a drill" },
        { value: "stud_finder", quote: "a stud finder" },
        { value: "level", quote: "a level" },
      ],
    },
  },
];

const { revision: _revision, ...passing } = workedExample(0.75).design;

/** A 2x12, which passes for the example brief. */
const thickBoard: DesignProposal = {
  ...passing,
  assumptions: [],
  rationale:
    "A 2x12 is twice as thick as the first board, so there is more wood around the rods. It is still a single board.",
};

/** A 1x12, which is too thin for a 3/4 in rod. */
const thinBoard: DesignProposal = {
  ...thickBoard,
  slab: { ...passing.slab, thicknessIn: 0.75 },
  parts: passing.parts.map((part) => ({ ...part, stockId: "1x12", thicknessIn: 0.75 })),
  rationale: "A single 1x12 needs no glue-up and looks light, with a rod at every stud.",
};

/** The scripted designs. Editing the brief doesn't change them, only how they do in the checks. */
export function exampleDesign(hardwareId: string, isRevision: boolean): DesignProposal {
  const design = isRevision ? thickBoard : thinBoard;
  return {
    ...design,
    mountingPoints: design.mountingPoints.map((point) => ({ ...point, hardwareId })),
  };
}
