import { roundLengthIn } from "../length";
import type { LumberStock, Part, Tool } from "../schema";

/**
 * Turns parts into boards to buy and cuts to make. The rules, and why they were
 * chosen, are in docs/decisions/0002-cut-list-rules.md.
 *
 * Positions are measured from the board's left end. Grain always runs along a board.
 */

/** Far more than any shelf needs. Keeps an absurd quantity from hanging the server. */
export const MAX_PIECES = 500;

/**
 * Ripping cuts a board along its full length to make it narrower. Only these
 * saws count. A miter saw can't make the cut, and a hand saw is left out because
 * a long rip by hand is hard to keep straight enough for a shelf.
 */
const RIP_SAWS: readonly Tool[] = ["table_saw", "circular_saw"];

export const canRip = (tools: readonly Tool[]): boolean =>
  tools.some((tool) => RIP_SAWS.includes(tool));

/** One physical part. A part with quantity 2 becomes copies 1 and 2. */
export interface PieceRef {
  partId: string;
  copy: number;
}

export interface PlacedPiece extends PieceRef {
  startIn: number;
  /** Measured along the board. */
  lengthIn: number;
  /** Measured across the board. */
  widthIn: number;
}

export type Cut =
  /** Straight across the board. The kerf runs from atIn to the right, outside the piece. */
  | { type: "crosscut"; atIn: number }
  /** Along a piece that has already been cut to length, down to widthIn. */
  | ({ type: "rip"; widthIn: number } & PieceRef);

export interface Offcut {
  /** "end" is what is left of the board's length. "side" is the strip left by a rip. */
  from: "end" | "side";
  lengthIn: number;
  widthIn: number;
}

export interface CutBoard {
  materialId: string;
  stockId: string;
  /** The sold length to buy. */
  lengthIn: number;
  /** Actual size, not nominal. */
  widthIn: number;
  thicknessIn: number;
  /** Left to right. */
  pieces: PlacedPiece[];
  /** In working order: crosscuts left to right, then rips. */
  cuts: Cut[];
  offcuts: Offcut[];
}

export type UnfitReason =
  | "unknown_stock"
  | "thickness_mismatch"
  | "too_wide"
  | "needs_rip_saw"
  | "too_long";

export interface UnfitPiece extends PieceRef {
  /** Every reason that applies, so one revision can fix them all. */
  reasons: UnfitReason[];
}

export interface CutList {
  boards: CutBoard[];
  unfit: UnfitPiece[];
}

export interface CutListInput {
  parts: readonly Part[];
  stock: readonly LumberStock[];
  /** Width of wood the blade turns into sawdust. */
  kerfIn: number;
  tools: readonly Tool[];
}

interface Piece extends PieceRef {
  materialId: string;
  stockId: string;
  lengthIn: number;
  widthIn: number;
}

/** A part's size as it lies on a board, whose grain runs along its length. */
export function sizeOnBoard(part: Pick<Part, "lengthIn" | "widthIn" | "grain">): {
  lengthIn: number;
  widthIn: number;
} {
  return part.grain === "along_length"
    ? { lengthIn: part.lengthIn, widthIn: part.widthIn }
    : { lengthIn: part.widthIn, widthIn: part.lengthIn };
}

export const countPieces = (parts: readonly Part[]): number =>
  parts.reduce((total, { quantity }) => total + quantity, 0);

/** Why a part can't be cut from the stock it names. Empty means it can. */
export function unfitReasons(
  part: Part,
  stock: LumberStock | undefined,
  tools: readonly Tool[],
): UnfitReason[] {
  if (!stock) return ["unknown_stock"];
  const size = sizeOnBoard(part);
  const excessWidthIn = roundLengthIn(size.widthIn - stock.actualWidthIn.value);
  const reasons: UnfitReason[] = [];
  if (roundLengthIn(part.thicknessIn - stock.actualThicknessIn.value) !== 0) {
    reasons.push("thickness_mismatch");
  }
  if (excessWidthIn > 0) reasons.push("too_wide");
  if (excessWidthIn < 0 && !canRip(tools)) reasons.push("needs_rip_saw");
  if (roundLengthIn(size.lengthIn - Math.max(...stock.soldLengthsIn.value)) > 0) {
    reasons.push("too_long");
  }
  return reasons;
}

/** Plain code unit order, so the result doesn't depend on the machine's locale. */
const compareIds = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** A total order: no two pieces tie, so the order of the input can't matter. */
const longestFirst = (a: Piece, b: Piece): number =>
  b.lengthIn - a.lengthIn ||
  b.widthIn - a.widthIn ||
  compareIds(a.partId, b.partId) ||
  a.copy - b.copy;

/** Length used by pieces laid end to end, with a kerf between neighbors and none after the last. */
const usedLengthIn = (pieces: readonly Piece[], kerfIn: number): number =>
  roundLengthIn(
    pieces.reduce((total, { lengthIn }) => total + lengthIn, 0) + kerfIn * (pieces.length - 1),
  );

/**
 * First-fit decreasing: each piece, longest first, goes on the first board with
 * room for it. Boards are filled as if they were the longest sold length.
 */
function groupOntoBoards(pieces: readonly Piece[], longestIn: number, kerfIn: number): Piece[][] {
  const boards: Piece[][] = [];
  for (const piece of [...pieces].sort(longestFirst)) {
    const board = boards.find((placed) => usedLengthIn([...placed, piece], kerfIn) <= longestIn);
    if (board) board.push(piece);
    else boards.push([piece]);
  }
  return boards;
}

/** Picks the shortest sold length that holds the pieces, and works out its cuts and offcuts. */
function layOutBoard(pieces: readonly Piece[], stock: LumberStock, kerfIn: number): CutBoard {
  const { materialId, stockId } = pieces[0]!;
  const boardWidthIn = stock.actualWidthIn.value;
  const usedIn = usedLengthIn(pieces, kerfIn);
  const lengthIn = Math.min(...stock.soldLengthsIn.value.filter((soldIn) => usedIn <= soldIn));

  const placed: PlacedPiece[] = [];
  const crosscuts: Cut[] = [];
  const rips: Cut[] = [];
  const offcuts: Offcut[] = [];
  let startIn = 0;
  for (const { partId, copy, ...size } of pieces) {
    const piece = { partId, copy, startIn, lengthIn: size.lengthIn, widthIn: size.widthIn };
    placed.push(piece);

    // The last piece needs a cut, and so a kerf, only if some board is left
    // past it. If less than a kerf is left, the blade takes all of it.
    const endIn = roundLengthIn(startIn + piece.lengthIn);
    if (endIn < lengthIn) crosscuts.push({ type: "crosscut", atIn: endIn });
    startIn = roundLengthIn(endIn + kerfIn);

    if (roundLengthIn(boardWidthIn - piece.widthIn) > 0) {
      rips.push({ type: "rip", partId, copy, widthIn: piece.widthIn });
      const sideIn = roundLengthIn(boardWidthIn - piece.widthIn - kerfIn);
      if (sideIn > 0) offcuts.push({ from: "side", lengthIn: piece.lengthIn, widthIn: sideIn });
    }
  }
  const endOffcutIn = roundLengthIn(lengthIn - startIn);
  if (endOffcutIn > 0) {
    offcuts.push({ from: "end", lengthIn: endOffcutIn, widthIn: boardWidthIn });
  }

  return {
    materialId,
    stockId,
    lengthIn,
    widthIn: boardWidthIn,
    thicknessIn: stock.actualThicknessIn.value,
    pieces: placed,
    cuts: [...crosscuts, ...rips],
    offcuts,
  };
}

/** Throws a RangeError above MAX_PIECES, so check countPieces first on untrusted input. */
export function packParts({ parts, stock, kerfIn, tools }: CutListInput): CutList {
  if (countPieces(parts) > MAX_PIECES) {
    throw new RangeError(`a cut list is limited to ${MAX_PIECES} pieces`);
  }

  const stockById = new Map(stock.map((entry) => [entry.id, entry]));
  const unfit: UnfitPiece[] = [];
  const groups = new Map<string, Piece[]>();
  for (const part of parts) {
    const { id: partId, materialId, stockId } = part;
    const reasons = unfitReasons(part, stockById.get(stockId), tools);
    for (let copy = 1; copy <= part.quantity; copy++) {
      if (reasons.length > 0) {
        unfit.push({ partId, copy, reasons });
        continue;
      }
      // Only parts of the same wood and board size can share a board. Neither ID can hold a space.
      const key = `${materialId} ${stockId}`;
      const group = groups.get(key) ?? [];
      group.push({ partId, copy, materialId, stockId, ...sizeOnBoard(part) });
      groups.set(key, group);
    }
  }

  const boards = [...groups]
    .sort(([a], [b]) => compareIds(a, b))
    .flatMap(([, pieces]) => {
      // Only parts with known stock are grouped.
      const entry = stockById.get(pieces[0]!.stockId)!;
      const longestIn = Math.max(...entry.soldLengthsIn.value);
      return groupOntoBoards(pieces, longestIn, kerfIn).map((board) =>
        layOutBoard(board, entry, kerfIn),
      );
    });
  unfit.sort((a, b) => compareIds(a.partId, b.partId) || a.copy - b.copy);
  return { boards, unfit };
}
