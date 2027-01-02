import { rodLoads } from "./checks";
import { prepareSlab } from "./checks/shared";
import { packParts } from "./cutlist";
import { roundLengthIn } from "./length";
import type { ReviewInput } from "./run-checks";
import type { CheckId, CheckResult } from "./schema";

/** The parts and rods that a failed check is about. Both are empty if it isn't about any. */
export interface Involved {
  partIds: string[];
  rodIds: string[];
}

export type FailedCheck = Extract<CheckResult, { status: "fail" }>;

const allParts = ({ design }: ReviewInput): string[] => design.parts.map(({ id }) => id);
const allRods = ({ design }: ReviewInput): string[] => design.mountingPoints.map(({ id }) => id);

/**
 * Rods over the limit, for the checks whose actual value is proportional to the
 * load on the worst rod. Each other rod then has its load's share of that value.
 */
function overloadedRods(review: ReviewInput, { actual, limit }: FailedCheck): string[] {
  const slab = prepareSlab({ ...review, load: review.brief.load }, "specificGravity");
  if (!slab.ok) return allRods(review);
  const loads = rodLoads(slab.statics.layout, slab.statics.wLbPerIn);
  const worstLb = Math.max(...loads.map(({ loadLb }) => loadLb));
  return loads
    .filter(({ loadLb }) => actual * (loadLb / worstLb) > limit)
    .map(({ rod }) => rod.id);
}

const wholeSlab = (review: ReviewInput): Involved => ({ partIds: allParts(review), rodIds: [] });
const overloaded = (review: ReviewInput, result: FailedCheck): Involved => ({
  partIds: [],
  rodIds: overloadedRods(review, result),
});

/** Keyed by ID, so a new check doesn't compile until someone decides what it is about. */
const involvedBy: Record<CheckId, (review: ReviewInput, result: FailedCheck) => Involved> = {
  matches_request: (review) => {
    const { design, brief, constants } = review;
    const differs = (a: number, b: number) =>
      roundLengthIn(Math.abs(a - b)) > constants.slabAssemblyToleranceIn.value;
    const wrongSize =
      differs(design.slab.lengthIn, brief.lengthIn) || differs(design.slab.depthIn, brief.depthIn);
    const otherRods = design.mountingPoints.filter(
      ({ hardwareId }) => brief.hardwareId !== null && hardwareId !== brief.hardwareId,
    );
    return { partIds: wrongSize ? allParts(review) : [], rodIds: otherRods.map(({ id }) => id) };
  },
  slab_assembly: (review, { limit }) => {
    const { slab, parts } = review.design;
    const differs = (a: number, b: number) => roundLengthIn(Math.abs(a - b)) > limit;
    const widthIn = parts.reduce((total, part) => total + part.widthIn * part.quantity, 0);
    // The widths only match the depth together, so a wrong total is about every part.
    if (differs(widthIn, slab.depthIn)) return wholeSlab(review);
    const wrong = parts.filter(
      (part) =>
        differs(part.lengthIn, slab.lengthIn) || differs(part.thicknessIn, slab.thicknessIn),
    );
    return { partIds: wrong.map(({ id }) => id), rodIds: [] };
  },
  sag: wholeSlab,
  overhang_sag: wholeSlab,
  wood_bending: wholeSlab,
  rod_fit: (review) => ({ partIds: [], rodIds: allRods(review) }),
  front_droop: overloaded,
  // The wood past the tips is what bends, and how far the rods reach decides how much.
  rod_tip_bending: (review) => ({ partIds: allParts(review), rodIds: allRods(review) }),
  mount_load: overloaded,
  mount_moment: overloaded,
  stud_alignment: ({ design, brief }, { limit }) => {
    const studs = brief.studPositionsIn ?? [];
    const off = design.mountingPoints.filter(({ xIn }) =>
      studs.every((studIn) => roundLengthIn(Math.abs(xIn - studIn)) > limit),
    );
    return { partIds: [], rodIds: off.map(({ id }) => id) };
  },
  stock_fit: ({ design, brief, stock, lumberDefaults }) => {
    const { unfit } = packParts({
      parts: design.parts,
      stock,
      kerfIn: lumberDefaults.kerfIn.value,
      tools: brief.tools,
    });
    return { partIds: [...new Set(unfit.map(({ partId }) => partId))], rodIds: [] };
  },
  budget: () => ({ partIds: [], rodIds: [] }),
};

/** For showing a failure, never for deciding one: the result it is given already has. */
export const involvedIn = (review: ReviewInput, result: FailedCheck): Involved =>
  involvedBy[result.id](review, result);
