import { z } from "zod";
import { Id, Inches, Load, Pounds, RatingBasis, Tool } from "../schema";
import { studsBehindShelf } from "./studs";

/**
 * A brief while the user is still filling it in. Unlike ProjectBrief, it can
 * tell "not asked yet" from "the user doesn't know". It lives in the browser,
 * so the server parses it again each time.
 */

const increasing = (positions: number[]): boolean =>
  positions.every((position, i) => i === 0 || position > positions[i - 1]!);

/** What each field holds once it is answered. */
export const draftValues = {
  lengthIn: Inches,
  depthIn: Inches,
  load: Load,
  /** Stud centers from the shelf's left end, in increasing order. */
  studPositionsIn: z
    .array(z.number().nonnegative())
    .min(1)
    .refine(increasing, "stud positions must be in increasing order"),
  /** The other way to give the studs: a spacing plus the first one. */
  studSpacingIn: Inches,
  firstStudIn: z.number().nonnegative(),
  hardwareName: z.string().trim().min(1).max(80),
  loadRatingLb: Pounds,
  ratingBasis: RatingBasis,
  rodsPerBracket: z.number().int().positive(),
  ratedDepthIn: Inches,
  ratedMomentLbIn: z.number().positive(),
  ratedMomentBasis: RatingBasis,
  rodDiameterIn: Inches,
  rodLengthInsideShelfIn: Inches,
  /** An empty list means the user said they have none. */
  tools: z.array(Tool),
  budgetUsd: z.number().positive(),
};

const answer = <T extends z.ZodType>(value: T) =>
  z.discriminatedUnion("status", [
    z.strictObject({
      status: z.literal("unanswered"),
      /** The answers that contradicted each other, in words, or null if there were none. */
      conflict: z.array(z.string().min(1)).min(2).nullable(),
    }),
    z.strictObject({
      status: z.literal("answered"),
      value,
      /** The user's exact words. Null if they didn't come from a chat message. */
      quote: z.string().min(1).nullable(),
    }),
    /** The user said they don't know. */
    z.strictObject({ status: z.literal("unknown") }),
  ]);

export const DraftBrief = z.strictObject({
  lengthIn: answer(draftValues.lengthIn),
  depthIn: answer(draftValues.depthIn),
  load: answer(draftValues.load),
  studPositionsIn: answer(draftValues.studPositionsIn),
  studSpacingIn: answer(draftValues.studSpacingIn),
  firstStudIn: answer(draftValues.firstStudIn),
  hardwareName: answer(draftValues.hardwareName),
  loadRatingLb: answer(draftValues.loadRatingLb),
  ratingBasis: answer(draftValues.ratingBasis),
  rodsPerBracket: answer(draftValues.rodsPerBracket),
  ratedDepthIn: answer(draftValues.ratedDepthIn),
  ratedMomentLbIn: answer(draftValues.ratedMomentLbIn),
  ratedMomentBasis: answer(draftValues.ratedMomentBasis),
  rodDiameterIn: answer(draftValues.rodDiameterIn),
  rodLengthInsideShelfIn: answer(draftValues.rodLengthInsideShelfIn),
  tools: answer(draftValues.tools),
  budgetUsd: answer(draftValues.budgetUsd),
});
export type DraftBrief = z.infer<typeof DraftBrief>;

export const DraftField = DraftBrief.keyof();
export type DraftField = z.infer<typeof DraftField>;
export type DraftValue<F extends DraftField> = z.infer<(typeof draftValues)[F]>;

export type Answer<T> =
  | { status: "unanswered"; conflict: string[] | null }
  | { status: "answered"; value: T; quote: string | null }
  | { status: "unknown" };

export const unanswered = { status: "unanswered", conflict: null } as const;

export const emptyDraft: DraftBrief = {
  lengthIn: unanswered,
  depthIn: unanswered,
  load: unanswered,
  studPositionsIn: unanswered,
  studSpacingIn: unanswered,
  firstStudIn: unanswered,
  hardwareName: unanswered,
  loadRatingLb: unanswered,
  ratingBasis: unanswered,
  rodsPerBracket: unanswered,
  ratedDepthIn: unanswered,
  ratedMomentLbIn: unanswered,
  ratedMomentBasis: unanswered,
  rodDiameterIn: unanswered,
  rodLengthInsideShelfIn: unanswered,
  tools: unanswered,
  budgetUsd: unanswered,
};

/** The hardware apart from its name. All of it belongs to one product. */
export const hardwareDetails = [
  "loadRatingLb",
  "ratingBasis",
  "rodsPerBracket",
  "ratedDepthIn",
  "ratedMomentLbIn",
  "ratedMomentBasis",
  "rodDiameterIn",
  "rodLengthInsideShelfIn",
] as const satisfies readonly DraftField[];

/** True if the user doesn't know the hardware and has given no details of it either. */
export const hardwareIsUnknown = (draft: DraftBrief): boolean =>
  draft.hardwareName.status === "unknown" &&
  hardwareDetails.every((field) => draft[field].status !== "answered");

/** What one message said about one field. More than one value is allowed, so that code sees a contradiction. */
export interface Reported<T> {
  values: { value: T; quote: string | null }[];
  unknown: boolean;
}
export type ReportedAnswers = { [F in DraftField]?: Reported<DraftValue<F>> };

const inches = (value: number): string => `${value} in`;
const pounds = (value: number): string => `${value} lb`;
const basisWords = (basis: RatingBasis): string => basis.replace("_", " ");

const DONT_KNOW = "don't know";

/**
 * Combines the answer so far with what was just reported. Different answers
 * are never settled here, whichever came last: the field goes back to
 * unanswered and the user is asked which is right. The one exception is an
 * answer that replaces "don't know".
 */
function merge<T>(
  current: Answer<T>,
  reported: Reported<T> | undefined,
  inWords: (value: T) => string,
): Answer<T> {
  if (!reported) return current;
  const distinct = new Map<string, Answer<T>>();
  const add = (value: T, known: Answer<T>) => {
    const words = inWords(value);
    if (!distinct.has(words.toLowerCase())) distinct.set(words.toLowerCase(), known);
  };
  if (current.status === "answered") add(current.value, current);
  for (const { value, quote } of reported.values) add(value, { status: "answered", value, quote });

  const conflict = [...distinct.values()].flatMap((known) =>
    known.status === "answered" ? [inWords(known.value)] : [],
  );
  if (reported.unknown) conflict.push(DONT_KNOW);
  if (conflict.length > 1) return { status: "unanswered", conflict };
  const [only] = distinct.values();
  return only ?? (reported.unknown ? { status: "unknown" } : current);
}

/** Tools add up over several messages, so a longer list isn't a contradiction. */
function mergeTools(
  current: DraftBrief["tools"],
  reported: Reported<Tool[]> | undefined,
): DraftBrief["tools"] {
  if (!reported) return current;
  if (reported.values.length === 0) {
    return reported.unknown && current.status !== "answered" ? { status: "unknown" } : current;
  }
  const before = current.status === "answered" ? [current] : [];
  const all = [...before, ...reported.values];
  const named = new Set(all.flatMap(({ value }) => value));
  const quotes = [...new Set(all.flatMap(({ quote }) => (quote === null ? [] : [quote])))];
  return {
    status: "answered",
    value: Tool.options.filter((tool) => named.has(tool)),
    quote: quotes.length > 0 ? quotes.join("; ") : null,
  };
}

const ROUNDING_IN = 1e-6;

/** The two ways of giving the studs can contradict each other. Returns both in words if they do. */
function studConflict(draft: DraftBrief): string[] | null {
  const { studPositionsIn, studSpacingIn, firstStudIn } = draft;
  if (studPositionsIn.status !== "answered") return null;
  const positions = studPositionsIn.value;
  const conflict = [`studs at ${positions.join(", ")} in`];

  if (
    firstStudIn.status === "answered" &&
    Math.abs(firstStudIn.value - positions[0]!) > ROUNDING_IN
  ) {
    conflict.push(`first stud at ${firstStudIn.value} in`);
  }
  if (studSpacingIn.status === "answered") {
    const spacing = studSpacingIn.value;
    // A skipped stud is fine, so each gap has to be a whole number of spacings.
    const fits = positions.slice(1).every((position, i) => {
      const gap = position - positions[i]!;
      const spaces = Math.max(1, Math.round(gap / spacing));
      return Math.abs(gap - spaces * spacing) <= ROUNDING_IN;
    });
    if (!fits) conflict.push(`studs ${spacing} in apart`);
  }
  return conflict.length > 1 ? conflict : null;
}

/** New studs replace ones that are all beyond the shelf, instead of contradicting them. */
function withoutUnusableStuds(draft: DraftBrief, reported: ReportedAnswers): DraftBrief {
  const { lengthIn } = draft;
  const replaced = reported.studPositionsIn ?? reported.studSpacingIn ?? reported.firstStudIn;
  const unusable =
    lengthIn.status === "answered" && studsBehindShelf(draft, lengthIn.value)?.length === 0;
  if (!replaced || !unusable) return draft;
  return {
    ...draft,
    studPositionsIn: unanswered,
    studSpacingIn: unanswered,
    firstStudIn: unanswered,
  };
}

/** Adds the verified answers from one message to the draft. */
export function recordAnswers(before: DraftBrief, reported: ReportedAnswers): DraftBrief {
  const draft = withoutUnusableStuds(before, reported);
  const studs = reported.studPositionsIn && {
    ...reported.studPositionsIn,
    values: reported.studPositionsIn.values.map(({ value, quote }) => ({
      value: [...new Set(value)].sort((a, b) => a - b),
      quote,
    })),
  };
  const next: DraftBrief = {
    lengthIn: merge(draft.lengthIn, reported.lengthIn, inches),
    depthIn: merge(draft.depthIn, reported.depthIn, inches),
    load: merge(draft.load, reported.load, ({ totalLb }) => pounds(totalLb)),
    studPositionsIn: merge(draft.studPositionsIn, studs, (all) => `studs at ${all.join(", ")} in`),
    studSpacingIn: merge(draft.studSpacingIn, reported.studSpacingIn, inches),
    firstStudIn: merge(draft.firstStudIn, reported.firstStudIn, inches),
    hardwareName: merge(draft.hardwareName, reported.hardwareName, (name) =>
      name.trim().replace(/\s+/g, " "),
    ),
    loadRatingLb: merge(draft.loadRatingLb, reported.loadRatingLb, pounds),
    ratingBasis: merge(draft.ratingBasis, reported.ratingBasis, basisWords),
    rodsPerBracket: merge(draft.rodsPerBracket, reported.rodsPerBracket, String),
    ratedDepthIn: merge(draft.ratedDepthIn, reported.ratedDepthIn, inches),
    ratedMomentLbIn: merge(
      draft.ratedMomentLbIn,
      reported.ratedMomentLbIn,
      (value) => `${value} lb-in`,
    ),
    ratedMomentBasis: merge(draft.ratedMomentBasis, reported.ratedMomentBasis, basisWords),
    rodDiameterIn: merge(draft.rodDiameterIn, reported.rodDiameterIn, inches),
    rodLengthInsideShelfIn: merge(
      draft.rodLengthInsideShelfIn,
      reported.rodLengthInsideShelfIn,
      inches,
    ),
    tools: mergeTools(draft.tools, reported.tools),
    budgetUsd: merge(draft.budgetUsd, reported.budgetUsd, (value) => `$${value}`),
  };

  // A reference load was confirmed for one length, so it can't outlive that length.
  if (
    next.lengthIn.status !== "answered" &&
    next.load.status === "answered" &&
    next.load.value.basis === "reference_confirmed"
  ) {
    next.load = unanswered;
  }

  // With two products named, nobody knows which one the details belong to.
  const nameConflict =
    next.hardwareName.status === "unanswered" && next.hardwareName.conflict !== null;
  if (nameConflict && reported.hardwareName) {
    for (const field of hardwareDetails) next[field] = unanswered;
  }

  const conflict = studConflict(next);
  if (conflict) {
    next.studPositionsIn = { status: "unanswered", conflict };
    next.studSpacingIn = unanswered;
    next.firstStudIn = unanswered;
  }
  return next;
}

/** The ID given to hardware the user described. v1 has one kind of hardware per shelf. */
export const USER_HARDWARE_ID = Id.parse("user-hardware");
