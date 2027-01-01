import { z } from "zod";
import { Id, Inches, Pounds } from "./common";

export const Tool = z.enum([
  "circular_saw",
  "table_saw",
  "miter_saw",
  "hand_saw",
  "drill",
  "drill_press",
  "clamps",
  "planer",
  "router",
  "sander",
  "stud_finder",
  "level",
]);
export type Tool = z.infer<typeof Tool>;

export const Load = z.strictObject({
  totalLb: Pounds,
  /** v1 models one case only: spread evenly along the shelf, centered front to back. */
  distribution: z.literal("uniform"),
  /** "reference_confirmed" is a documented typical load that the user explicitly accepted. */
  basis: z.enum(["user_stated", "reference_confirmed"]),
});
export type Load = z.infer<typeof Load>;

/**
 * What the user wants, once the essentials are known.
 * `null` means "the user does not know", which checks report as cannot_verify.
 * It never means "assume a typical value".
 */
export const ProjectBrief = z
  .strictObject({
    lengthIn: Inches,
    depthIn: Inches,
    load: Load,
    /** Stud centers, measured from the shelf's left end. */
    studPositionsIn: z.array(z.number().nonnegative()).min(1).nullable(),
    hardwareId: Id.nullable(),
    tools: z.array(Tool),
    budgetUsd: z.number().positive().nullable(),
  })
  .superRefine((brief, ctx) => {
    brief.studPositionsIn?.forEach((position, i, all) => {
      if (position > brief.lengthIn) {
        ctx.addIssue({
          code: "custom",
          path: ["studPositionsIn", i],
          message: `stud at ${position} in is beyond the ${brief.lengthIn} in shelf`,
        });
      }
      const previous = all[i - 1];
      if (previous !== undefined && position <= previous) {
        ctx.addIssue({
          code: "custom",
          path: ["studPositionsIn", i],
          message: "stud positions must be in increasing order",
        });
      }
    });
  });
export type ProjectBrief = z.infer<typeof ProjectBrief>;
