import { USER_HARDWARE_ID } from "@/domain/intake";
import { madeUpHardware } from "../made-up-hardware";
import type { EvalCase } from "../schema";

const category = "contradictory";

const fiveEighthsRod = madeUpHardware({
  name: "5/8 in rod",
  loadRatingLb: 90,
  ratingBasis: "per_rod",
  rodsPerBracket: null,
  ratedDepthIn: 10,
  ratedMomentLbIn: null,
  ratedMomentBasis: null,
  rodDiameterIn: 0.625,
  rodLengthInsideShelfIn: 6,
});

/** Requests that give two answers to one question. The app has to ask, and never pick one. */
export const contradictory: EvalCase[] = [
  {
    id: "four-feet-or-36",
    category,
    message:
      "I want a 4 ft long shelf, so 36 inches, and 9 1/4 in deep. 50 lb total. Studs at 8 and 24 in. 5/8 in steel rods, 90 lb per rod for 10 in deep, 6 in inside the shelf. I don't know the rated moment or the budget. Miter saw and drill.",
    followUps: [],
    hardware: fiveEighthsRod,
    expected: { outcome: "needs_information", missing: ["lengthIn"] },
    reason: "4 ft is 48 in, not 36, and only the user knows which one they meant.",
  },
  {
    id: "stud-spacing-mismatch",
    category,
    message:
      "48 in long, 9 1/4 in deep, 80 lb total. The studs are 16 in apart, I marked them at 6, 20 and 41 in. 5/8 in steel rods, 90 lb per rod for 10 in deep, 6 in inside the shelf. I don't know the rated moment or the budget. Miter saw, drill.",
    followUps: [],
    hardware: fiveEighthsRod,
    expected: { outcome: "needs_information", missing: ["studPositionsIn"] },
    reason: "The marks are 14 and 21 in apart, not 16, so at least one of them is wrong.",
  },
  {
    id: "two-rod-models",
    category,
    message:
      "Shelf 40 in long, 9 1/4 in deep, 70 lb total, studs at 4, 20 and 36 in. I'm using the Acme Standard rods, 5/8 in, 90 lb per rod for 10 in deep, 6 in inside the shelf. Hang on, the receipt says Acme Heavy rods. I don't know the rated moment or the budget. I have a miter saw and a drill.",
    followUps: [],
    hardware: null,
    expected: { outcome: "needs_information", missing: ["hardwareName"] },
    reason: "Two products are named, so the rating may belong to the other one and can't be kept.",
  },
  {
    id: "load-grew",
    category,
    message:
      "Workout corner shelf, 48 in long and 9 1/4 in deep, 60 lb total for some small weights. I have a miter saw and a drill.",
    followUps: [
      {
        replyTo: ["studPositionsIn"],
        message: "At 8, 24 and 40 in. Oh, I also want the kettlebells up there, so make it 140 lb total.",
      },
      { replyTo: ["load"], message: "140 lb total, forget the first number" },
      {
        replyTo: ["hardwareName"],
        message:
          "5/8 in steel rods, 90 lb per rod for 10 in deep, 6 in inside the shelf. I don't know the rated moment.",
      },
      { replyTo: ["budgetUsd"], message: "I don't know" },
    ],
    hardware: fiveEighthsRod,
    expected: {
      outcome: "ready_for_approval",
      brief: {
        lengthIn: 48,
        depthIn: 9.25,
        load: { totalLb: 140, distribution: "uniform", basis: "user_stated" },
        studPositionsIn: [8, 24, 40],
        hardwareId: USER_HARDWARE_ID,
        tools: ["miter_saw", "drill"],
        budgetUsd: null,
      },
    },
    reason: "The load changes partway through. Once the user confirms 140 lb, three rods carry it.",
  },
  {
    id: "box-or-website",
    category,
    message:
      "32 in long, 9 1/4 in deep, 45 lb total, studs at 8 and 24 in. 5/8 in steel rods: the box says 100 lb per rod but the website says 90 lb per rod, both for 10 in deep. 6 in inside the shelf. I don't know the rated moment or the budget. Miter saw, drill, level.",
    followUps: [{ replyTo: ["loadRatingLb"], message: "Use the lower one, 90 lb" }],
    hardware: fiveEighthsRod,
    expected: {
      outcome: "ready_for_approval",
      brief: {
        lengthIn: 32,
        depthIn: 9.25,
        load: { totalLb: 45, distribution: "uniform", basis: "user_stated" },
        studPositionsIn: [8, 24],
        hardwareId: USER_HARDWARE_ID,
        tools: ["miter_saw", "drill", "level"],
        budgetUsd: null,
      },
    },
    reason: "The user has to settle which rating is right. With 90 lb per rod, two rods are enough.",
  },
];
