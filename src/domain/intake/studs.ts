import { roundLengthIn } from "../length";
import type { DraftBrief } from "./draft-brief";

/** Far more studs than any shelf has. It keeps a tiny spacing from making an endless list. */
const MAX_STUDS = 1000;

/**
 * The studs behind a shelf of this length, from either way of giving them.
 * Null means the draft doesn't say where they are. An empty list means it
 * does, but none of them is behind the shelf.
 */
export function studsBehindShelf(draft: DraftBrief, lengthIn: number): number[] | null {
  const { studPositionsIn, studSpacingIn, firstStudIn } = draft;
  if (studPositionsIn.status === "answered") {
    return studPositionsIn.value.filter((position) => position <= lengthIn);
  }
  if (studSpacingIn.status !== "answered" || firstStudIn.status !== "answered") return null;

  const spacingIn = studSpacingIn.value;
  const firstIn = firstStudIn.value;
  if (firstIn > lengthIn) return [];
  const count = Math.floor(roundLengthIn((lengthIn - firstIn) / spacingIn)) + 1;
  if (count > MAX_STUDS) return [];
  return Array.from({ length: count }, (_, i) => roundLengthIn(firstIn + i * spacingIn)).filter(
    (position) => position <= lengthIn,
  );
}
