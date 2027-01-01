import { z } from "zod";
import { Id, Pounds, PublishedSource } from "./common";

/**
 * A documented typical load the app may offer when the user doesn't know theirs.
 * It is a range with no default, and counts only once the user confirms a number.
 */
export const ReferenceLoad = z
  .strictObject({
    id: Id,
    name: z.string().min(1),
    minLbPerFt: Pounds,
    maxLbPerFt: Pounds,
    source: PublishedSource,
  })
  .refine((load) => load.minLbPerFt <= load.maxLbPerFt, {
    path: ["maxLbPerFt"],
    message: "maxLbPerFt must be at least minLbPerFt",
  });
export type ReferenceLoad = z.infer<typeof ReferenceLoad>;
