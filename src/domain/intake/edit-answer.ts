import {
  DraftBrief,
  hardwareDetails,
  unanswered,
  type Answer,
  type DraftField,
  type DraftValue,
} from "./draft-brief";
import { missingEssentials } from "./missing-essentials";

/**
 * A direct edit by the user, such as in a form. Unlike a chat message, it
 * replaces the answer instead of contradicting it, because the user can see
 * what they are changing. Never call it with model output.
 *
 * Answers that only made sense with the old one are cleared.
 */
export function editAnswer(
  before: DraftBrief,
  field: DraftField,
  answer: Answer<DraftValue<DraftField>>,
): DraftBrief {
  const old = before[field];
  // The same value again keeps the user's original words as its source.
  const same =
    old.status === "answered" &&
    answer.status === "answered" &&
    JSON.stringify(old.value) === JSON.stringify(answer.value);
  if (same) return before;

  const next = DraftBrief.parse({ ...before, [field]: answer });
  // A reference load was confirmed for one length.
  if (
    field === "lengthIn" &&
    next.load.status === "answered" &&
    next.load.value.basis === "reference_confirmed"
  ) {
    next.load = unanswered;
  }
  // The old product's ratings must not end up on a different one.
  if (field === "hardwareName" && old.status === "answered") {
    for (const detail of hardwareDetails) next[detail] = unanswered;
  }
  // There are two ways to give the studs, and the latest one replaces the other.
  if (answer.status === "answered") {
    if (field === "studPositionsIn") {
      next.studSpacingIn = unanswered;
      next.firstStudIn = unanswered;
    }
    if (field === "studSpacingIn" || field === "firstStudIn") next.studPositionsIn = unanswered;
  }
  return next;
}

const isHardware = (field: DraftField): boolean =>
  field === "hardwareName" || hardwareDetails.some((detail) => detail === field);

/** Hardware questions nobody has answered. Contradictions aren't included, because the user has to settle those. */
export const blankHardware = (draft: DraftBrief): DraftField[] =>
  missingEssentials(draft).flatMap(({ field, reason }) =>
    isHardware(field) && reason === "unanswered" ? [field] : [],
  );

/** Records "don't know" for every open hardware question, including any that this opens. */
export function leaveHardwareBlank(draft: DraftBrief): DraftBrief {
  const blank = blankHardware(draft);
  if (blank.length === 0) return draft;
  const next = blank.reduce((all, field) => editAnswer(all, field, { status: "unknown" }), draft);
  return leaveHardwareBlank(next);
}
