/**
 * Beam statics shared by the structural checks. Formulas are in docs/plan.md.
 * Inches and pounds throughout. A sagging moment is positive and a moment over
 * a support (hogging) is negative.
 */

const IN3_PER_FT3 = 12 ** 3;

export interface SlabSize {
  lengthIn: number;
  depthIn: number;
  thicknessIn: number;
}

export interface RodPosition {
  id: string;
  /** From the shelf's left end. */
  xIn: number;
}

export interface Span {
  left: RodPosition;
  right: RodPosition;
  lengthIn: number;
}

export interface Overhang {
  side: "left" | "right";
  /** The end rod the slab overhangs. */
  rod: RodPosition;
  lengthIn: number;
  neighborSpanIn: number;
}

export interface BeamLayout {
  /** Left to right. */
  rods: RodPosition[];
  /** One fewer than the rods, left to right. */
  spans: Span[];
  /** Always both ends. The length is 0 when the end rod is at the shelf end. */
  overhangs: [left: Overhang, right: Overhang];
}

export interface Support extends RodPosition {
  momentLbIn: number;
  /** Negative means the slab lifts off this rod, which a much longer span next to it can cause. */
  reactionLb: number;
}

/** Specific gravity is oven-dry weight over volume at 12% moisture, so the factor adds the water. */
export function selfWeightLb(
  slab: SlabSize,
  specificGravity: number,
  waterDensityLbPerFt3: number,
  moistureWeightFactor: number,
): number {
  const volumeFt3 = (slab.lengthIn * slab.depthIn * slab.thicknessIn) / IN3_PER_FT3;
  return volumeFt3 * specificGravity * waterDensityLbPerFt3 * moistureWeightFactor;
}

export function lineLoadLbPerIn(userLoadLb: number, slabWeightLb: number, lengthIn: number): number {
  return (userLoadLb + slabWeightLb) / lengthIn;
}

/** I = b t^3 / 12, for a solid rectangular section. */
export function momentOfInertiaIn4(depthIn: number, thicknessIn: number): number {
  return (depthIn * thicknessIn ** 3) / 12;
}

/**
 * Spans and overhangs for rods given in any order. Null when there are fewer
 * than 2 rods or two share a position, since neither makes a solvable beam.
 */
export function beamLayout(lengthIn: number, rodPositions: readonly RodPosition[]): BeamLayout | null {
  const rods = rodPositions
    .map(({ id, xIn }) => ({ id, xIn }))
    .sort((a, b) => a.xIn - b.xIn);
  const spans = rods.slice(1).map((right, i): Span => {
    const left = rods[i]!;
    return { left, right, lengthIn: right.xIn - left.xIn };
  });

  const firstSpan = spans[0];
  const lastSpan = spans.at(-1);
  if (!firstSpan || !lastSpan || spans.some((span) => span.lengthIn <= 0)) return null;

  return {
    rods,
    spans,
    overhangs: [
      {
        side: "left",
        rod: firstSpan.left,
        lengthIn: firstSpan.left.xIn,
        neighborSpanIn: firstSpan.lengthIn,
      },
      {
        side: "right",
        rod: lastSpan.right,
        lengthIn: lengthIn - lastSpan.right.xIn,
        neighborSpanIn: lastSpan.lengthIn,
      },
    ],
  };
}

/**
 * Moment and reaction at every rod for an even line load w, treating the rods
 * as level supports that don't give.
 *
 * The end moments follow from the overhangs: M = -w a^2 / 2. Each inner support
 * gives one three-moment equation, where S and T are the spans on its left and
 * right:
 *
 *   S M[i-1] + 2 (S + T) M[i] + T M[i+1] = -w (S^3 + T^3) / 4
 */
export function solveContinuousBeam(layout: BeamLayout, wLbPerIn: number): Support[] {
  const { rods, overhangs } = layout;
  const spans = layout.spans.map((span) => span.lengthIn);
  const [leftOverhang, rightOverhang] = overhangs;

  const moments = rods.map(() => 0);
  const last = rods.length - 1;
  moments[0] = (-wLbPerIn * leftOverhang.lengthIn ** 2) / 2;
  moments[last] = (-wLbPerIn * rightOverhang.lengthIn ** 2) / 2;

  // The equations are tridiagonal. The forward pass rewrites each one as
  // M[i] = constant[i] - ratio[i] * M[i+1], and the backward pass fills in M.
  // The divisor can't be zero, because 2 (S + T) always outweighs S + T.
  const constant = [moments[0]];
  const ratio = [0];
  for (let i = 1; i < last; i++) {
    const s = spans[i - 1]!;
    const t = spans[i]!;
    const divisor = 2 * (s + t) - s * ratio[i - 1]!;
    constant.push(((-wLbPerIn * (s ** 3 + t ** 3)) / 4 - s * constant[i - 1]!) / divisor);
    ratio.push(t / divisor);
  }
  for (let i = last - 1; i > 0; i--) {
    moments[i] = constant[i]! - ratio[i]! * moments[i + 1]!;
  }

  // Each span shares its load equally between its two rods, then shifts some
  // toward the end with the larger hogging moment.
  const reactions = rods.map(() => 0);
  reactions[0]! += wLbPerIn * leftOverhang.lengthIn;
  reactions[last]! += wLbPerIn * rightOverhang.lengthIn;
  spans.forEach((span, i) => {
    const shift = (moments[i + 1]! - moments[i]!) / span;
    reactions[i]! += (wLbPerIn * span) / 2 + shift;
    reactions[i + 1]! += (wLbPerIn * span) / 2 - shift;
  });

  return rods.map((rod, i) => ({ ...rod, momentLbIn: moments[i]!, reactionLb: reactions[i]! }));
}

export interface RodLoad {
  rod: RodPosition;
  reactionLb: number;
  tributaryLb: number;
  /** The larger of the two, ignoring direction. */
  loadLb: number;
}

/**
 * Load on every rod, left to right, worked out two ways. The tributary share is
 * the load on the slab nearest to the rod: half of each neighboring span, plus
 * the whole overhang at an end rod.
 */
export function rodLoads(layout: BeamLayout, wLbPerIn: number): RodLoad[] {
  const { rods, spans, overhangs } = layout;
  const [left, right] = overhangs;
  return solveContinuousBeam(layout, wLbPerIn).map(({ reactionLb }, i) => {
    const toLeft = i === 0 ? left.lengthIn : spans[i - 1]!.lengthIn / 2;
    const toRight = i === rods.length - 1 ? right.lengthIn : spans[i]!.lengthIn / 2;
    const tributaryLb = wLbPerIn * (toLeft + toRight);
    return {
      rod: rods[i]!,
      reactionLb,
      tributaryLb,
      loadLb: Math.max(Math.abs(reactionLb), tributaryLb),
    };
  });
}

/**
 * Upward forces smaller than this share of the total load count as zero. It only
 * absorbs floating-point noise, which is thousands of times smaller, so that a
 * rod carrying exactly nothing isn't reported as pushed up.
 */
const UPLIFT_NOISE = 1e-9;

/** Rods the slab pushes upward, left to right, and how hard. */
export function pushedUpRods(
  layout: BeamLayout,
  wLbPerIn: number,
): { id: string; upwardLb: number }[] {
  const supports = solveContinuousBeam(layout, wLbPerIn);
  const totalLb = supports.reduce((total, { reactionLb }) => total + reactionLb, 0);
  return supports
    .filter(({ reactionLb }) => reactionLb < -UPLIFT_NOISE * totalLb)
    .map(({ id, reactionLb }) => ({ id, upwardLb: -reactionLb }));
}

export interface EndMovement {
  overhang: Overhang;
  /** Moment at the end rod (M0). */
  endMomentLbIn: number;
  /** Moment at the next rod in (M1). */
  nextMomentLbIn: number;
  /** From the whole beam. Negative means the end rises, which a long span next to it can cause. */
  fullBeamIn: number;
  /** From the load on this overhang alone: w a^3 (4S + 3a) / (24 E I). */
  overhangOnlyIn: number;
}

/**
 * How far each shelf end moves, downward positive, with an even load over the
 * whole shelf.
 *
 * Going inward from the end rod, the moment in the span next to it is
 * M(z) = M0 (1 - z/S) + M1 z/S + w z (S - z) / 2. Integrating E I y'' = -M twice,
 * with y = 0 at both rods, gives the slope at the end rod:
 *
 *   y'(0) = (M0 S / 3 + M1 S / 6 + w S^3 / 24) / (E I)
 *
 * The overhang continues that slope outward, so its end moves by -a y'(0), plus
 * its own bending as a cantilever, w a^4 / (8 E I).
 */
export function endMovements(
  layout: BeamLayout,
  wLbPerIn: number,
  stiffnessLbIn2: number,
): [left: EndMovement, right: EndMovement] {
  const supports = solveContinuousBeam(layout, wLbPerIn);
  const at = (overhang: Overhang, end: Support, next: Support): EndMovement => {
    const { lengthIn: a, neighborSpanIn: s } = overhang;
    const [m0, m1] = [end.momentLbIn, next.momentLbIn];
    const turn = -(m0 * s) / 3 - (m1 * s) / 6 - (wLbPerIn * s ** 3) / 24;
    return {
      overhang,
      endMomentLbIn: m0,
      nextMomentLbIn: m1,
      fullBeamIn: ((wLbPerIn * a ** 4) / 8 + a * turn) / stiffnessLbIn2,
      overhangOnlyIn: (wLbPerIn * a ** 3 * (4 * s + 3 * a)) / (24 * stiffnessLbIn2),
    };
  };
  const [left, right] = layout.overhangs;
  return [
    at(left, supports[0]!, supports[1]!),
    at(right, supports.at(-1)!, supports.at(-2)!),
  ];
}
