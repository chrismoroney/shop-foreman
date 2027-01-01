import type { Design, ProjectBrief } from "./schema";

/**
 * Hand-written example for the page and the tests. The hardware ID is a
 * placeholder, not a real product, so the checks that need hardware data can't
 * verify it.
 */
export const sampleDesign: Design = {
  revision: 1,
  slab: { lengthIn: 48, depthIn: 11.25, thicknessIn: 1.5 },
  parts: [
    {
      id: "slab",
      role: "slab",
      materialId: "douglas-fir-coast",
      stockId: "2x12",
      lengthIn: 48,
      widthIn: 11.25,
      thicknessIn: 1.5,
      grain: "along_length",
      quantity: 1,
    },
  ],
  joints: [],
  mountingPoints: [
    { id: "rod-1", xIn: 8, hardwareId: "example-rod" },
    { id: "rod-2", xIn: 24, hardwareId: "example-rod" },
    { id: "rod-3", xIn: 40, hardwareId: "example-rod" },
  ],
  assumptions: ["Studs are 16 in apart, with the first 8 in from the left end."],
  rationale: "A single board avoids a glue-up, and three rods use every stud behind the shelf.",
};

/** What the sample's imaginary user asked for. The load is the one in the plan's worked example. */
export const sampleBrief: ProjectBrief = {
  lengthIn: 48,
  depthIn: 11.25,
  load: { totalLb: 160, distribution: "uniform", basis: "user_stated" },
  studPositionsIn: [8, 24, 40],
  hardwareId: "example-rod",
  tools: ["miter_saw", "drill", "stud_finder", "level"],
  budgetUsd: null,
};
