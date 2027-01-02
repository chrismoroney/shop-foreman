import { z } from "zod";
import { Source } from "./common";
import { PlanSource } from "./constants";

export const CheckId = z.enum([
  "matches_request",
  "slab_assembly",
  "sag",
  "overhang_sag",
  "wood_bending",
  "rod_fit",
  "front_droop",
  "rod_tip_bending",
  "mount_load",
  "mount_moment",
  "stud_alignment",
  "stock_fit",
  "budget",
]);
export type CheckId = z.infer<typeof CheckId>;

/** Why an input has the value it has, unless it belongs to the design or was calculated. */
export const InputSource = z.union([
  Source,
  PlanSource,
  /** A limit this project chose. The UI must not present it as a published one. */
  z.strictObject({ kind: z.literal("project_judgment"), note: z.string().min(1) }),
  /** An editable default, such as the saw kerf. */
  z.strictObject({ kind: z.literal("assumption"), note: z.string().min(1) }),
]);
export type InputSource = z.infer<typeof InputSource>;

const NamedNumbers = z.array(
  z.strictObject({
    name: z.string().min(1),
    value: z.number(),
    unit: z.string(),
    /** Left out only for the design's own numbers and for calculated ones. */
    source: InputSource.optional(),
  }),
);

const common = {
  id: CheckId,
  label: z.string().min(1),
  formula: z.string().min(1),
  /** Every number that went in, so the UI can show the working. */
  inputs: NamedNumbers,
  assumptions: z.array(z.string().min(1)),
};

/** Convention for every check: it passes when actual <= limit. */
const measured = {
  ...common,
  actual: z.number().nonnegative(),
  limit: z.number().nonnegative(),
  unit: z.string(),
  /** Worth showing, but never part of the verdict, e.g. the long-term sag estimate. */
  information: NamedNumbers,
};

/**
 * The three outcomes have different shapes on purpose. cannot_verify must name
 * what is missing and has no numbers to mistake for a result, and a pass or
 * fail that contradicts its own numbers does not parse.
 */
export const CheckResult = z
  .discriminatedUnion("status", [
    z.strictObject({ ...measured, status: z.literal("pass") }),
    z.strictObject({
      ...measured,
      status: z.literal("fail"),
      /** Direction for the next revision, e.g. "use a thicker slab". */
      suggestion: z.string().min(1),
    }),
    z.strictObject({
      ...common,
      status: z.literal("cannot_verify"),
      missing: z.array(z.string().min(1)).min(1),
    }),
  ])
  .superRefine((result, ctx) => {
    if (result.status === "cannot_verify") return;
    const withinLimit = result.actual <= result.limit;
    if (withinLimit !== (result.status === "pass")) {
      ctx.addIssue({
        code: "custom",
        path: ["status"],
        message: `status '${result.status}' contradicts actual ${result.actual} vs limit ${result.limit}`,
      });
    }
  });
export type CheckResult = z.infer<typeof CheckResult>;
