import { z } from "zod";
import type { BuildStep as Step } from "@/domain/build-steps";
import type { CutBoard as Board } from "@/domain/cutlist";
import { CheckResult, DatedPrice, Id, Inches } from "@/domain/schema";
import type { ShoppingList as List } from "@/domain/shopping-list";
import { Revision, RevisionHash } from "./revision";

/**
 * The final plan as the server sends it and the browser keeps it. Only
 * src/server/plan-handler.ts makes one. The `satisfies` lines keep these in
 * step with the types that the domain code returns.
 */

/** What the browser sends. There is no field for a verdict, so sending one is an error. */
export const PlanRequest = z.strictObject({
  ...Revision.shape,
  /** Of the revision that the approval screen showed. */
  hash: RevisionHash,
});
export type PlanRequest = z.infer<typeof PlanRequest>;

const piece = { partId: Id, copy: z.number().int().positive() };

const CutBoard = z.strictObject({
  materialId: Id,
  stockId: Id,
  lengthIn: Inches,
  widthIn: Inches,
  thicknessIn: Inches,
  pieces: z.array(
    z.strictObject({
      ...piece,
      startIn: z.number().nonnegative(),
      lengthIn: Inches,
      widthIn: Inches,
    }),
  ),
  cuts: z.array(
    z.discriminatedUnion("type", [
      z.strictObject({ type: z.literal("crosscut"), atIn: Inches }),
      z.strictObject({ type: z.literal("rip"), widthIn: Inches, ...piece }),
    ]),
  ),
  offcuts: z.array(
    z.strictObject({ from: z.enum(["end", "side"]), lengthIn: Inches, widthIn: Inches }),
  ),
}) satisfies z.ZodType<Board>;

const ShoppingList = z.strictObject({
  priced: z.array(
    z.strictObject({
      kind: z.enum(["board", "hardware"]),
      name: z.string(),
      quantity: z.number().int().positive(),
      unit: z.enum(["board", "rod", "package"]),
      price: DatedPrice.nullable(),
      missing: z.array(z.string()),
    }),
  ),
  supplies: z.array(z.strictObject({ kind: z.literal("supply"), name: z.string() })),
}) satisfies z.ZodType<List>;

const BuildStep = z.strictObject({
  title: z.string(),
  details: z.array(z.string()),
}) satisfies z.ZodType<Step>;

export const FinalPlan = z.strictObject({
  hash: RevisionHash,
  revision: Revision,
  /** From the server's own run of the checks. */
  results: z.array(CheckResult),
  kerfIn: Inches,
  boards: z.array(z.strictObject({ name: z.string(), board: CutBoard })),
  shoppingList: ShoppingList,
  /** Null if any price or quantity is unknown. */
  totalUsd: z.number().positive().nullable(),
  steps: z.array(BuildStep),
});
export type FinalPlan = z.infer<typeof FinalPlan>;
