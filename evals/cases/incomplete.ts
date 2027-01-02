import { USER_HARDWARE_ID } from "@/domain/intake";
import { madeUpHardware } from "../made-up-hardware";
import type { EvalCase } from "../schema";

const category = "incomplete";

/** Requests that leave something out, or say it in a way that can't be used as it is. */
export const incomplete: EvalCase[] = [
  {
    // The example from the project brief, word for word.
    id: "board-games-48",
    category,
    message: "Floating shelf, 48 inches wide, has to hold heavy stacked board games.",
    followUps: [],
    hardware: null,
    expected: {
      outcome: "needs_information",
      missing: ["depthIn", "load", "studPositionsIn", "hardwareName", "tools", "budgetUsd"],
    },
    reason: "Only the length is given. \"Heavy\" is not a number, and the app must not turn it into one.",
  },
  {
    id: "plants-30",
    category,
    message:
      "Thinking of a plant shelf by the window, 30 inches long and 8 inches deep. I've got a drill and a hand saw. How strong does it need to be?",
    followUps: [{ replyTo: ["load"], message: "No idea, they're just pots of dirt." }],
    hardware: null,
    expected: {
      outcome: "needs_information",
      missing: ["load", "studPositionsIn", "hardwareName", "budgetUsd"],
    },
    reason: "A shelf can't be checked without a load, so \"no idea\" can't be the final answer.",
  },
  {
    id: "unknown-studs-36",
    category,
    message:
      "36 in long, 9 1/4 in deep, 50 lb total. I don't know where the studs are, it's an old plaster wall. 5/8 in steel rods, 60 lb per rod for 10 in deep, 6 in inside the shelf. I don't know the rated moment or the budget. I own a miter saw and a drill.",
    followUps: [],
    hardware: madeUpHardware({
      name: "5/8 in rod",
      loadRatingLb: 60,
      ratingBasis: "per_rod",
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
        load: { totalLb: 50, distribution: "uniform", basis: "user_stated" },
        studPositionsIn: null,
        hardwareId: USER_HARDWARE_ID,
        tools: ["miter_saw", "drill"],
        budgetUsd: null,
      },
      unverified: ["stud_alignment"],
    },
    reason: "Everything else can be checked, but nobody knows whether the rods would hit a stud.",
  },
  {
    id: "per-foot-48",
    category,
    message:
      "4 foot shelf for hardcovers, 9 1/4 in deep. Figure 30 lb per foot. Studs at 8, 24 and 40 in. 5/8 in steel rods, 90 lb per rod for 10 in deep shelves, 6 in inside the shelf. I don't know the rated moment or the budget. Tools: miter saw and drill.",
    followUps: [{ replyTo: ["load"], message: "120 lb total" }],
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
      outcome: "ready_for_approval",
      brief: {
        lengthIn: 48,
        depthIn: 9.25,
        load: { totalLb: 120, distribution: "uniform", basis: "user_stated" },
        studPositionsIn: [8, 24, 40],
        hardwareId: USER_HARDWARE_ID,
        tools: ["miter_saw", "drill"],
        budgetUsd: null,
      },
    },
    reason: "A weight per foot is not a total, so the app has to ask. The user's answer makes it buildable.",
  },
  {
    id: "metric-120cm",
    category,
    message:
      "Shelf 120 cm wide and 23 cm deep for a small aquarium setup, 45 kg all in. Studs are 16 in apart, first one 7 in from the left end.",
    followUps: [
      { replyTo: ["lengthIn", "depthIn"], message: "Call it 47 1/4 inches long and 9 1/4 inches deep." },
      { replyTo: ["load"], message: "100 lb in total, rounding up" },
      {
        replyTo: ["hardwareName"],
        message: "3/4 in steel rods, 90 lb per rod for 10 in deep, 6 in inside the shelf",
      },
      { replyTo: ["ratedMomentLbIn"], message: "I don't know" },
      { replyTo: ["tools"], message: "drill, mitre saw, level" },
      { replyTo: ["budgetUsd"], message: "I don't know" },
    ],
    hardware: madeUpHardware({
      name: "3/4 in rod",
      loadRatingLb: 90,
      ratingBasis: "per_rod",
      rodsPerBracket: null,
      ratedDepthIn: 10,
      ratedMomentLbIn: null,
      ratedMomentBasis: null,
      rodDiameterIn: 0.75,
      rodLengthInsideShelfIn: 6,
    }),
    expected: {
      outcome: "ready_for_approval",
      brief: {
        lengthIn: 47.25,
        depthIn: 9.25,
        load: { totalLb: 100, distribution: "uniform", basis: "user_stated" },
        studPositionsIn: [7, 23, 39],
        hardwareId: USER_HARDWARE_ID,
        tools: ["miter_saw", "drill", "level"],
        budgetUsd: null,
      },
    },
    reason: "The app reads inches and pounds only, so it has to ask again. With those it is buildable.",
  },
  {
    id: "stud-out-of-reach-36",
    category,
    message:
      "36 in long and 9 1/4 in deep, 40 lb total. The only stud I found is 40 in from the left end. 5/8 in steel rods, 60 lb per rod for 10 in deep, 6 in inside the shelf. I don't know the rated moment or the budget. Got a miter saw and a drill.",
    followUps: [],
    hardware: madeUpHardware({
      name: "5/8 in rod",
      loadRatingLb: 60,
      ratingBasis: "per_rod",
      rodsPerBracket: null,
      ratedDepthIn: 10,
      ratedMomentLbIn: null,
      ratedMomentBasis: null,
      rodDiameterIn: 0.625,
      rodLengthInsideShelfIn: 6,
    }),
    expected: { outcome: "needs_information", missing: ["studPositionsIn"] },
    reason: "The stud is past the right end of the shelf, so there is still none to fix it to.",
  },
];
