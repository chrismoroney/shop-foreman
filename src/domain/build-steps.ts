import type { CutBoard, CutList, PieceRef } from "./cutlist";
import { roundLengthIn } from "./length";
import type { Design, Hardware, Part } from "./schema";
import type { ReviewInput } from "./run-checks";
import { boardName } from "./shopping-list";

export interface BuildStep {
  title: string;
  details: string[];
}

export const inches = (value: number): string => `${roundLengthIn(value)} in`;

export function pieceName({ partId, copy }: PieceRef, parts: readonly Part[]): string {
  const quantity = parts.find(({ id }) => id === partId)?.quantity ?? 1;
  return quantity > 1 ? `${partId} (${copy} of ${quantity})` : partId;
}

function cutDetails(board: CutBoard, parts: readonly Part[]): string[] {
  const crosscuts = board.cuts.filter((cut) => cut.type === "crosscut");
  const rips = board.cuts.filter((cut) => cut.type === "rip");
  return [
    // The packer makes one crosscut per piece, in order, except after a piece
    // that ends exactly at the end of the board.
    ...board.pieces.map((piece, i) => {
      const cut = crosscuts[i];
      const name = pieceName(piece, parts);
      return cut
        ? `Crosscut at ${inches(cut.atIn)}. This frees ${name}, ${inches(piece.lengthIn)} long.`
        : `The rest of the board is ${name}, ${inches(piece.lengthIn)} long. It needs no crosscut.`;
    }),
    ...rips.map((cut) => `Rip ${pieceName(cut, parts)} to ${inches(cut.widthIn)} wide.`),
  ];
}

/** Only says what the hardware data says. Hole sizes and fixings are the maker's to specify. */
function rodDetails(hardware: Hardware | undefined): string[] {
  const details = [
    "Drill one hole at each mark, square to the edge. Use the hole diameter, depth and height that the hardware maker specifies.",
  ];
  if (hardware?.rodDiameterIn && hardware.rodLengthInsideShelfIn) {
    details.push(
      `The checks used a rod diameter of ${inches(hardware.rodDiameterIn.value)}, reaching ${inches(hardware.rodLengthInsideShelfIn.value)} into the shelf, measured from its back edge and not counting any part inside the wall. Measure yours first.`,
    );
  }
  return details;
}

/** Ordered steps, written by code from the design and its cut list. No model text is included. */
export function makeBuildSteps(
  input: Pick<ReviewInput, "design" | "brief" | "hardware" | "materials" | "stock" | "lumberDefaults">,
  cutList: CutList,
): BuildStep[] {
  const { design, brief, hardware, lumberDefaults } = input;
  const { slab, parts, joints }: Design = design;
  const rods = [...design.mountingPoints].sort((a, b) => a.xIn - b.xIn);
  const rodList = rods.map(({ id, xIn }) => `${id} at ${inches(xIn)}`).join(", ");
  const studs = brief.studPositionsIn;
  const steps: BuildStep[] = [];

  const unfitIds = [...new Set(cutList.unfit.map(({ partId }) => partId))];
  if (unfitIds.length > 0) {
    steps.push({
      title: "Stop: the cut list is incomplete",
      details: [`No board fits ${unfitIds.join(", ")}. Change the design before buying anything.`],
    });
  }

  steps.push(
    {
      title: "Confirm the studs",
      details: [
        studs
          ? `Find the stud centers and check that they are ${studs.map(inches).join(", ")} from the shelf's left end, as you face the wall.`
          : "Find the stud centers and measure them from the shelf's left end, as you face the wall. They aren't known yet.",
        `Rods go at these distances from the same end: ${rodList}. If a stud isn't where the plan expects, stop and change the design.`,
        "Check for wires and pipes before you drill into the wall.",
      ],
    },
    {
      title: "Buy and measure the materials",
      details: [
        "Buy what is on the shopping list, and choose clear, straight-grained boards.",
        ...new Set(
          cutList.boards.map(
            (board) =>
              `${boardName(board, input)}: should measure ${inches(board.widthIn)} wide and ${inches(board.thicknessIn)} thick. If not, stop and change the design.`,
          ),
        ),
      ],
    },
  );

  cutList.boards.forEach((board, i) => {
    steps.push({
      title: `Cut board ${i + 1} of ${cutList.boards.length}: ${boardName(board, input)}`,
      details: [
        `Measure from the board's left end and keep the blade to the right of each line. Positions allow for a ${inches(lumberDefaults.kerfIn.value)} saw kerf.`,
        ...cutDetails(board, parts),
      ],
    });
  });

  for (const joint of joints) {
    steps.push({
      title: "Glue up the slab",
      details: [
        `Dry-fit ${joint.partIds.join(", ")} edge to edge, with the grain along the shelf's length. Together they should measure ${inches(slab.depthIn)} front to back.`,
        "Glue the edges and clamp them flat. Leave them for as long as the glue maker says.",
      ],
    });
  }

  steps.push(
    {
      title: "Mark and drill the back edge",
      details: [
        `Mark the rod centers on the back edge, measured from the end that will be on the left as you face the wall: ${rodList}.`,
        ...rodDetails(hardware.find(({ id }) => id === rods[0]?.hardwareId)),
      ],
    },
    {
      title: "Sand and finish",
      details: ["Sand the shelf, apply a finish if you want one, and let it dry as its maker says."],
    },
    {
      title: "Mount the hardware",
      details: [
        "Fix the hardware into the solid studs, level, with the fasteners its maker specifies.",
      ],
    },
    {
      title: "Fit the shelf",
      details: [
        "Slide the shelf onto the rods until its back edge meets the wall, and secure it as the hardware maker specifies.",
        `Keep the load to ${brief.load.totalLb} lb in total, spread evenly along the shelf. That is the load the checks used.`,
      ],
    },
  );
  return steps;
}
