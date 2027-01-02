import { roundLengthIn } from "../length";
import type { CheckResult, Design, StructuralConstants, Tool } from "../schema";
import { cannotVerify, compare, constantInput, type Description, type NamedNumber } from "./shared";

export interface SlabAssemblyInput {
  design: Pick<Design, "slab" | "parts" | "joints">;
  tools: readonly Tool[];
  constants: StructuralConstants;
}

interface Dimension {
  name: string;
  valueIn: number;
  targetIn: number;
}

type AssemblyParts = Pick<Design, "parts" | "joints">;

/** What stops the parts from being one slab or one glue-up, or null if nothing does. */
function structureProblem({ parts, joints }: AssemblyParts): string | null {
  const pieces = parts.reduce((total, { quantity }) => total + quantity, 0);
  if (parts.every(({ role }) => role === "slab")) {
    if (pieces !== 1) return `exactly one slab part (the design has ${pieces})`;
    return joints.length === 0 ? null : "no glue joints for a one-piece slab";
  }
  if (parts.some(({ role }) => role === "slab")) {
    return "either one slab or a set of strips (the design mixes them)";
  }
  if (pieces < 2) return "at least 2 strips in a glue-up (the design has 1)";
  const glued = new Set(joints[0]?.partIds);
  return joints.length === 1 && parts.every(({ id }) => glued.has(id))
    ? null
    : "one edge-glue joint that lists every strip";
}

/** Each part size next to the slab size it has to match. Strips match the depth together. */
function dimensionsToMatch({ slab, parts }: SlabAssemblyInput["design"]): Dimension[] {
  const widthIn = parts.reduce((total, part) => total + part.widthIn * part.quantity, 0);
  return [
    ...parts.flatMap((part) => [
      { name: `length of ${part.id}`, valueIn: part.lengthIn, targetIn: slab.lengthIn },
      { name: `thickness of ${part.id}`, valueIn: part.thicknessIn, targetIn: slab.thicknessIn },
    ]),
    { name: "total width of the parts", valueIn: widthIn, targetIn: slab.depthIn },
  ];
}

const mismatchIn = ({ valueIn, targetIn }: Dimension): number =>
  roundLengthIn(Math.abs(valueIn - targetIn));

/**
 * The size mismatch is the only part of this check with a number, so it is the
 * only thing that can give `fail`. The other rules say what the formulas need
 * in order to apply, and breaking one gives `cannot_verify`, which also blocks
 * approval. A size that is wrong as well still fails.
 */
export function checkSlabAssembly({ design, tools, constants }: SlabAssemblyInput): CheckResult {
  const { slab, parts } = design;
  const limitIn = constants.slabAssemblyToleranceIn.value;
  const description: Description = {
    id: "slab_assembly",
    label: "Parts make up the slab",
    formula: `largest difference between the parts and the slab <= ${limitIn} in. Strips must each match the slab's length and thickness, and their widths must add up to its depth`,
    assumptions: [
      "A glued-up slab is treated as one solid piece. The strength of the glue joints is not checked.",
      "Strips are glued at the width listed, with nothing planed off their edges.",
      constants.slabAssemblyToleranceIn.note,
    ],
  };

  const inputs: NamedNumber[] = [
    { name: "Slab length (L)", value: slab.lengthIn, unit: "in" },
    { name: "Slab depth (b)", value: slab.depthIn, unit: "in" },
    { name: "Slab thickness (t)", value: slab.thicknessIn, unit: "in" },
    ...parts.flatMap((part) => [
      { name: `Length of ${part.id}`, value: part.lengthIn, unit: "in" },
      { name: `Width of ${part.id}`, value: part.widthIn, unit: "in" },
      { name: `Thickness of ${part.id}`, value: part.thicknessIn, unit: "in" },
      { name: `Quantity of ${part.id}`, value: part.quantity, unit: "" },
    ]),
    constantInput("Largest size difference allowed", constants.slabAssemblyToleranceIn, "in"),
  ];

  const missing = parts
    .filter(({ grain }) => grain !== "along_length")
    .map(({ id }) => `grain along the length of ${id} (it runs across, and the formulas assume along)`);
  const isGlueUp = parts.some(({ role }) => role === "strip");
  if (isGlueUp && !tools.includes("clamps")) missing.push("clamps, which a glue-up needs");

  // Without a valid structure there is no slab to measure the parts against.
  const problem = structureProblem(design);
  if (problem) return cannotVerify(description, [problem, ...missing], inputs);

  const dimensions = dimensionsToMatch(design);
  const worstIn = Math.max(...dimensions.map(mismatchIn));
  if (missing.length > 0 && worstIn <= limitIn) return cannotVerify(description, missing, inputs);

  const changes = dimensions
    .filter((dimension) => mismatchIn(dimension) > limitIn)
    .map(
      ({ name, valueIn, targetIn }) =>
        `the ${name} is ${roundLengthIn(valueIn)} in but the slab needs ${targetIn} in`,
    );
  const alsoNeeded = missing.length > 0 ? ` Also needed: ${missing.join("; ")}.` : "";
  return compare(description, {
    actual: worstIn,
    limit: limitIn,
    unit: "in",
    inputs,
    information: [],
    suggestion: `Make the parts match the slab: ${changes.join("; ")}.${alsoNeeded}`,
  });
}
