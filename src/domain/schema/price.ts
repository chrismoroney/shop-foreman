import { z } from "zod";
import { Id, Inches } from "./common";

/** A price always comes with the day it was checked, because prices go stale. */
export const DatedPrice = z.strictObject({
  /** In whole cents, before tax. */
  amountUsd: z.number().positive().multipleOf(0.01),
  /** YYYY-MM-DD. */
  checkedOn: z.iso.date(),
});
export type DatedPrice = z.infer<typeof DatedPrice>;

/** One board of one wood, size and sold length. Null means nobody has looked the price up. */
export const BoardPrice = z.strictObject({
  materialId: Id,
  stockId: Id,
  lengthIn: Inches,
  price: DatedPrice.nullable(),
});
export type BoardPrice = z.infer<typeof BoardPrice>;

export const HardwarePrice = z.strictObject({
  hardwareId: Id,
  /** How many rods you get for the price: 1 for a single rod, 4 for a pair of 2-rod brackets. */
  rodsPerPackage: z.number().int().positive().nullable(),
  price: DatedPrice.nullable(),
});
export type HardwarePrice = z.infer<typeof HardwarePrice>;

/** Two rows for one item could disagree, so a repeat is rejected instead of picking one. */
const uniqueBy =
  <T>(key: (row: T) => string) =>
  (rows: T[], ctx: z.RefinementCtx): void => {
    const seen = new Set<string>();
    rows.forEach((row, i) => {
      if (seen.has(key(row))) {
        ctx.addIssue({ code: "custom", path: [i], message: `duplicate price for '${key(row)}'` });
      }
      seen.add(key(row));
    });
  };

export const PriceList = z.strictObject({
  boards: z
    .array(BoardPrice)
    .superRefine(
      uniqueBy(({ materialId, stockId, lengthIn }) => `${materialId} ${stockId} ${lengthIn}`),
    ),
  hardware: z.array(HardwarePrice).superRefine(uniqueBy(({ hardwareId }) => hardwareId)),
});
export type PriceList = z.infer<typeof PriceList>;
