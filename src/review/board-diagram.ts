import type { CutBoard } from "@/domain/cutlist";
import { roundLengthIn } from "@/domain/length";

/** A rectangle on a board, in inches from the board's left end and top edge. */
export interface DiagramShape {
  kind: "part" | "offcut";
  xIn: number;
  yIn: number;
  lengthIn: number;
  widthIn: number;
}

/**
 * Where the parts and offcuts are on a board, parts first and in cutting order.
 * Parts are drawn against the top edge. What no shape covers is the saw kerf.
 */
export function boardShapes(board: CutBoard, kerfIn: number): DiagramShape[] {
  const parts = board.pieces.map(
    ({ startIn, lengthIn, widthIn }): DiagramShape => ({
      kind: "part",
      xIn: startIn,
      yIn: 0,
      lengthIn,
      widthIn,
    }),
  );
  const sides = parts.flatMap(({ xIn, lengthIn, widthIn }): DiagramShape[] => {
    const yIn = roundLengthIn(widthIn + kerfIn);
    const leftIn = roundLengthIn(board.widthIn - yIn);
    return leftIn > 0 ? [{ kind: "offcut", xIn, yIn, lengthIn, widthIn: leftIn }] : [];
  });
  const ends = board.offcuts
    .filter(({ from }) => from === "end")
    .map(({ lengthIn, widthIn }): DiagramShape => {
      const xIn = roundLengthIn(board.lengthIn - lengthIn);
      return { kind: "offcut", xIn, yIn: 0, lengthIn, widthIn };
    });
  return [...parts, ...sides, ...ends];
}
