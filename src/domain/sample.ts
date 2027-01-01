import type { Design } from "./schema";

/**
 * Hand-written example for the page and the tests. It has NOT been through any
 * structural check. The hardware ID is a placeholder, not a real product.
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
