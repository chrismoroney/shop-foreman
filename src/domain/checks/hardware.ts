import type { Design, Hardware, RatingBasis } from "../schema";
import {
  prepareSlab,
  slabAssumptions,
  type NamedNumber,
  type SlabCheckInput,
  type SlabStatics,
  type WoodProperty,
} from "./shared";
import { pushedUpRods, rodLoads, type RodLoad } from "./statics";

/** What the rod checks read. Code looks up the hardware by ID and passes it in. */
export interface RodCheckInput extends SlabCheckInput {
  hardware: readonly Hardware[];
}

export const rodAssumptions = [
  ...slabAssumptions,
  "Rods are rigidly fixed at the wall.",
  "Every rod uses the same hardware, installed as its maker specifies, into solid studs.",
];

export const ratingAssumptions = [
  ...rodAssumptions,
  "A rating for a bracket or a pair is shared equally by its rods.",
  "A rating is used only for shelves up to the depth it was stated for, and is never extrapolated.",
];

export const upliftAssumption =
  "A rating covers weight pressing down. If the slab pushes any rod upward, this check can't pass.";

/** The values a check read from the hardware, or the names of the ones it couldn't. */
export type Reading<V> =
  | { ok: true; values: V; inputs: NamedNumber[] }
  | { ok: false; missing: string[]; inputs: NamedNumber[] };

/** v1 supports one kind of hardware per design, and it has to be known. */
export function findHardware({
  design,
  hardware,
}: {
  design: Pick<Design, "mountingPoints">;
  hardware: readonly Hardware[];
}): Reading<Hardware> {
  const ids = [...new Set(design.mountingPoints.map(({ hardwareId }) => hardwareId))];
  if (ids.length !== 1) {
    const missing = [`the same hardware for every rod (the design uses ${ids.join(", ")})`];
    return { ok: false, missing, inputs: [] };
  }
  const found = hardware.find(({ id }) => id === ids[0]);
  return found
    ? { ok: true, values: found, inputs: [] }
    : { ok: false, missing: [`hardware data for '${ids[0]}'`], inputs: [] };
}

export function readRodDiameter({ name, rodDiameterIn }: Hardware): Reading<number> {
  if (!rodDiameterIn) return { ok: false, missing: [`rod diameter of ${name}`], inputs: [] };
  const { value, source } = rodDiameterIn;
  const inputs = [{ name: "Rod diameter (D)", value, unit: "in", source }];
  return { ok: true, values: value, inputs };
}

/** Spelled out, because a maker's "rod length" may include the part inside the wall. */
const measuredInsideShelf =
  "measured from the shelf's back edge and not counting any part inside the wall";
export const rodLengthName = `Rod length inside the shelf (r), ${measuredInsideShelf}`;

export function readRodLength({ name, rodLengthInsideShelfIn }: Hardware): Reading<number> {
  if (!rodLengthInsideShelfIn) {
    const missing = [`rod length inside the shelf of ${name}, ${measuredInsideShelf}`];
    return { ok: false, missing, inputs: [] };
  }
  const { value, source } = rodLengthInsideShelfIn;
  const inputs = [{ name: rodLengthName, value, unit: "in", source }];
  return { ok: true, values: value, inputs };
}

/** How many rods share a rating, assumed equally. This is what converts it to one rod. */
export function readSharing(
  { name, rodsPerBracket }: Hardware,
  basis: RatingBasis | null,
  ratingName: "load rating" | "rated moment",
): Reading<number> {
  if (basis === null) {
    const missing = [`what the ${ratingName} of ${name} applies to (a rod, a bracket or a pair)`];
    return { ok: false, missing, inputs: [] };
  }
  if (basis !== "per_rod" && rodsPerBracket === null) {
    return { ok: false, missing: [`number of rods per bracket of ${name}`], inputs: [] };
  }
  const value = basis === "per_rod" ? 1 : rodsPerBracket! * (basis === "per_pair" ? 2 : 1);
  return {
    ok: true,
    values: value,
    inputs: [{ name: `Rods sharing the ${ratingName}`, value, unit: "" }],
  };
}

/**
 * The load rating converted to one rod, for a shelf of the given depth. It
 * can't be used if the shelf is deeper than the rating was stated for.
 */
export function readRating(
  hardware: Hardware,
  shelfDepthIn: number,
): Reading<{ perRodLb: number; ratedDepthIn: number }> {
  const { name } = hardware;
  const rating = hardware.loadRatingLb;
  const ratedDepth = hardware.ratedDepthIn;
  const missing: string[] = [];
  const inputs: NamedNumber[] = [];

  if (!rating) missing.push(`load rating of ${name}`);
  else {
    const { value, source } = rating;
    inputs.push({ name: "Load rating as stated", value, unit: "lb", source });
  }

  const sharing = readSharing(hardware, hardware.ratingBasis, "load rating");
  inputs.push(...sharing.inputs);
  if (!sharing.ok) missing.push(...sharing.missing);

  if (!ratedDepth) {
    missing.push(`shelf depth that the load rating of ${name} was stated for`);
  } else {
    const { value, source } = ratedDepth;
    inputs.push({ name: "Rated shelf depth", value, unit: "in", source });
    // Not rounded, so that a shelf just past the rated depth reads correctly.
    if (shelfDepthIn > value) {
      missing.push(
        `load rating of ${name} for a ${shelfDepthIn} in deep shelf (it is rated only up to ${value} in)`,
      );
    }
  }

  if (missing.length > 0 || !rating || !sharing.ok || !ratedDepth) {
    return { ok: false, missing, inputs };
  }
  const perRodLb = rating.value / sharing.values;
  inputs.push({ name: "Rating per rod", value: perRodLb, unit: "lb" });
  return { ok: true, values: { perRodLb, ratedDepthIn: ratedDepth.value }, inputs };
}

/** Combines the slab statics with the hardware values, listing everything missing from either. */
export function prepareRods<P extends WoodProperty, V>(
  input: RodCheckInput,
  property: P,
  read: (hardware: Hardware) => Reading<V>,
): Reading<{ statics: SlabStatics<P | "specificGravity">; hardware: V }> {
  const slab = prepareSlab(input, property);
  const found = findHardware(input);
  const reading = found.ok ? read(found.values) : found;

  const inputs = [...(slab.ok ? slab.statics.inputs : slab.inputs), ...reading.inputs];
  if (slab.ok && reading.ok) {
    return { ok: true, values: { statics: slab.statics, hardware: reading.values }, inputs };
  }
  const missing = [...(slab.ok ? [] : slab.missing), ...(reading.ok ? [] : reading.missing)];
  return { ok: false, missing, inputs };
}

/**
 * Rods that the slab pushes upward. Every rating here is for weight pressing
 * down, so neither mount check can pass while there are any.
 */
export function findUplift(input: RodCheckInput): { missing: string[]; information: NamedNumber[] } {
  const slab = prepareSlab(input, "specificGravity");
  const pushedUp = slab.ok ? pushedUpRods(slab.statics.layout, slab.statics.wLbPerIn) : [];
  if (pushedUp.length === 0) return { missing: [], information: [] };
  const rods = pushedUp.map(({ id, upwardLb }) => `${id} (${Number(upwardLb.toPrecision(3))} lb)`);
  return {
    missing: [
      `a rating for upward force on ${rods.join(" and ")}. A load rating may not cover upward force, and spacing the rods more evenly avoids it`,
    ],
    information: pushedUp.map(({ id, upwardLb }) => ({
      name: `Upward push on ${id}, which a load rating may not cover`,
      value: upwardLb,
      unit: "lb",
    })),
  };
}

/** The most heavily loaded rod, and the numbers that show how it was chosen. */
export function worstRod({
  layout,
  wLbPerIn,
}: Pick<SlabStatics<never>, "layout" | "wLbPerIn">): {
  worst: RodLoad;
  loads: RodLoad[];
  inputs: NamedNumber[];
} {
  const loads = rodLoads(layout, wLbPerIn);
  // Math.max keeps a NaN, so an overflow on any rod reaches the result.
  const loadLb = Math.max(...loads.map((load) => load.loadLb));
  const worst = { ...(loads.find((load) => load.loadLb === loadLb) ?? loads[0]!), loadLb };
  return {
    worst,
    loads,
    inputs: [
      {
        name: `Continuous-beam reaction at ${worst.rod.id}`,
        value: worst.reactionLb,
        unit: "lb",
      },
      { name: `Tributary share of ${worst.rod.id}`, value: worst.tributaryLb, unit: "lb" },
      { name: "Worst load on one rod (R)", value: loadLb, unit: "lb" },
    ],
  };
}
