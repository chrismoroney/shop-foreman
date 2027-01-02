import { lumberStock } from "@/data";
import { USER_HARDWARE_ID } from "@/domain/intake";
import type { Design, ProjectBrief } from "@/domain/schema";

interface ReferenceDesign {
  materialId: string;
  stockId: string;
  /** Equal strips glued edge to edge. 1 means a single board. */
  strips: number;
  rodsIn: number[];
}

/** One full-length slab, always as deep as the brief asks. */
export function makeDesign(
  { lengthIn, depthIn, hardwareId }: ProjectBrief,
  { materialId, stockId, strips, rodsIn }: ReferenceDesign,
): Design {
  const stock = lumberStock.find(({ id }) => id === stockId);
  if (!stock) throw new Error(`no stock '${stockId}'`);
  const thicknessIn = stock.actualThicknessIn.value;
  const role = strips === 1 ? "slab" : "strip";
  return {
    revision: 1,
    slab: { lengthIn, depthIn, thicknessIn },
    parts: [
      {
        id: role,
        role,
        materialId,
        stockId,
        lengthIn,
        widthIn: depthIn / strips,
        thicknessIn,
        grain: "along_length",
        quantity: strips,
      },
    ],
    joints: strips === 1 ? [] : [{ id: "glue-up", type: "edge_glue", partIds: [role] }],
    mountingPoints: rodsIn.map((xIn, i) => ({
      id: `rod-${i + 1}`,
      xIn,
      hardwareId: hardwareId ?? USER_HARDWARE_ID,
    })),
    assumptions: [],
    rationale: "Reference design for the evals.",
  };
}

const poplar = "yellow-poplar";
const fir = "douglas-fir-coast";

/**
 * For a case that can be approved, a design that passes. For one that can't be
 * verified, a design where nothing fails, so only the missing data stops it.
 * Never shown to a model.
 */
export const referenceDesigns: Record<string, ReferenceDesign> = {
  "books-48": { materialId: poplar, stockId: "2x12", strips: 1, rodsIn: [8, 24, 40] },
  "mugs-36": { materialId: poplar, stockId: "2x10", strips: 1, rodsIn: [10, 26] },
  "photo-ledge-24": { materialId: poplar, stockId: "1x4", strips: 1, rodsIn: [4, 20] },
  "stand-mixer-30": { materialId: poplar, stockId: "2x8", strips: 2, rodsIn: [7, 23] },
  "garage-96": { materialId: fir, stockId: "2x10", strips: 1, rodsIn: [8, 24, 40, 56, 72, 88] },
  "records-66": { materialId: poplar, stockId: "2x8", strips: 2, rodsIn: [9, 33, 57] },
  "bathroom-23": { materialId: fir, stockId: "2x6", strips: 1, rodsIn: [3.75, 19.75] },
  "alcove-42": { materialId: poplar, stockId: "2x12", strips: 1, rodsIn: [5, 21, 37] },
  "dvds-48": { materialId: poplar, stockId: "2x12", strips: 1, rodsIn: [8, 24, 40] },
  "odd-studs-60": { materialId: fir, stockId: "2x8", strips: 1, rodsIn: [6, 25.5, 54] },
  "per-foot-48": { materialId: fir, stockId: "2x10", strips: 1, rodsIn: [8, 24, 40] },
  "metric-120cm": { materialId: fir, stockId: "2x10", strips: 1, rodsIn: [7, 23, 39] },
  "load-grew": { materialId: fir, stockId: "2x10", strips: 1, rodsIn: [8, 24, 40] },
  "box-or-website": { materialId: fir, stockId: "2x10", strips: 1, rodsIn: [8, 24] },

  "unknown-studs-36": { materialId: fir, stockId: "2x10", strips: 1, rodsIn: [9, 27] },
  "no-bracket-yet": { materialId: fir, stockId: "2x10", strips: 1, rodsIn: [8, 24] },
  "salvaged-rods": { materialId: fir, stockId: "2x8", strips: 1, rodsIn: [5, 21] },
  "unclear-rating": { materialId: fir, stockId: "2x10", strips: 1, rodsIn: [10, 26] },
};
