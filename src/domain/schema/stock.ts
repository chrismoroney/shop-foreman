import { z } from "zod";
import { Id, Inches, PublishedNumber } from "./common";

/** An editable default rather than a fact. The note is shown to the user. */
const assumed = <T extends z.ZodType>(value: T) =>
  z.strictObject({ basis: z.literal("assumption"), value, note: z.string().min(1) });

const SoldLengthsIn = assumed(z.array(Inches).min(1));

export const LumberStock = z.strictObject({
  id: Id,
  /** What the store calls it. Never use it as a measurement: a 2x12 is 1.5 x 11.25 in. */
  nominalName: z.string().min(1),
  actualThicknessIn: PublishedNumber,
  actualWidthIn: PublishedNumber,
  soldLengthsIn: SoldLengthsIn,
});
export type LumberStock = z.infer<typeof LumberStock>;

export const LumberDefaults = z.strictObject({
  kerfIn: assumed(Inches),
  soldLengthsIn: SoldLengthsIn,
  /** Assumptions with no number attached, to show next to the cut list. */
  assumptions: z.array(z.string().min(1)),
});
export type LumberDefaults = z.infer<typeof LumberDefaults>;
