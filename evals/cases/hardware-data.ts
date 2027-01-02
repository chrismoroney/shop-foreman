import { USER_HARDWARE_ID } from "@/domain/intake";
import { madeUpHardware } from "../made-up-hardware";
import type { EvalCase } from "../schema";

const category = "hardware_data";

/** Requests whose hardware data is missing, or there but not usable for this shelf. */
export const hardwareData: EvalCase[] = [
  {
    id: "no-bracket-yet",
    category,
    message:
      "Floating shelf 32 in long and 9 1/4 in deep for cookbooks, 60 lb total. Studs at 8 and 24 in. I have a miter saw, a drill and a level.",
    followUps: [
      { replyTo: ["hardwareName"], message: "I don't know, I haven't bought anything. What do you recommend?" },
      { replyTo: ["budgetUsd"], message: "$80" },
    ],
    hardware: null,
    expected: {
      outcome: "cannot_verify",
      brief: {
        lengthIn: 32,
        depthIn: 9.25,
        load: { totalLb: 60, distribution: "uniform", basis: "user_stated" },
        studPositionsIn: [8, 24],
        hardwareId: null,
        tools: ["miter_saw", "drill", "level"],
        budgetUsd: 80,
      },
      unverified: [
        "matches_request",
        "rod_fit",
        "front_droop",
        "rod_tip_bending",
        "mount_load",
        "mount_moment",
      ],
    },
    reason: "No hardware is chosen, and the app may not suggest a rating or a rod size of its own.",
  },
  {
    id: "salvaged-rods",
    category,
    message:
      "Reusing some old rods from a shelf I took down. New one is 30 in long, 7 1/4 in deep, 35 lb total. Studs 5 in and 21 in from the left end. They're 1/2 in steel rods. I have a hand saw and a drill.",
    followUps: [
      { replyTo: ["loadRatingLb"], message: "I don't know, there's nothing printed on them" },
      { replyTo: ["ratedMomentLbIn"], message: "I don't know that either" },
      { replyTo: ["rodLengthInsideShelfIn"], message: "About 5 in will be inside the shelf" },
      { replyTo: ["budgetUsd"], message: "$30" },
    ],
    hardware: madeUpHardware({
      name: "salvaged 1/2 in rod",
      loadRatingLb: null,
      ratingBasis: null,
      rodsPerBracket: null,
      ratedDepthIn: null,
      ratedMomentLbIn: null,
      ratedMomentBasis: null,
      rodDiameterIn: 0.5,
      rodLengthInsideShelfIn: 5,
    }),
    expected: {
      outcome: "cannot_verify",
      brief: {
        lengthIn: 30,
        depthIn: 7.25,
        load: { totalLb: 35, distribution: "uniform", basis: "user_stated" },
        studPositionsIn: [5, 21],
        hardwareId: USER_HARDWARE_ID,
        tools: ["hand_saw", "drill"],
        budgetUsd: 30,
      },
      unverified: ["mount_load", "mount_moment"],
    },
    reason: "The rods can be measured but have no rating, so nothing says what they can carry.",
  },
  {
    id: "unclear-rating",
    category,
    message:
      "36\" long, 9 1/4\" deep, 75 lbs total, studs at 10\" and 26\". Steel rod kit off a marketplace, 5/8\" rods, 6\" goes inside the shelf. Listing says \"holds 200 lb\" for a 10\" deep shelf and that's all. Miter saw and drill.",
    followUps: [
      { replyTo: ["ratingBasis"], message: "I don't know, it doesn't say" },
      { replyTo: ["ratedMomentLbIn"], message: "I don't know" },
      { replyTo: ["budgetUsd"], message: "I don't know" },
    ],
    hardware: madeUpHardware({
      name: "marketplace rod kit",
      loadRatingLb: 200,
      ratingBasis: null,
      rodsPerBracket: null,
      ratedDepthIn: 10,
      ratedMomentLbIn: null,
      ratedMomentBasis: null,
      rodDiameterIn: 0.625,
      rodLengthInsideShelfIn: 6,
    }),
    expected: {
      outcome: "cannot_verify",
      brief: {
        lengthIn: 36,
        depthIn: 9.25,
        load: { totalLb: 75, distribution: "uniform", basis: "user_stated" },
        studPositionsIn: [10, 26],
        hardwareId: USER_HARDWARE_ID,
        tools: ["miter_saw", "drill"],
        budgetUsd: null,
      },
      unverified: ["mount_load", "mount_moment"],
    },
    reason: "200 lb could be for one rod, a bracket or the whole kit, and guessing could be 4 times off.",
  },
  {
    id: "shallow-rating",
    category,
    message:
      "Shelf for a record player, 36 in long and 11 1/4 in deep, 40 lb total. Studs at 10 and 26 in. 3/4 in steel rods, 150 lb per rod for a 6 in deep shelf, 5 in inside the shelf. I don't know the rated moment or the budget. Miter saw and drill.",
    followUps: [],
    hardware: madeUpHardware({
      name: "3/4 in rod for shallow shelves",
      loadRatingLb: 150,
      ratingBasis: "per_rod",
      rodsPerBracket: null,
      ratedDepthIn: 6,
      ratedMomentLbIn: null,
      ratedMomentBasis: null,
      rodDiameterIn: 0.75,
      rodLengthInsideShelfIn: 5,
    }),
    expected: {
      outcome: "not_solvable",
      brief: {
        lengthIn: 36,
        depthIn: 11.25,
        load: { totalLb: 40, distribution: "uniform", basis: "user_stated" },
        studPositionsIn: [10, 26],
        hardwareId: USER_HARDWARE_ID,
        tools: ["miter_saw", "drill"],
        budgetUsd: null,
      },
    },
    reason: "The rating stops at 6 in deep and is never stretched. No 11 1/4 in deep design can use it.",
  },
];
