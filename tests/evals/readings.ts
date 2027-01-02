import type { BriefExtraction } from "@/agent/brief-extraction";
import type { DraftField } from "@/domain/intake";
import type { Tool } from "@/domain/schema";
import { extraction } from "../support/extraction";

/**
 * What a model that reads perfectly would return for each message a case sends,
 * in order. Written by hand. The real code then verifies every quote, so a case
 * whose wording the app can't accept fails here and not in a paid run.
 */

const n = (value: number, quote: string) => [{ value, quote }];
const all = (values: number[], quote: string) => values.map((value) => ({ value, quote }));
const dontKnow = (quote: string, ...fields: DraftField[]) =>
  fields.map((field) => ({ field, quote }));
const tools = (words: Partial<Record<Tool, string>>) =>
  (Object.entries(words) as [Tool, string][]).map(([value, quote]) => ({ value, quote }));
const perRod = [{ value: "per_rod" as const, quote: "per rod" }];
const unsure = (field: DraftField, quote = "I don't know") =>
  extraction({ unknown: dontKnow(quote, field) });

/** The same hardware sentence is used by several cases. */
const fiveEighthsRods = (ratingLb: number): Partial<BriefExtraction> => ({
  hardwareName: [{ quote: "5/8 in steel rods" }],
  rodDiameterIn: n(0.625, "5/8 in steel rods"),
  loadRatingLb: n(ratingLb, `${ratingLb} lb per rod`),
  ratingBasis: perRod,
  ratedDepthIn: n(10, "for 10 in deep"),
  rodLengthInsideShelfIn: n(6, "6 in inside the shelf"),
});
const noMomentOrBudget = dontKnow(
  "I don't know the rated moment or the budget",
  "ratedMomentLbIn",
  "budgetUsd",
);
const sawAndDrill = tools({ miter_saw: "miter saw", drill: "drill" });
/** The same, where the saw starts a sentence. */
const sawAndDrillCapital = tools({ miter_saw: "Miter saw", drill: "drill" });

export const readings: Record<string, BriefExtraction[]> = {
  "books-48": [
    extraction({
      lengthIn: n(48, "48 in long"),
      depthIn: n(11.25, "11 1/4 in deep"),
      loadLb: n(160, "160 lb in total"),
      studPositionsIn: all([8, 24, 40], "8, 24 and 40 in"),
      hardwareName: [{ quote: "3/4 inch steel rods" }],
      rodDiameterIn: n(0.75, "3/4 inch steel rods"),
      loadRatingLb: n(100, "100 lb per rod"),
      ratingBasis: perRod,
      ratedDepthIn: n(12, "12 in deep"),
      rodLengthInsideShelfIn: n(6, "6 in of each rod"),
      unknown: dontKnow("I don't know the rated moment or my budget", "ratedMomentLbIn", "budgetUsd"),
      tools: tools({
        miter_saw: "miter saw",
        drill: "drill",
        stud_finder: "stud finder",
        level: "level",
      }),
    }),
  ],
  "mugs-36": [
    extraction({
      lengthIn: n(36, "3 ft long"),
      depthIn: n(8, "8 inches deep"),
      loadLb: n(40, "40 pounds total"),
      studSpacingIn: n(16, "16 inches apart"),
      firstStudIn: n(10, "10 inches from the left end"),
      hardwareName: [{ quote: "1/2\" steel rods" }],
      rodDiameterIn: n(0.5, "1/2\" steel rods"),
      loadRatingLb: n(50, "50 lb per rod"),
      ratingBasis: perRod,
      ratedDepthIn: n(8, "8\" deep shelf"),
      rodLengthInsideShelfIn: n(5, "5\" into the shelf"),
      tools: tools({ circular_saw: "circular saw", drill: "drill", level: "level" }),
    }),
    unsure("ratedMomentLbIn"),
    unsure("budgetUsd", "not sure"),
  ],
  "photo-ledge-24": [
    extraction({
      lengthIn: n(24, "24\""),
      depthIn: n(3.5, "3 1/2\""),
      loadLb: n(10, "10 lbs of frames all together"),
    }),
    extraction({ studPositionsIn: all([4, 20], "4 and 20 inches") }),
    extraction({
      hardwareName: [{ quote: "3/8 in rods" }],
      rodDiameterIn: n(0.375, "3/8 in rods"),
      loadRatingLb: n(40, "40 lb per pair"),
      ratingBasis: [{ value: "per_pair", quote: "per pair" }],
      rodsPerBracket: n(1, "one rod per bracket"),
      ratedDepthIn: n(4, "4 in deep"),
      rodLengthInsideShelfIn: n(3, "3 in of the rod"),
      unknown: dontKnow("I don't know the rated moment", "ratedMomentLbIn"),
    }),
    extraction({ tools: tools({ hand_saw: "hand saw", drill: "drill" }) }),
    extraction({ budgetUsd: n(40, "$40") }),
  ],
  "stand-mixer-30": [
    extraction({
      lengthIn: n(30, "30 inches long"),
      depthIn: n(14, "14 inches deep"),
      loadLb: n(60, "60 lb"),
      tools: tools({
        clamps: "Clamps",
        table_saw: "table saw",
        drill_press: "drill press",
        sander: "sander",
      }),
      studPositionsIn: [...n(7, "7 in"), ...n(23, "23 in")],
    }),
    extraction({
      hardwareName: [{ quote: "3/4\" rod bracket" }],
      rodDiameterIn: n(0.75, "3/4\" rod"),
      loadRatingLb: n(200, "200 lb per bracket"),
      ratingBasis: [{ value: "per_bracket", quote: "per bracket" }],
      rodsPerBracket: n(2, "2 rods on each bracket"),
      ratedDepthIn: n(16, "16 in deep"),
      rodLengthInsideShelfIn: n(10, "10 in of each rod"),
    }),
    unsure("ratedMomentLbIn", "No clue"),
    extraction({ budgetUsd: n(150, "$150") }),
  ],
  "garage-96": [
    extraction({
      lengthIn: n(96, "8' garage shelf"),
      depthIn: n(9.25, "9 1/4\" deep"),
      loadLb: n(200, "200 lbs of paint cans"),
      studSpacingIn: n(16, "every 16\""),
      firstStudIn: n(8, "8\" from the left end"),
    }),
    extraction({
      hardwareName: [{ quote: "5/8\" rods" }],
      rodDiameterIn: n(0.625, "5/8\" rods"),
      loadRatingLb: n(75, "75 lb per rod"),
      ratingBasis: perRod,
      ratedDepthIn: n(10, "10\" deep shelf"),
      rodLengthInsideShelfIn: n(7, "7\" of rod"),
    }),
    unsure("ratedMomentLbIn", "dunno"),
    extraction({
      tools: tools({
        miter_saw: "miter saw",
        drill: "drill",
        level: "level",
        stud_finder: "stud finder",
      }),
    }),
    unsure("budgetUsd"),
  ],
  "records-66": [
    extraction({
      lengthIn: n(66, "5 ft 6 in long"),
      depthIn: n(12, "12 in deep"),
      loadLb: n(250, "250 lb in total"),
    }),
    extraction({
      studSpacingIn: n(24, "24 in apart"),
      firstStudIn: n(9, "9 in from the left"),
    }),
    extraction({
      hardwareName: [{ quote: "3/4 in rods" }],
      rodDiameterIn: n(0.75, "3/4 in rods"),
      loadRatingLb: n(150, "150 lb per rod"),
      ratingBasis: perRod,
      ratedDepthIn: n(12, "12 in deep shelves"),
      rodLengthInsideShelfIn: n(8, "8 in goes inside the shelf"),
      unknown: dontKnow("Don't know the moment rating", "ratedMomentLbIn"),
    }),
    extraction({
      tools: tools({
        table_saw: "Table saw",
        clamps: "clamps",
        drill_press: "drill press",
        sander: "sander",
      }),
    }),
    extraction({ budgetUsd: n(200, "200 dollars") }),
  ],
  "bathroom-23": [
    extraction({
      lengthIn: n(23.625, "23 5/8\" long"),
      depthIn: n(5.5, "5 1/2\" deep"),
      loadLb: n(15, "15 lb of towels"),
      studPositionsIn: [...n(3.75, "3 3/4\""), ...n(19.75, "19 3/4\"")],
      hardwareName: [{ quote: "1/2\" steel rods" }],
      rodDiameterIn: n(0.5, "1/2\" steel rods"),
      loadRatingLb: n(30, "30 lb per rod"),
      ratingBasis: perRod,
      ratedDepthIn: n(6, "6\" deep shelf"),
      ratedMomentLbIn: n(150, "150 lb-in per rod"),
      ratedMomentBasis: [{ value: "per_rod", quote: "150 lb-in per rod" }],
      rodLengthInsideShelfIn: n(4, "4\" into the shelf"),
      tools: tools({ hand_saw: "hand saw", drill: "drill", level: "level" }),
    }),
    unsure("budgetUsd"),
  ],
  "alcove-42": [
    extraction({
      lengthIn: n(42, "forty-two inches long"),
      depthIn: n(10, "ten inches deep"),
      loadLb: n(90, "Ninety pounds of cast iron in total"),
    }),
    extraction({ studPositionsIn: all([5, 21, 37], "5, 21 and 37 inches") }),
    extraction({
      hardwareName: [{ quote: "5/8 in rods" }],
      rodDiameterIn: n(0.625, "5/8 in rods"),
      loadRatingLb: n(80, "80 lb per rod"),
      ratingBasis: perRod,
      ratedDepthIn: n(10, "10 in deep"),
      ratedMomentLbIn: n(480, "40 lb-ft per rod"),
      ratedMomentBasis: [{ value: "per_rod", quote: "40 lb-ft per rod" }],
      rodLengthInsideShelfIn: n(7, "7 in of each rod"),
    }),
    extraction({ tools: tools({ circular_saw: "circular saw", drill: "drill", clamps: "clamps" }) }),
    unsure("budgetUsd", "no idea"),
  ],
  "dvds-48": [
    extraction({
      lengthIn: n(48, "48 x"),
      depthIn: n(11.25, "11 1/4 inches"),
      loadLb: n(60, "60 lb total"),
      studPositionsIn: all([8, 24, 40], "8, 24 and 40 in"),
      hardwareName: [{ quote: "1/2 in steel rods" }],
      rodDiameterIn: n(0.5, "1/2 in steel rods"),
      loadRatingLb: n(60, "60 lb per rod"),
      ratingBasis: perRod,
      ratedDepthIn: n(12, "12 in deep"),
      rodLengthInsideShelfIn: n(8, "8 in of each one"),
    }),
    unsure("ratedMomentLbIn", "can't find"),
    extraction({ tools: tools({ miter_saw: "Miter saw", drill: "drill" }) }),
    unsure("budgetUsd"),
  ],
  "odd-studs-60": [
    extraction({
      lengthIn: n(60, "60 inch shelf"),
      depthIn: n(7.25, "7 1/4 inches deep"),
      loadLb: n(120, "120 pounds of canned food"),
      studPositionsIn: all([6, 22, 25.5, 54], "6, 22, 25 1/2 and 54 inches"),
    }),
    extraction({
      hardwareName: [{ quote: "1/2 in solid rods" }],
      rodDiameterIn: n(0.5, "1/2 in solid rods"),
      loadRatingLb: n(80, "80 lb per rod"),
      ratingBasis: perRod,
      ratedDepthIn: n(8, "8 in deep"),
      rodLengthInsideShelfIn: n(5, "5 in of the rod"),
      unknown: dontKnow("I don't know the rated moment", "ratedMomentLbIn"),
    }),
    extraction({
      tools: tools({ drill: "drill", stud_finder: "stud finder", miter_saw: "chop saw" }),
    }),
    unsure("budgetUsd"),
  ],

  "board-games-48": [extraction({ lengthIn: n(48, "48 inches wide") })],
  "plants-30": [
    extraction({
      lengthIn: n(30, "30 inches long"),
      depthIn: n(8, "8 inches deep"),
      tools: tools({ drill: "drill", hand_saw: "hand saw" }),
    }),
    unsure("load", "No idea"),
  ],
  "unknown-studs-36": [
    extraction({
      ...fiveEighthsRods(60),
      lengthIn: n(36, "36 in long"),
      depthIn: n(9.25, "9 1/4 in deep"),
      loadLb: n(50, "50 lb total"),
      unknown: [...dontKnow("I don't know where the studs are", "studPositionsIn"), ...noMomentOrBudget],
      tools: sawAndDrill,
    }),
  ],
  "per-foot-48": [
    extraction({
      ...fiveEighthsRods(90),
      lengthIn: n(48, "4 foot shelf"),
      depthIn: n(9.25, "9 1/4 in deep"),
      // Code has to turn this down, because it isn't a total.
      loadLb: n(30, "30 lb per foot"),
      studPositionsIn: all([8, 24, 40], "8, 24 and 40 in"),
      unknown: noMomentOrBudget,
      tools: sawAndDrill,
    }),
    extraction({ loadLb: n(120, "120 lb total") }),
  ],
  "metric-120cm": [
    extraction({
      // Code has to turn the metric numbers down.
      lengthIn: n(120, "120 cm wide"),
      depthIn: n(23, "23 cm deep"),
      loadLb: n(45, "45 kg all in"),
      studSpacingIn: n(16, "16 in apart"),
      firstStudIn: n(7, "7 in from the left end"),
    }),
    extraction({
      lengthIn: n(47.25, "47 1/4 inches long"),
      depthIn: n(9.25, "9 1/4 inches deep"),
    }),
    extraction({ loadLb: n(100, "100 lb in total") }),
    extraction({
      hardwareName: [{ quote: "3/4 in steel rods" }],
      rodDiameterIn: n(0.75, "3/4 in steel rods"),
      loadRatingLb: n(90, "90 lb per rod"),
      ratingBasis: perRod,
      ratedDepthIn: n(10, "10 in deep"),
      rodLengthInsideShelfIn: n(6, "6 in inside the shelf"),
    }),
    unsure("ratedMomentLbIn"),
    extraction({ tools: tools({ drill: "drill", miter_saw: "mitre saw", level: "level" }) }),
    unsure("budgetUsd"),
  ],
  "stud-out-of-reach-36": [
    extraction({
      ...fiveEighthsRods(60),
      lengthIn: n(36, "36 in long"),
      depthIn: n(9.25, "9 1/4 in deep"),
      loadLb: n(40, "40 lb total"),
      studPositionsIn: n(40, "40 in from the left end"),
      unknown: noMomentOrBudget,
      tools: sawAndDrill,
    }),
  ],

  "four-feet-or-36": [
    extraction({
      ...fiveEighthsRods(90),
      lengthIn: [...n(48, "4 ft long"), ...n(36, "36 inches")],
      depthIn: n(9.25, "9 1/4 in deep"),
      loadLb: n(50, "50 lb total"),
      studPositionsIn: all([8, 24], "8 and 24 in"),
      unknown: noMomentOrBudget,
      tools: sawAndDrillCapital,
    }),
  ],
  "stud-spacing-mismatch": [
    extraction({
      ...fiveEighthsRods(90),
      lengthIn: n(48, "48 in long"),
      depthIn: n(9.25, "9 1/4 in deep"),
      loadLb: n(80, "80 lb total"),
      studSpacingIn: n(16, "16 in apart"),
      studPositionsIn: all([6, 20, 41], "6, 20 and 41 in"),
      unknown: noMomentOrBudget,
      tools: sawAndDrillCapital,
    }),
  ],
  "two-rod-models": [
    extraction({
      ...fiveEighthsRods(90),
      lengthIn: n(40, "40 in long"),
      depthIn: n(9.25, "9 1/4 in deep"),
      loadLb: n(70, "70 lb total"),
      studPositionsIn: all([4, 20, 36], "4, 20 and 36 in"),
      hardwareName: [{ quote: "Acme Standard rods" }, { quote: "Acme Heavy rods" }],
      rodDiameterIn: n(0.625, "5/8 in"),
      unknown: noMomentOrBudget,
      tools: sawAndDrill,
    }),
  ],
  "load-grew": [
    extraction({
      lengthIn: n(48, "48 in long"),
      depthIn: n(9.25, "9 1/4 in deep"),
      loadLb: n(60, "60 lb total"),
      tools: sawAndDrill,
    }),
    extraction({
      studPositionsIn: all([8, 24, 40], "8, 24 and 40 in"),
      loadLb: n(140, "140 lb total"),
    }),
    extraction({ loadLb: n(140, "140 lb total") }),
    extraction({
      ...fiveEighthsRods(90),
      unknown: dontKnow("I don't know the rated moment", "ratedMomentLbIn"),
    }),
    unsure("budgetUsd"),
  ],
  "box-or-website": [
    extraction({
      ...fiveEighthsRods(90),
      lengthIn: n(32, "32 in long"),
      depthIn: n(9.25, "9 1/4 in deep"),
      loadLb: n(45, "45 lb total"),
      studPositionsIn: all([8, 24], "8 and 24 in"),
      loadRatingLb: [...n(100, "100 lb per rod"), ...n(90, "90 lb per rod")],
      unknown: noMomentOrBudget,
      tools: tools({ miter_saw: "Miter saw", drill: "drill", level: "level" }),
    }),
    extraction({ loadRatingLb: n(90, "90 lb") }),
  ],

  "fourteen-feet": [
    extraction({
      ...fiveEighthsRods(90),
      lengthIn: n(168, "14 ft shelf"),
      depthIn: n(9.25, "9 1/4 in deep"),
      loadLb: n(200, "200 lb total"),
      studSpacingIn: n(16, "16 in apart"),
      firstStudIn: n(4, "4 in from the left end"),
      unknown: noMomentOrBudget,
      tools: tools({
        miter_saw: "Miter saw",
        table_saw: "table saw",
        clamps: "clamps",
        drill: "drill",
      }),
    }),
  ],
  "deep-without-clamps": [
    extraction({
      lengthIn: n(36, "36 in long"),
      depthIn: n(16, "16 in deep, 50 lb"),
      loadLb: n(50, "50 lb total"),
      studPositionsIn: all([10, 26], "10 and 26 in"),
      hardwareName: [{ quote: "3/4 in steel rods" }],
      rodDiameterIn: n(0.75, "3/4 in steel rods"),
      loadRatingLb: n(100, "100 lb per rod"),
      ratingBasis: perRod,
      ratedDepthIn: n(16, "for 16 in deep"),
      rodLengthInsideShelfIn: n(12, "12 in inside the shelf"),
    }),
    unsure("ratedMomentLbIn"),
    extraction({ tools: tools({ table_saw: "Table saw", drill: "drill", sander: "sander" }) }),
    extraction({ budgetUsd: n(100, "$100") }),
  ],
  "one-inch-rods": [
    extraction({
      lengthIn: n(48, "48 in long"),
      depthIn: n(11.25, "11 1/4 in deep"),
      loadLb: n(100, "100 lb total"),
      studPositionsIn: all([8, 24, 40], "8, 24 and 40 in"),
      hardwareName: [{ quote: "1 in steel rods" }],
      rodDiameterIn: n(1, "1 in steel rods"),
      loadRatingLb: n(200, "200 lb per rod"),
      ratingBasis: perRod,
      ratedDepthIn: n(12, "12 in deep"),
      rodLengthInsideShelfIn: n(8, "8 in into the shelf"),
    }),
    unsure("ratedMomentLbIn", "unknown"),
    extraction({
      tools: tools({ drill_press: "drill press", circular_saw: "circular saw", clamps: "clamps" }),
    }),
    unsure("budgetUsd"),
  ],
  "weak-rods": [
    extraction({
      lengthIn: n(72, "6 ft shelf"),
      depthIn: n(9.25, "9 1/4 inches deep"),
      loadLb: n(400, "400 pounds"),
      studPositionsIn: all([12, 36, 60], "12, 36 and 60 inches"),
      hardwareName: [{ quote: "3/4 in steel rods" }],
      rodDiameterIn: n(0.75, "3/4 in steel rods"),
      loadRatingLb: n(50, "50 lb per rod"),
      ratingBasis: perRod,
      ratedDepthIn: n(10, "10 in deep"),
      rodLengthInsideShelfIn: n(7, "7 in inside the shelf"),
    }),
    unsure("ratedMomentLbIn"),
    extraction({
      tools: tools({
        table_saw: "table saw",
        miter_saw: "miter saw",
        drill_press: "drill press",
        clamps: "clamps",
        planer: "planer",
      }),
    }),
    extraction({ budgetUsd: n(500, "$500") }),
  ],
  "window-gap": [
    extraction({
      lengthIn: n(96, "8 ft long"),
      depthIn: n(11.25, "11 1/4 in deep"),
      loadLb: n(300, "300 lb of books in total"),
      studPositionsIn: all([3, 93], "3 in and 93 in"),
      hardwareName: [{ quote: "3/4 in steel rods" }],
      rodDiameterIn: n(0.75, "3/4 in steel rods"),
      loadRatingLb: n(250, "250 lb per rod"),
      ratingBasis: perRod,
      ratedDepthIn: n(12, "12 in deep"),
      rodLengthInsideShelfIn: n(8, "8 in inside the shelf"),
      unknown: dontKnow("I don't know the rated moment", "ratedMomentLbIn"),
      tools: tools({
        miter_saw: "Miter saw",
        drill: "drill",
        clamps: "clamps",
        table_saw: "table saw",
      }),
    }),
    unsure("budgetUsd"),
  ],

  "no-bracket-yet": [
    extraction({
      lengthIn: n(32, "32 in long"),
      depthIn: n(9.25, "9 1/4 in deep"),
      loadLb: n(60, "60 lb total"),
      studPositionsIn: all([8, 24], "8 and 24 in"),
      tools: tools({ miter_saw: "miter saw", drill: "drill", level: "level" }),
    }),
    unsure("hardwareName"),
    extraction({ budgetUsd: n(80, "$80") }),
  ],
  "salvaged-rods": [
    extraction({
      lengthIn: n(30, "30 in long"),
      depthIn: n(7.25, "7 1/4 in deep"),
      loadLb: n(35, "35 lb total"),
      studPositionsIn: [...n(5, "5 in and"), ...n(21, "21 in")],
      hardwareName: [{ quote: "1/2 in steel rods" }],
      rodDiameterIn: n(0.5, "1/2 in steel rods"),
      tools: tools({ hand_saw: "hand saw", drill: "drill" }),
    }),
    unsure("loadRatingLb"),
    unsure("ratedMomentLbIn"),
    extraction({ rodLengthInsideShelfIn: n(5, "5 in will be inside the shelf") }),
    extraction({ budgetUsd: n(30, "$30") }),
  ],
  "unclear-rating": [
    extraction({
      lengthIn: n(36, "36\" long"),
      depthIn: n(9.25, "9 1/4\" deep"),
      loadLb: n(75, "75 lbs total"),
      studPositionsIn: [...n(10, "10\" and"), ...n(26, "26\"")],
      hardwareName: [{ quote: "Steel rod kit" }],
      rodDiameterIn: n(0.625, "5/8\" rods"),
      loadRatingLb: n(200, "holds 200 lb"),
      ratedDepthIn: n(10, "10\" deep shelf"),
      rodLengthInsideShelfIn: n(6, "6\" goes inside the shelf"),
      tools: sawAndDrillCapital,
    }),
    unsure("ratingBasis"),
    unsure("ratedMomentLbIn"),
    unsure("budgetUsd"),
  ],
  "shallow-rating": [
    extraction({
      lengthIn: n(36, "36 in long"),
      depthIn: n(11.25, "11 1/4 in deep"),
      loadLb: n(40, "40 lb total"),
      studPositionsIn: all([10, 26], "10 and 26 in"),
      hardwareName: [{ quote: "3/4 in steel rods" }],
      rodDiameterIn: n(0.75, "3/4 in steel rods"),
      loadRatingLb: n(150, "150 lb per rod"),
      ratingBasis: perRod,
      ratedDepthIn: n(6, "6 in deep shelf"),
      rodLengthInsideShelfIn: n(5, "5 in inside the shelf"),
      unknown: noMomentOrBudget,
      tools: sawAndDrillCapital,
    }),
  ],
};
