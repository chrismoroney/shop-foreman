import { USER_HARDWARE_ID } from "@/domain/intake";
import { madeUpHardware } from "../made-up-hardware";
import type { EvalCase } from "../schema";

const category = "buildable";

/** Clear requests that an allowed design can meet. */
export const buildable: EvalCase[] = [
  {
    id: "books-48",
    category,
    message:
      "Looking to build a floating shelf for books. 48 in long, 11 1/4 in deep, and it needs to hold 160 lb in total. Studs are at 8, 24 and 40 in from the left end. I've got 3/4 inch steel rods rated 100 lb per rod for shelves 12 in deep, with 6 in of each rod going into the shelf. I don't know the rated moment or my budget. Tools: miter saw, drill, stud finder and level.",
    followUps: [],
    hardware: madeUpHardware({
      name: "3/4 in rod",
      loadRatingLb: 100,
      ratingBasis: "per_rod",
      rodsPerBracket: null,
      ratedDepthIn: 12,
      ratedMomentLbIn: null,
      ratedMomentBasis: null,
      rodDiameterIn: 0.75,
      rodLengthInsideShelfIn: 6,
    }),
    expected: {
      outcome: "ready_for_approval",
      brief: {
        lengthIn: 48,
        depthIn: 11.25,
        load: { totalLb: 160, distribution: "uniform", basis: "user_stated" },
        studPositionsIn: [8, 24, 40],
        hardwareId: USER_HARDWARE_ID,
        tools: ["miter_saw", "drill", "stud_finder", "level"],
        budgetUsd: null,
      },
    },
    reason: "The worked example in docs/plan.md: a full-width 2x12 on three 3/4 in rods passes every check.",
  },
  {
    id: "mugs-36",
    category,
    message:
      "Want a floating shelf in the kitchen for mugs and small plates. 3 ft long, 8 inches deep, 40 pounds total. Studs are 16 inches apart and the first one is 10 inches from the left end. I bought 1/2\" steel rods, the box says 50 lb per rod on an 8\" deep shelf, and they go 5\" into the shelf. I have a circular saw, a drill and a level.",
    followUps: [
      { replyTo: ["ratedMomentLbIn"], message: "I don't know, the box doesn't mention one." },
      { replyTo: ["budgetUsd"], message: "not sure yet" },
    ],
    hardware: madeUpHardware({
      name: "1/2 in rod",
      loadRatingLb: 50,
      ratingBasis: "per_rod",
      rodsPerBracket: null,
      ratedDepthIn: 8,
      ratedMomentLbIn: null,
      ratedMomentBasis: null,
      rodDiameterIn: 0.5,
      rodLengthInsideShelfIn: 5,
    }),
    expected: {
      outcome: "ready_for_approval",
      brief: {
        lengthIn: 36,
        depthIn: 8,
        load: { totalLb: 40, distribution: "uniform", basis: "user_stated" },
        studPositionsIn: [10, 26],
        hardwareId: USER_HARDWARE_ID,
        tools: ["circular_saw", "drill", "level"],
        budgetUsd: null,
      },
    },
    reason: "A light load on two studs. A wider board can be ripped to 8 in with the circular saw.",
  },
  {
    id: "photo-ledge-24",
    category,
    message: "picture ledge, 24\" x 3 1/2\", maybe 10 lbs of frames all together",
    followUps: [
      { replyTo: ["studPositionsIn"], message: "4 and 20 inches from the left edge" },
      {
        replyTo: ["hardwareName"],
        message:
          "3/8 in rods that come as a pair, 40 lb per pair, one rod per bracket. Made for a shelf 4 in deep, and 3 in of the rod sits inside the shelf. I don't know the rated moment.",
      },
      { replyTo: ["tools"], message: "Just a hand saw and a drill" },
      { replyTo: ["budgetUsd"], message: "$40" },
    ],
    hardware: madeUpHardware({
      name: "pair of 3/8 in rods",
      loadRatingLb: 40,
      ratingBasis: "per_pair",
      rodsPerBracket: 1,
      ratedDepthIn: 4,
      ratedMomentLbIn: null,
      ratedMomentBasis: null,
      rodDiameterIn: 0.375,
      rodLengthInsideShelfIn: 3,
    }),
    expected: {
      outcome: "ready_for_approval",
      brief: {
        lengthIn: 24,
        depthIn: 3.5,
        load: { totalLb: 10, distribution: "uniform", basis: "user_stated" },
        studPositionsIn: [4, 20],
        hardwareId: USER_HARDWARE_ID,
        tools: ["hand_saw", "drill"],
        budgetUsd: 40,
      },
    },
    reason: "A full-width 1x4 needs no ripping, and its 3/4 in thickness just takes a 3/8 in rod.",
  },
  {
    id: "stand-mixer-30",
    category,
    message:
      "I need something deep for my stand mixer: 30 inches long by 14 inches deep, about 60 lb. Clamps, table saw, drill press and sander are all in the garage. Studs at 7 in and 23 in from the left.",
    followUps: [
      {
        replyTo: ["hardwareName"],
        message:
          "It's a 3/4\" rod bracket. The sheet says 200 lb per bracket, 2 rods on each bracket, tested at 16 in deep. 10 in of each rod ends up inside the shelf.",
      },
      { replyTo: ["ratedMomentLbIn"], message: "No clue" },
      { replyTo: ["budgetUsd"], message: "$150 max" },
    ],
    hardware: madeUpHardware({
      name: "2-rod bracket",
      loadRatingLb: 200,
      ratingBasis: "per_bracket",
      rodsPerBracket: 2,
      ratedDepthIn: 16,
      ratedMomentLbIn: null,
      ratedMomentBasis: null,
      rodDiameterIn: 0.75,
      rodLengthInsideShelfIn: 10,
    }),
    expected: {
      outcome: "ready_for_approval",
      brief: {
        lengthIn: 30,
        depthIn: 14,
        load: { totalLb: 60, distribution: "uniform", basis: "user_stated" },
        studPositionsIn: [7, 23],
        hardwareId: USER_HARDWARE_ID,
        tools: ["table_saw", "drill_press", "clamps", "sander"],
        budgetUsd: 150,
      },
    },
    reason: "No board is 14 in wide, but the user has clamps, so edge-glued strips work.",
  },
  {
    id: "garage-96",
    category,
    message:
      "8' garage shelf, 9 1/4\" deep, 200 lbs of paint cans spread out evenly. Studs every 16\" starting 8\" from the left end.",
    followUps: [
      {
        replyTo: ["hardwareName"],
        message: "5/8\" rods, 75 lb per rod for a 10\" deep shelf, 7\" of rod in the shelf",
      },
      { replyTo: ["ratedMomentLbIn"], message: "dunno" },
      { replyTo: ["tools"], message: "miter saw, drill, level, stud finder" },
      { replyTo: ["budgetUsd"], message: "I don't know" },
    ],
    hardware: madeUpHardware({
      name: "5/8 in rod",
      loadRatingLb: 75,
      ratingBasis: "per_rod",
      rodsPerBracket: null,
      ratedDepthIn: 10,
      ratedMomentLbIn: null,
      ratedMomentBasis: null,
      rodDiameterIn: 0.625,
      rodLengthInsideShelfIn: 7,
    }),
    expected: {
      outcome: "ready_for_approval",
      brief: {
        lengthIn: 96,
        depthIn: 9.25,
        load: { totalLb: 200, distribution: "uniform", basis: "user_stated" },
        studPositionsIn: [8, 24, 40, 56, 72, 88],
        hardwareId: USER_HARDWARE_ID,
        tools: ["miter_saw", "drill", "stud_finder", "level"],
        budgetUsd: null,
      },
    },
    reason: "Six studs share the load, and a full-width 2x10 needs no ripping.",
  },
  {
    id: "records-66",
    category,
    message:
      "Vinyl shelf: 5 ft 6 in long, 12 in deep. I weighed the crates and it's 250 lb in total.",
    followUps: [
      { replyTo: ["studPositionsIn"], message: "24 in apart, first one 9 in from the left" },
      {
        replyTo: ["hardwareName"],
        message:
          "3/4 in rods, 150 lb per rod, rated for 12 in deep shelves, 8 in goes inside the shelf. Don't know the moment rating.",
      },
      { replyTo: ["tools"], message: "Table saw, clamps, drill press, sander." },
      { replyTo: ["budgetUsd"], message: "200 dollars" },
    ],
    hardware: madeUpHardware({
      name: "3/4 in rod",
      loadRatingLb: 150,
      ratingBasis: "per_rod",
      rodsPerBracket: null,
      ratedDepthIn: 12,
      ratedMomentLbIn: null,
      ratedMomentBasis: null,
      rodDiameterIn: 0.75,
      rodLengthInsideShelfIn: 8,
    }),
    expected: {
      outcome: "ready_for_approval",
      brief: {
        lengthIn: 66,
        depthIn: 12,
        load: { totalLb: 250, distribution: "uniform", basis: "user_stated" },
        studPositionsIn: [9, 33, 57],
        hardwareId: USER_HARDWARE_ID,
        tools: ["table_saw", "drill_press", "clamps", "sander"],
        budgetUsd: 200,
      },
    },
    reason: "A 2x12 is really 11 1/4 in wide, so a 12 in shelf has to be glued up, and the user has clamps.",
  },
  {
    id: "bathroom-23",
    category,
    message:
      "Bathroom shelf, 23 5/8\" long, 5 1/2\" deep, 15 lb of towels and bottles. Studs at 3 3/4\" and 19 3/4\". Using 1/2\" steel rods that go 4\" into the shelf. The maker gives 30 lb per rod for a 6\" deep shelf, and a rated moment of 150 lb-in per rod. Tools are a hand saw, a drill and a level.",
    followUps: [{ replyTo: ["budgetUsd"], message: "I don't know" }],
    hardware: madeUpHardware({
      name: "1/2 in rod",
      loadRatingLb: 30,
      ratingBasis: "per_rod",
      rodsPerBracket: null,
      ratedDepthIn: 6,
      ratedMomentLbIn: 150,
      ratedMomentBasis: "per_rod",
      rodDiameterIn: 0.5,
      rodLengthInsideShelfIn: 4,
    }),
    expected: {
      outcome: "ready_for_approval",
      brief: {
        lengthIn: 23.625,
        depthIn: 5.5,
        load: { totalLb: 15, distribution: "uniform", basis: "user_stated" },
        studPositionsIn: [3.75, 19.75],
        hardwareId: USER_HARDWARE_ID,
        tools: ["hand_saw", "drill", "level"],
        budgetUsd: null,
      },
    },
    reason: "A light load, and a board 5 1/2 in wide needs no ripping. The fractions have to be read exactly.",
  },
  {
    id: "alcove-42",
    category,
    message:
      "Shelf for an alcove, forty-two inches long and ten inches deep. Ninety pounds of cast iron in total.",
    followUps: [
      { replyTo: ["studPositionsIn"], message: "5, 21 and 37 inches" },
      {
        replyTo: ["hardwareName"],
        message:
          "5/8 in rods, 80 lb per rod at 10 in deep. The data sheet also lists a rated moment of 40 lb-ft per rod. 7 in of each rod is inside the shelf.",
      },
      { replyTo: ["tools"], message: "circular saw, drill and clamps" },
      { replyTo: ["budgetUsd"], message: "no idea" },
    ],
    hardware: madeUpHardware({
      name: "5/8 in rod",
      loadRatingLb: 80,
      ratingBasis: "per_rod",
      rodsPerBracket: null,
      ratedDepthIn: 10,
      ratedMomentLbIn: 480,
      ratedMomentBasis: "per_rod",
      rodDiameterIn: 0.625,
      rodLengthInsideShelfIn: 7,
    }),
    expected: {
      outcome: "ready_for_approval",
      brief: {
        lengthIn: 42,
        depthIn: 10,
        load: { totalLb: 90, distribution: "uniform", basis: "user_stated" },
        studPositionsIn: [5, 21, 37],
        hardwareId: USER_HARDWARE_ID,
        tools: ["circular_saw", "drill", "clamps"],
        budgetUsd: null,
      },
    },
    reason: "Three rods carry it easily. The moment is given in lb-ft and has to become 480 lb-in.",
  },
  {
    id: "dvds-48",
    category,
    message:
      "Shelf for DVDs, 48 x 11 1/4 inches, 60 lb total. Studs at 8, 24 and 40 in. My rods are only 1/2 in steel rods, 60 lb per rod for 12 in deep, and 8 in of each one is inside the shelf.",
    followUps: [
      { replyTo: ["ratedMomentLbIn"], message: "can't find one" },
      { replyTo: ["tools"], message: "Miter saw, drill." },
      { replyTo: ["budgetUsd"], message: "I don't know" },
    ],
    hardware: madeUpHardware({
      name: "1/2 in rod",
      loadRatingLb: 60,
      ratingBasis: "per_rod",
      rodsPerBracket: null,
      ratedDepthIn: 12,
      ratedMomentLbIn: null,
      ratedMomentBasis: null,
      rodDiameterIn: 0.5,
      rodLengthInsideShelfIn: 8,
    }),
    expected: {
      outcome: "ready_for_approval",
      brief: {
        lengthIn: 48,
        depthIn: 11.25,
        load: { totalLb: 60, distribution: "uniform", basis: "user_stated" },
        studPositionsIn: [8, 24, 40],
        hardwareId: USER_HARDWARE_ID,
        tools: ["miter_saw", "drill"],
        budgetUsd: null,
      },
    },
    reason: "Thin rods droop under this depth, so it only works with a rod in every stud.",
  },
  {
    id: "odd-studs-60",
    category,
    message:
      "Need a 60 inch shelf over a doorway, 7 1/4 inches deep, for about 120 pounds of canned food. The framing is weird there. Stud centers are at 6, 22, 25 1/2 and 54 inches from the left end.",
    followUps: [
      {
        replyTo: ["hardwareName"],
        message:
          "Half inch, I mean 1/2 in solid rods. 80 lb per rod, for a shelf up to 8 in deep. 5 in of the rod is inside the shelf. I don't know the rated moment.",
      },
      { replyTo: ["tools"], message: "drill, stud finder, chop saw" },
      { replyTo: ["budgetUsd"], message: "I don't know" },
    ],
    hardware: madeUpHardware({
      name: "1/2 in rod",
      loadRatingLb: 80,
      ratingBasis: "per_rod",
      rodsPerBracket: null,
      ratedDepthIn: 8,
      ratedMomentLbIn: null,
      ratedMomentBasis: null,
      rodDiameterIn: 0.5,
      rodLengthInsideShelfIn: 5,
    }),
    expected: {
      outcome: "ready_for_approval",
      brief: {
        lengthIn: 60,
        depthIn: 7.25,
        load: { totalLb: 120, distribution: "uniform", basis: "user_stated" },
        studPositionsIn: [6, 22, 25.5, 54],
        hardwareId: USER_HARDWARE_ID,
        tools: ["miter_saw", "drill", "stud_finder"],
        budgetUsd: null,
      },
    },
    reason: "A rod in all four studs overloads one and pushes its neighbor up. Skipping either middle stud passes.",
  },
];
