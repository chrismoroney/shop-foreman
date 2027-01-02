import { countPieces, MAX_PIECES } from "@/domain/cutlist";
import { involvedIn } from "@/domain/involved";
import type { ReviewInput } from "@/domain/run-checks";
import type { CheckResult, Hardware, Part } from "@/domain/schema";
import { formatNumber } from "@/format";

/**
 * Turns a design into shapes, in inches and at true scale. Nothing here needs
 * WebGL, and nothing decides a result.
 *
 * Seen from the room: x runs right from the shelf's left end, y runs up from the
 * middle of the slab, and z runs from the wall toward you. The wall is at z = 0.
 */
export type Point = readonly [x: number, y: number, z: number];
export type Segment = readonly [from: Point, to: Point];

export interface Box {
  center: Point;
  size: Point;
}

export interface Board extends Box {
  partId: string;
  copy: number;
  grain: Part["grain"];
  /** On the top face. Their direction is real, their spacing is only a drawing choice. */
  grainLines: Segment[];
  failed: boolean;
}

export interface Rod {
  id: string;
  /** From the shelf's back edge to the tip. A placeholder if the length is unknown. */
  line: Segment;
  diameterIn: number | null;
  lengthIn: number | null;
  failed: boolean;
}

export interface Label {
  id: string;
  text: string;
  at: Point;
  tone: "plain" | "fail" | "unknown";
}

export interface Failure {
  label: string;
  /** IDs of parts, then rods. Empty if the check isn't about any of them. */
  involves: string[];
}

export interface PreviewScene {
  slab: Box;
  /** True if the parts don't fill the slab exactly, so its outline is worth drawing. */
  showSlabOutline: boolean;
  /** From the back edge to the front. */
  boards: Board[];
  rods: Rod[];
  wall: Box;
  studLines: Segment[];
  dimensionLines: Segment[];
  labels: Label[];
  failures: Failure[];
  /** What the drawing can't show truthfully because data is missing or doesn't fit. */
  warnings: string[];
  /** How to read the drawing. */
  notes: string[];
  /** A length that suits the scene, for gaps and for lines that have no real thickness. */
  unitIn: number;
  /** The corners of a box around everything, for the camera to frame. */
  bounds: { center: Point; corners: Point[] };
}

const inches = (value: number): string => formatNumber(value, "in");

const list = (items: readonly string[]): string =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

function grainLines({ grain }: Part, { center, size }: Box): Segment[] {
  const [cx, cy, cz] = center;
  const [lengthIn, thicknessIn, widthIn] = size;
  // Just above the wood, so that the two surfaces don't flicker.
  const y = cy + thicknessIn / 2 + thicknessIn / 200;
  const acrossIn = grain === "along_length" ? widthIn : lengthIn;
  const count = Math.min(40, Math.max(4, Math.round(acrossIn / 1.25)));
  return Array.from({ length: count }, (_, i): Segment => {
    const offsetIn = ((i + 0.5) / count - 0.5) * acrossIn;
    return grain === "along_length"
      ? [
          [cx - lengthIn / 2, y, cz + offsetIn],
          [cx + lengthIn / 2, y, cz + offsetIn],
        ]
      : [
          [cx + offsetIn, y, cz - widthIn / 2],
          [cx + offsetIn, y, cz + widthIn / 2],
        ];
  });
}

/** Lays the parts side by side from the back edge, in the order the design lists them. */
function layBoards(parts: readonly Part[], failedParts: ReadonlySet<string>): Board[] {
  const boards: Board[] = [];
  let zIn = 0;
  for (const part of parts) {
    for (let copy = 1; copy <= part.quantity && boards.length < MAX_PIECES; copy += 1) {
      const box: Box = {
        center: [part.lengthIn / 2, 0, zIn + part.widthIn / 2],
        size: [part.lengthIn, part.thicknessIn, part.widthIn],
      };
      zIn += part.widthIn;
      boards.push({
        ...box,
        partId: part.id,
        copy,
        grain: part.grain,
        grainLines: grainLines(part, box),
        failed: failedParts.has(part.id),
      });
    }
  }
  return boards;
}

/** Says what is unknown about the rods and how they are drawn instead, once per kind of gap. */
function rodWarnings(rods: readonly Rod[], depthIn: number): string[] {
  const warnings = new Map<string, string[]>();
  for (const { id, diameterIn, lengthIn } of rods) {
    if (diameterIn !== null && lengthIn !== null) continue;
    const diameter =
      diameterIn === null ? "diameter unknown" : `diameter ${inches(diameterIn)}, not drawn to scale`;
    const drawn =
      lengthIn === null
        ? `length unknown. Drawn as a broken line through the full ${inches(depthIn)} depth, which is only a placeholder`
        : `length ${inches(lengthIn)}. Drawn as a broken line of that length`;
    const text = `${diameter}, ${drawn}.`;
    warnings.set(text, [...(warnings.get(text) ?? []), id]);
  }
  return [...warnings].map(([text, ids]) => `${list(ids)}: ${text}`);
}

function boundsOf(points: readonly Point[]): PreviewScene["bounds"] {
  const range = (axis: 0 | 1 | 2): [low: number, high: number] => {
    const values = points.map((point) => point[axis]);
    return [Math.min(...values), Math.max(...values)];
  };
  const [xs, ys, zs] = [range(0), range(1), range(2)];
  return {
    center: [(xs[0] + xs[1]) / 2, (ys[0] + ys[1]) / 2, (zs[0] + zs[1]) / 2],
    corners: xs.flatMap((x) => ys.flatMap((y) => zs.map((z): Point => [x, y, z]))),
  };
}

const rodSize = (hardware: Hardware | undefined) => ({
  diameterIn: hardware?.rodDiameterIn?.value ?? null,
  lengthIn: hardware?.rodLengthInsideShelfIn?.value ?? null,
});

export function buildScene(review: ReviewInput, results: readonly CheckResult[]): PreviewScene {
  const { design, brief, hardware } = review;
  const { lengthIn, depthIn, thicknessIn } = design.slab;

  const failedParts = new Set<string>();
  const failedRods = new Set<string>();
  const failures = results.flatMap((result): Failure[] => {
    if (result.status !== "fail") return [];
    const { partIds, rodIds } = involvedIn(review, result);
    partIds.forEach((id) => failedParts.add(id));
    rodIds.forEach((id) => failedRods.add(id));
    return [{ label: result.label, involves: [...partIds, ...rodIds] }];
  });

  const slab: Box = {
    center: [lengthIn / 2, 0, depthIn / 2],
    size: [lengthIn, thicknessIn, depthIn],
  };
  const boards = layBoards(design.parts, failedParts);
  const rods = design.mountingPoints.map(({ id, xIn, hardwareId }): Rod => {
    const size = rodSize(hardware.find((entry) => entry.id === hardwareId));
    return {
      id,
      ...size,
      line: [
        [xIn, 0, 0],
        [xIn, 0, size.lengthIn ?? depthIn],
      ],
      failed: failedRods.has(id),
    };
  });

  // Parts that don't match the slab can stick out of it, so the scene makes room for them.
  const rightIn = Math.max(lengthIn, ...design.parts.map((part) => part.lengthIn));
  const frontIn = Math.max(depthIn, ...boards.map(({ center, size }) => center[2] + size[2] / 2));
  const halfHeightIn = Math.max(thicknessIn, ...design.parts.map((part) => part.thicknessIn)) / 2;
  const unitIn = Math.max(rightIn, frontIn) / 24;

  const wallTopIn = halfHeightIn + 4.5 * unitIn;
  const wallBottomIn = -halfHeightIn - 2.5 * unitIn;
  const wall: Box = {
    center: [rightIn / 2, (wallTopIn + wallBottomIn) / 2, 0],
    size: [rightIn + 3 * unitIn, wallTopIn - wallBottomIn, 0],
  };
  const studs = brief.studPositionsIn ?? [];
  const studLines = studs.map(
    (xIn): Segment => [
      [xIn, wallBottomIn, unitIn / 50],
      [xIn, wallTopIn, unitIn / 50],
    ],
  );

  // The dimensions are the slab's, drawn just outside the wood.
  const belowIn = -halfHeightIn - 0.5 * unitIn;
  const besideIn = rightIn + 0.75 * unitIn;
  const dimensions: { name: string; valueIn: number; line: Segment }[] = [
    {
      name: "Length",
      valueIn: lengthIn,
      line: [
        [0, belowIn, frontIn + 0.5 * unitIn],
        [lengthIn, belowIn, frontIn + 0.5 * unitIn],
      ],
    },
    {
      name: "Depth",
      valueIn: depthIn,
      line: [
        [besideIn, halfHeightIn, 0],
        [besideIn, halfHeightIn, depthIn],
      ],
    },
    {
      name: "Thickness",
      valueIn: thicknessIn,
      line: [
        [besideIn, -thicknessIn / 2, frontIn + 0.5 * unitIn],
        [besideIn, thicknessIn / 2, frontIn + 0.5 * unitIn],
      ],
    },
  ];
  const middle = ([from, to]: Segment): Point => [
    (from[0] + to[0]) / 2,
    (from[1] + to[1]) / 2,
    (from[2] + to[2]) / 2,
  ];

  const labels: Label[] = [
    ...dimensions.map(({ name, valueIn, line }) => ({
      id: `dimension-${name}`,
      text: `${name} ${inches(valueIn)}`,
      at: middle(line),
      tone: "plain" as const,
    })),
    ...studs.map((xIn, i) => ({
      id: `stud-${i}`,
      text: `Stud ${inches(xIn)}`,
      at: [xIn, wallTopIn, 0] as const,
      tone: "plain" as const,
    })),
    ...rods.map(({ id, diameterIn, lengthIn: rodLengthIn, failed, line }): Label => {
      const unknown = diameterIn === null || rodLengthIn === null;
      const states = [...(failed ? ["fails"] : []), ...(unknown ? ["size unknown"] : [])];
      return {
        id: `rod-${id}`,
        text: states.length > 0 ? `${id}: ${states.join(", ")}` : id,
        at: [line[1][0], halfHeightIn + 1.75 * unitIn, line[1][2] / 2],
        tone: failed ? "fail" : unknown ? "unknown" : "plain",
      };
    }),
    // One plain board needs no name. Copies of a part share one label.
    ...design.parts.flatMap((part): Label[] => {
      const first = boards.find(({ partId }) => partId === part.id);
      if (!first || (boards.length === 1 && !first.failed)) return [];
      const name = part.quantity > 1 ? `${part.id} (${part.quantity} pieces)` : part.id;
      return [
        {
          id: `part-${part.id}`,
          text: first.failed ? `${name}: fails` : name,
          at: [-unitIn, 0, first.center[2] + ((part.quantity - 1) * part.widthIn) / 2],
          tone: first.failed ? "fail" : "plain",
        },
      ];
    }),
  ];

  const widthIn = design.parts.reduce((total, part) => total + part.widthIn * part.quantity, 0);
  const differs = (a: number, b: number) => Math.abs(a - b) > 1e-6;
  const showSlabOutline =
    differs(widthIn, depthIn) ||
    design.parts.some(
      (part) => differs(part.lengthIn, lengthIn) || differs(part.thicknessIn, thicknessIn),
    );
  const pieces = countPieces(design.parts);

  const warnings = [
    ...rodWarnings(rods, depthIn),
    ...(studs.length === 0 ? ["Stud positions are unknown, so no studs are drawn."] : []),
    ...(showSlabOutline
      ? ["The parts don't match the slab's size exactly. The thin outline shows the slab."]
      : []),
    ...(pieces > boards.length
      ? [`Only the first ${boards.length} of ${formatNumber(pieces, "")} pieces are drawn.`]
      : []),
  ];

  const notes = [
    "Lines on top of the wood show the grain direction.",
    ...(boards.length > 1
      ? ["Parts are drawn from the back edge to the front, in the order the design lists them."]
      : []),
    ...(studs.length > 0
      ? ["Each stud is drawn as its center line, because the width of your studs isn't known."]
      : []),
    "The wall is drawn as a flat surface. Its thickness isn't known, and its edges are only where the drawing stops.",
    "Rods are drawn at the middle of the slab's thickness. The hardware maker sets the real height.",
    "Any part of a rod inside the wall isn't drawn, because its length isn't known.",
  ];

  return {
    slab,
    showSlabOutline,
    boards,
    rods,
    wall,
    studLines,
    dimensionLines: dimensions.map(({ line }) => line),
    labels,
    failures,
    warnings,
    notes,
    unitIn,
    bounds: boundsOf([
      ...[-1, 1].map((side): Point => [wall.center[0] + (side * wall.size[0]) / 2, wallTopIn, 0]),
      [0, wallBottomIn, frontIn + unitIn],
      ...rods.map(({ line }) => line[1]),
    ]),
  };
}

export const describeFailure = ({ label, involves }: Failure): string =>
  involves.length > 0
    ? `Fails "${label}": ${list(involves)}.`
    : `Fails "${label}", which isn't about one part or rod.`;

/** One sentence, as the short name of the picture. */
export function sceneTitle({ slab, rods, failures }: PreviewScene): string {
  const [lengthIn, thicknessIn, depthIn] = slab.size;
  const count = `${rods.length} ${rods.length === 1 ? "rod" : "rods"}`;
  const failed =
    failures.length > 0
      ? `, with ${failures.length} failed ${failures.length === 1 ? "check" : "checks"}`
      : "";
  return `3D drawing of a shelf ${lengthIn} × ${depthIn} × ${thicknessIn} in on ${count}${failed}`;
}

/** Everything the drawing shows, in words. It stands in for the drawing when there is none. */
export function describeScene(scene: PreviewScene): string[] {
  const { slab, boards, rods, studLines, failures, warnings } = scene;
  const [lengthIn, thicknessIn, depthIn] = slab.size;
  const grainWords = { along_length: "along the shelf", along_width: "from back to front" };
  const perPart = boards.filter(({ copy }) => copy === 1);
  return [
    `The shelf is ${inches(lengthIn)} long, ${inches(depthIn)} deep and ${inches(thicknessIn)} thick, with its back edge against the wall.`,
    ...perPart.map(({ partId, size, grain }) => {
      const copies = boards.filter((board) => board.partId === partId).length;
      const name = copies > 1 ? `${partId}, ${copies} pieces, each` : partId;
      return `${name}: ${size[0]} × ${size[2]} × ${size[1]} in, grain running ${grainWords[grain]}.`;
    }),
    ...rods.map(({ id, line, diameterIn, lengthIn: rodLengthIn }) => {
      const diameter =
        diameterIn === null ? "diameter unknown" : `${inches(diameterIn)} in diameter`;
      const reach =
        rodLengthIn === null
          ? "length inside the shelf unknown"
          : `reaching ${inches(rodLengthIn)} into the shelf`;
      return `${id}: centered ${inches(line[0][0])} from the left end, ${diameter}, ${reach}.`;
    }),
    ...(studLines.length > 0
      ? [
          `Stud centers, from the left end: ${list(studLines.map(([from]) => inches(from[0])))}.`,
        ]
      : []),
    ...failures.map(describeFailure),
    ...warnings,
  ];
}
