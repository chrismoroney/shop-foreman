import { z } from "zod";
import { Id, Inches } from "./common";

export const Part = z.strictObject({
  id: Id,
  /** "slab" is one full-size board. "strip" is edge-glued with others to reach the depth. */
  role: z.enum(["slab", "strip"]),
  materialId: Id,
  stockId: Id,
  lengthIn: Inches,
  widthIn: Inches,
  thicknessIn: Inches,
  grain: z.enum(["along_length", "along_width"]),
  quantity: z.number().int().positive(),
});
export type Part = z.infer<typeof Part>;

export const Joint = z.strictObject({
  id: Id,
  type: z.literal("edge_glue"),
  /** Every part in the glue-up. A part with quantity > 1 is listed once. */
  partIds: z.array(Id).min(1),
});
export type Joint = z.infer<typeof Joint>;

/** One rod, entering the back edge of the shelf. */
export const MountingPoint = z.strictObject({
  id: Id,
  /** Rod center, measured from the shelf's left end. */
  xIn: z.number().nonnegative(),
  /**
   * A catalog key only. Ratings and rod dimensions are looked up by code, so
   * the model has nowhere to put a number of its own.
   */
  hardwareId: Id,
});
export type MountingPoint = z.infer<typeof MountingPoint>;

const proposalShape = {
  slab: z.strictObject({ lengthIn: Inches, depthIn: Inches, thicknessIn: Inches }),
  parts: z.array(Part).min(1),
  joints: z.array(Joint),
  mountingPoints: z.array(MountingPoint).min(1),
  /** Shown to the user as the model's words. No check reads either field. */
  assumptions: z.array(z.string().min(1)),
  rationale: z.string().min(1),
};

type ProposalFields = z.infer<z.ZodObject<typeof proposalShape>>;

/** Referential integrity only. Whether the shelf is any good is for the checks. */
function checkReferences(design: ProposalFields, ctx: z.RefinementCtx): void {
  for (const key of ["parts", "joints", "mountingPoints"] as const) {
    const seen = new Set<string>();
    design[key].forEach(({ id }, i) => {
      if (seen.has(id)) {
        ctx.addIssue({ code: "custom", path: [key, i, "id"], message: `duplicate id '${id}'` });
      }
      seen.add(id);
    });
  }

  const partIds = new Set(design.parts.map((part) => part.id));
  design.joints.forEach((joint, i) => {
    joint.partIds.forEach((partId, j) => {
      if (!partIds.has(partId)) {
        ctx.addIssue({
          code: "custom",
          path: ["joints", i, "partIds", j],
          message: `joint refers to unknown part '${partId}'`,
        });
      }
    });
  });

  design.mountingPoints.forEach((point, i) => {
    if (point.xIn > design.slab.lengthIn) {
      ctx.addIssue({
        code: "custom",
        path: ["mountingPoints", i, "xIn"],
        message: `mounting point at ${point.xIn} in is beyond the ${design.slab.lengthIn} in shelf`,
      });
    }
  });
}

/** What the model returns. */
export const DesignProposal = z.strictObject(proposalShape).superRefine(checkReferences);
export type DesignProposal = z.infer<typeof DesignProposal>;

/** A proposal after our code has numbered it. The model never sets its own revision. */
export const Design = z
  .strictObject({ ...proposalShape, revision: z.number().int().positive() })
  .superRefine(checkReferences);
export type Design = z.infer<typeof Design>;
