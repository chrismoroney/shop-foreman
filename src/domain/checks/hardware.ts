import type { Hardware } from "../schema";
import {
  prepareSlab,
  slabAssumptions,
  type NamedNumber,
  type SlabCheckInput,
  type SlabStatics,
  type WoodProperty,
} from "./shared";
import { rodLoads, type RodLoad } from "./statics";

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

/** The values a check read from the hardware, or the names of the ones it couldn't. */
export type Reading<V> =
  | { ok: true; values: V; inputs: NamedNumber[] }
  | { ok: false; missing: string[]; inputs: NamedNumber[] };

/** v1 supports one kind of hardware per design, and it has to be known. */
export function findHardware({
  design,
  hardware,
}: Pick<RodCheckInput, "design" | "hardware">): Reading<Hardware> {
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
  const { value } = rodDiameterIn;
  return { ok: true, values: value, inputs: [{ name: "Rod diameter (D)", value, unit: "in" }] };
}

export function readRodLength({ name, rodLengthIn }: Hardware): Reading<number> {
  if (!rodLengthIn) return { ok: false, missing: [`rod length of ${name}`], inputs: [] };
  const { value } = rodLengthIn;
  return { ok: true, values: value, inputs: [{ name: "Rod length (r)", value, unit: "in" }] };
}

/**
 * The load rating converted to one rod, for a shelf of the given depth. It
 * can't be used if the shelf is deeper than the rating was stated for.
 */
export function readRating(
  hardware: Hardware,
  shelfDepthIn: number,
): Reading<{ perRodLb: number; ratedDepthIn: number }> {
  const { name, ratingBasis } = hardware;
  const rating = hardware.loadRatingLb?.value;
  const ratedDepthIn = hardware.ratedDepthIn?.value;
  const missing: string[] = [];
  const inputs: NamedNumber[] = [];

  if (rating === undefined) missing.push(`load rating of ${name}`);
  else inputs.push({ name: "Load rating as stated", value: rating, unit: "lb" });

  let sharedByRods: number | null = null;
  if (ratingBasis === null) {
    missing.push(`what the load rating of ${name} applies to (a rod, a bracket or a pair)`);
  } else if (ratingBasis === "per_rod") {
    sharedByRods = 1;
  } else if (hardware.rodsPerBracket === null) {
    missing.push(`number of rods per bracket of ${name}`);
  } else {
    sharedByRods = hardware.rodsPerBracket * (ratingBasis === "per_pair" ? 2 : 1);
  }
  if (sharedByRods !== null) {
    inputs.push({ name: "Rods sharing the load rating", value: sharedByRods, unit: "" });
  }

  if (ratedDepthIn === undefined) {
    missing.push(`shelf depth that the load rating of ${name} was stated for`);
  } else {
    inputs.push({ name: "Rated shelf depth", value: ratedDepthIn, unit: "in" });
    // Not rounded, so that a shelf just past the rated depth reads correctly.
    if (shelfDepthIn > ratedDepthIn) {
      missing.push(
        `load rating of ${name} for a ${shelfDepthIn} in deep shelf (it is rated only up to ${ratedDepthIn} in)`,
      );
    }
  }

  if (
    missing.length > 0 ||
    rating === undefined ||
    sharedByRods === null ||
    ratedDepthIn === undefined
  ) {
    return { ok: false, missing, inputs };
  }
  const perRodLb = rating / sharedByRods;
  inputs.push({ name: "Rating per rod", value: perRodLb, unit: "lb" });
  return { ok: true, values: { perRodLb, ratedDepthIn }, inputs };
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
