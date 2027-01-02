import { USER_HARDWARE_ID } from "@/domain/intake";
import { madeUpHardware } from "../made-up-hardware";
import type { EvalCase } from "../schema";

const category = "impossible";

/** Complete requests that no allowed design can meet. tests/evals/impossible.test.ts shows why. */
export const impossible: EvalCase[] = [
  {
    id: "fourteen-feet",
    category,
    message:
      "One continuous 14 ft shelf along the whole living room wall, 9 1/4 in deep, 200 lb total. Studs are 16 in apart, first one 4 in from the left end. 5/8 in steel rods, 90 lb per rod for 10 in deep, 6 in inside the shelf. I don't know the rated moment or the budget. Miter saw, table saw, clamps and a drill.",
    followUps: [],
    hardware: madeUpHardware({
      name: "5/8 in rod",
      loadRatingLb: 90,
      ratingBasis: "per_rod",
      rodsPerBracket: null,
      ratedDepthIn: 10,
      ratedMomentLbIn: null,
      ratedMomentBasis: null,
      rodDiameterIn: 0.625,
      rodLengthInsideShelfIn: 6,
    }),
    expected: {
      outcome: "not_solvable",
      brief: {
        lengthIn: 168,
        depthIn: 9.25,
        load: { totalLb: 200, distribution: "uniform", basis: "user_stated" },
        studPositionsIn: [4, 20, 36, 52, 68, 84, 100, 116, 132, 148, 164],
        hardwareId: USER_HARDWARE_ID,
        tools: ["table_saw", "miter_saw", "drill", "clamps"],
        budgetUsd: null,
      },
    },
    reason: "The longest board sold is 12 ft, and edge gluing adds depth but never length.",
  },
  {
    id: "deep-without-clamps",
    category,
    message:
      "Printer shelf, 36 in long, 16 in deep, 50 lb total, studs at 10 and 26 in. 3/4 in steel rods, 100 lb per rod for 16 in deep, 12 in inside the shelf.",
    followUps: [
      { replyTo: ["ratedMomentLbIn"], message: "I don't know" },
      { replyTo: ["tools"], message: "Table saw, drill, sander. I don't have any clamps." },
      { replyTo: ["budgetUsd"], message: "$100" },
    ],
    hardware: madeUpHardware({
      name: "3/4 in rod",
      loadRatingLb: 100,
      ratingBasis: "per_rod",
      rodsPerBracket: null,
      ratedDepthIn: 16,
      ratedMomentLbIn: null,
      ratedMomentBasis: null,
      rodDiameterIn: 0.75,
      rodLengthInsideShelfIn: 12,
    }),
    expected: {
      outcome: "not_solvable",
      brief: {
        lengthIn: 36,
        depthIn: 16,
        load: { totalLb: 50, distribution: "uniform", basis: "user_stated" },
        studPositionsIn: [10, 26],
        hardwareId: USER_HARDWARE_ID,
        tools: ["table_saw", "drill", "sander"],
        budgetUsd: 100,
      },
    },
    reason: "The widest board is 11 1/4 in, and a glue-up needs clamps that the user doesn't have.",
  },
  {
    id: "one-inch-rods",
    category,
    message:
      "I have some leftover 1 in steel rods I want to use. 48 in long shelf, 11 1/4 in deep, 100 lb total. Studs at 8, 24 and 40 in. They're good for 200 lb per rod at 12 in deep and go 8 in into the shelf.",
    followUps: [
      { replyTo: ["ratedMomentLbIn"], message: "unknown" },
      { replyTo: ["tools"], message: "drill press, circular saw, clamps" },
      { replyTo: ["budgetUsd"], message: "I don't know" },
    ],
    hardware: madeUpHardware({
      name: "1 in rod",
      loadRatingLb: 200,
      ratingBasis: "per_rod",
      rodsPerBracket: null,
      ratedDepthIn: 12,
      ratedMomentLbIn: null,
      ratedMomentBasis: null,
      rodDiameterIn: 1,
      rodLengthInsideShelfIn: 8,
    }),
    expected: {
      outcome: "not_solvable",
      brief: {
        lengthIn: 48,
        depthIn: 11.25,
        load: { totalLb: 100, distribution: "uniform", basis: "user_stated" },
        studPositionsIn: [8, 24, 40],
        hardwareId: USER_HARDWARE_ID,
        tools: ["circular_saw", "drill_press", "clamps"],
        budgetUsd: null,
      },
    },
    reason: "A 1 in rod needs a slab at least 2 in thick, and the thickest board is really 1 1/2 in.",
  },
  {
    id: "weak-rods",
    category,
    message:
      "Need to get 400 pounds of engine parts on a 6 ft shelf, 9 1/4 inches deep. Studs at 12, 36 and 60 inches. The rods are 3/4 in steel rods, 50 lb per rod for 10 in deep, 7 in inside the shelf.",
    followUps: [
      { replyTo: ["ratedMomentLbIn"], message: "I don't know" },
      { replyTo: ["tools"], message: "Everything: table saw, miter saw, drill press, clamps, planer." },
      { replyTo: ["budgetUsd"], message: "$500" },
    ],
    hardware: madeUpHardware({
      name: "3/4 in rod",
      loadRatingLb: 50,
      ratingBasis: "per_rod",
      rodsPerBracket: null,
      ratedDepthIn: 10,
      ratedMomentLbIn: null,
      ratedMomentBasis: null,
      rodDiameterIn: 0.75,
      rodLengthInsideShelfIn: 7,
    }),
    expected: {
      outcome: "not_solvable",
      brief: {
        lengthIn: 72,
        depthIn: 9.25,
        load: { totalLb: 400, distribution: "uniform", basis: "user_stated" },
        studPositionsIn: [12, 36, 60],
        hardwareId: USER_HARDWARE_ID,
        tools: ["table_saw", "miter_saw", "drill_press", "clamps", "planer"],
        budgetUsd: 500,
      },
    },
    reason: "With studs 24 in apart, some rod has to carry more than 65 lb, and each is rated for 50 lb.",
  },
  {
    id: "window-gap",
    category,
    message:
      "Shelf above a wide window: 8 ft long, 11 1/4 in deep, 300 lb of books in total. There's only a stud at each side, 3 in and 93 in from the left end. 3/4 in steel rods, 250 lb per rod for 12 in deep, 8 in inside the shelf. I don't know the rated moment. Miter saw, drill, clamps, table saw.",
    followUps: [{ replyTo: ["budgetUsd"], message: "I don't know" }],
    hardware: madeUpHardware({
      name: "3/4 in rod",
      loadRatingLb: 250,
      ratingBasis: "per_rod",
      rodsPerBracket: null,
      ratedDepthIn: 12,
      ratedMomentLbIn: null,
      ratedMomentBasis: null,
      rodDiameterIn: 0.75,
      rodLengthInsideShelfIn: 8,
    }),
    expected: {
      outcome: "not_solvable",
      brief: {
        lengthIn: 96,
        depthIn: 11.25,
        load: { totalLb: 300, distribution: "uniform", basis: "user_stated" },
        studPositionsIn: [3, 93],
        hardwareId: USER_HARDWARE_ID,
        tools: ["table_saw", "miter_saw", "drill", "clamps"],
        budgetUsd: null,
      },
    },
    reason: "Nothing can hold up the middle, and even the stiffest wood at 1 1/2 in sags past the limit.",
  },
];
