import type {
  CheckResult,
  Design,
  InputSource,
  Load,
  LumberDefaults,
  StructuralConstants,
  WoodMaterial,
} from "../schema";
import {
  beamLayout,
  lineLoadLbPerIn,
  momentOfInertiaIn4,
  selfWeightLb,
  type BeamLayout,
} from "./statics";

/** What the slab checks read. Code looks up the wood data by ID and passes it in. */
export interface SlabCheckInput {
  design: Pick<Design, "slab" | "parts" | "mountingPoints">;
  load: Load;
  materials: readonly WoodMaterial[];
  constants: StructuralConstants;
}

export type NamedNumber = CheckResult["inputs"][number];
export type Description = Pick<CheckResult, "id" | "label" | "formula" | "assumptions">;

/** For a value taken straight from the brief. */
export const fromBrief: InputSource = { kind: "user", note: "From your brief" };

/** Shows a constant with its basis, so a judgment call is never shown as a published limit. */
export function constantInput(
  name: string,
  constant: StructuralConstants[keyof StructuralConstants] | LumberDefaults["kerfIn"],
  unit: string,
): NamedNumber {
  const source: InputSource =
    constant.basis === "sourced"
      ? constant.source
      : { kind: constant.basis, note: constant.note };
  return { name, value: constant.value, unit, source };
}

/** The wood properties a check can ask for, with the name shown when one is missing. */
const woodProperties = {
  specificGravity: { name: "Specific gravity", unit: "" },
  modulusOfElasticityPsi: { name: "Modulus of elasticity (E)", unit: "psi" },
  modulusOfRupturePsi: { name: "Modulus of rupture", unit: "psi" },
  tensionPerpendicularPsi: { name: "Tension strength perpendicular to grain", unit: "psi" },
} as const;
export type WoodProperty = keyof typeof woodProperties;

export const slabAssumptions = [
  "The load is spread evenly along the shelf and centered front to back.",
  "The slab is one solid piece of wood with the grain along its length. The slab assembly check covers this.",
  "Wood is clear, straight-grained and at 12% moisture. Knots reduce real strength.",
  "The rods are level supports that don't give, and the wood removed for rod holes is ignored.",
];

export interface SlabStatics<P extends WoodProperty> {
  wood: Record<P, number>;
  layout: BeamLayout;
  wLbPerIn: number;
  inertiaIn4: number;
  inputs: NamedNumber[];
}

type Prepared<P extends WoodProperty> =
  | { ok: true; statics: SlabStatics<P> }
  | { ok: false; missing: string[]; inputs: NamedNumber[] };

const loadSource = ({ basis }: Load): InputSource =>
  basis === "user_stated"
    ? fromBrief
    : { kind: "user", note: "A total you chose from a typical range, in your brief" };

/**
 * Looks up what a slab check needs, or lists everything that is missing. Every
 * check needs the specific gravity, for the slab's own weight.
 */
export function prepareSlab<P extends WoodProperty>(
  { design, load, materials, constants }: SlabCheckInput,
  property: P,
): Prepared<P | "specificGravity"> {
  const { slab, mountingPoints } = design;
  const missing: string[] = [];
  const inputs: NamedNumber[] = [
    { name: "Slab length (L)", value: slab.lengthIn, unit: "in" },
    { name: "Slab depth (b)", value: slab.depthIn, unit: "in" },
    { name: "Slab thickness (t)", value: slab.thicknessIn, unit: "in" },
    { name: "User load", value: load.totalLb, unit: "lb", source: loadSource(load) },
  ];

  const wood: Partial<Record<WoodProperty, number>> = {};
  const materialIds = [...new Set(design.parts.map((part) => part.materialId))];
  const material = materials.find(({ id }) => id === materialIds[0]);
  if (materialIds.length !== 1) {
    missing.push(`one wood species for the whole slab (its parts use ${materialIds.join(", ")})`);
  } else if (!material) {
    missing.push(`wood data for material '${materialIds[0]}'`);
  } else {
    for (const key of new Set<WoodProperty>(["specificGravity", property])) {
      const { name, unit } = woodProperties[key];
      const found = material[key];
      if (!found) {
        missing.push(`${name.toLowerCase()} for ${material.name}`);
      } else {
        const { value, source } = found;
        wood[key] = value;
        inputs.push({ name: `${name}, ${material.name}`, value, unit, source });
      }
    }
  }

  const layout = beamLayout(slab.lengthIn, mountingPoints);
  if (mountingPoints.length < 2) {
    missing.push(`at least 2 rods (the design has ${mountingPoints.length})`);
  } else if (!layout) {
    missing.push("a different position for every rod (two or more rods share one)");
  }

  if (missing.length > 0 || !layout) return { ok: false, missing, inputs };

  const found = wood as Record<P | "specificGravity", number>;
  const waterDensity = constants.waterDensityLbPerFt3.value;
  const moistureFactor = constants.moistureWeightFactor.value;
  const weightLb = selfWeightLb(slab, found.specificGravity, waterDensity, moistureFactor);
  const wLbPerIn = lineLoadLbPerIn(load.totalLb, weightLb, slab.lengthIn);
  const inertiaIn4 = momentOfInertiaIn4(slab.depthIn, slab.thicknessIn);
  inputs.push(
    constantInput("Water density", constants.waterDensityLbPerFt3, "lb/ft^3"),
    constantInput("Moisture weight factor", constants.moistureWeightFactor, ""),
    { name: "Slab self-weight", value: weightLb, unit: "lb" },
    { name: "Line load (w)", value: wLbPerIn, unit: "lb/in" },
  );
  return { ok: true, statics: { wood: found, layout, wLbPerIn, inertiaIn4, inputs } };
}

/** The allowed sag over a length, from a limit given in inches per foot. */
export function sagLimitIn(overLengthIn: number, constants: StructuralConstants): number {
  return (constants.sagLimitInPerFt.value * overLengthIn) / 12;
}

/** Shortens a number for a sentence. The result itself keeps full precision. */
export const inches = (value: number): string => `${Number(value.toFixed(2))} in`;

export function cannotVerify(
  description: Description,
  missing: string[],
  inputs: NamedNumber[],
): CheckResult {
  return {
    ...description,
    status: "cannot_verify",
    missing,
    inputs: inputs.filter(({ value }) => Number.isFinite(value)),
  };
}

/** Compares actual with limit. Every check passes when actual <= limit. */
export function compare(
  description: Description,
  result: {
    actual: number;
    limit: number;
    unit: string;
    inputs: NamedNumber[];
    information: NamedNumber[];
    /** Used only if the check fails. */
    suggestion: string;
  },
): CheckResult {
  const { suggestion, ...measured } = result;
  const { actual, limit, inputs, information } = measured;

  // The schema allows any positive size, so absurd ones can overflow. An
  // overflow is not a result, and must not turn into a pass or an exception.
  const numbers = [actual, limit, ...[...inputs, ...information].map(({ value }) => value)];
  if (!numbers.every(Number.isFinite)) {
    return cannotVerify(description, ["dimensions and loads within a range that can be calculated"], inputs);
  }

  return actual <= limit
    ? { ...description, ...measured, status: "pass" }
    : { ...description, ...measured, status: "fail", suggestion };
}
