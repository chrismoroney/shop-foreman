import type { DraftField } from "@/domain/intake";
import { roundLengthIn } from "@/domain/length";
import type { ReviewInput } from "@/domain/run-checks";
import type { CheckId, CheckResult, Design } from "@/domain/schema";
import { formatComparison } from "@/format";
import { helpWithMissing, type MissingItem } from "./missing-help";

/** One attempt, as far as the explanation needs it. */
export type AttemptSummary =
  | { status: "checked"; attempt: number; design: Design; results: readonly CheckResult[] }
  | { status: "invalid"; attempt: number };

export interface Explanation {
  summary: string;
  /** The failed checks of the last design, and how often each failed. */
  failed: { id: CheckId; label: string; text: string }[];
  /** What the last design's blocking checks couldn't be calculated without. */
  missing: (MissingItem & { checks: string[] })[];
  /** Checks that failed in an earlier attempt only. Fixing one thing may have broken another. */
  failedEarlier: string[];
  /** Answers in the brief that the user could change, with the reasons. */
  changes: { field: DraftField; reasons: string[] }[];
}

type Advice = Partial<Record<DraftField, string>>;
type Failed = Extract<CheckResult, { status: "fail" }>;

const moreStuds =
  "Check that every stud behind the shelf is listed. Another rod can only go where there is a stud.";

/**
 * What the user could change for each failed check. The suggestions in the
 * results are for whoever changes the design, and the user can only change the
 * brief. These are directions, and only the checks can say if they are enough.
 */
const adviceFor: Record<CheckId, (review: ReviewInput, result: Failed) => Advice> = {
  matches_request: ({ design: { slab }, brief, constants }) => {
    const differs = (a: number, b: number) =>
      roundLengthIn(Math.abs(a - b)) > constants.slabAssemblyToleranceIn.value;
    const instead = (size: string) =>
      `The last design was ${size} instead. Use that only if it suits you.`;
    return {
      ...(differs(slab.lengthIn, brief.lengthIn)
        ? { lengthIn: instead(`${slab.lengthIn} in long`) }
        : {}),
      ...(differs(slab.depthIn, brief.depthIn) ? { depthIn: instead(`${slab.depthIn} in deep`) } : {}),
    };
  },
  slab_assembly: () => ({}),
  sag: () => ({ load: "Less weight means less sag.", studPositionsIn: moreStuds }),
  overhang_sag: () => ({
    load: "Less weight bends the ends less.",
    lengthIn: "A shelf that ends closer to its outer studs has shorter overhangs.",
  }),
  wood_bending: () => ({ load: "Less weight bends the wood less.", studPositionsIn: moreStuds }),
  rod_fit: () => ({ hardwareName: "Thinner rods leave more wood around them." }),
  front_droop: () => ({
    load: "Less weight bends the rods less.",
    depthIn: "A shallower shelf droops less.",
    hardwareName: "Thicker rods bend less, as long as they fit in the slab.",
  }),
  rod_tip_bending: ({ design, hardware }) => {
    const rodLengthIn = hardware[0]?.rodLengthInsideShelfIn?.value ?? 0;
    return rodLengthIn > design.slab.depthIn
      ? {
          depthIn: "The rods are longer than the shelf is deep. A deeper shelf has room for them.",
          hardwareName: "The rods are longer than the shelf is deep. Shorter ones would fit.",
        }
      : {
          load: "Less weight bends the front of the slab less.",
          depthIn: "A shallower shelf has less wood past the rod tips.",
          hardwareName: "Rods that reach further into the shelf leave less wood past their tips.",
        };
  },
  mount_load: () => ({
    load: "Less weight takes load off every rod.",
    studPositionsIn: moreStuds,
    hardwareName: "Hardware with a higher rating for this depth can carry more.",
  }),
  mount_moment: () => ({
    load: "Less weight twists the rods less.",
    depthIn: "A shallower shelf twists the rods less.",
    hardwareName: "Hardware with a higher rating can take more.",
  }),
  stud_alignment: () => ({
    studPositionsIn: "Measure the studs again. Every rod has to be close to the center of one.",
  }),
  stock_fit: ({ design, brief, stock }) => {
    const longestIn = Math.max(...stock.flatMap(({ soldLengthsIn }) => soldLengthsIn.value));
    const widestIn = Math.max(...stock.map(({ actualWidthIn }) => actualWidthIn.value));
    const has = (...tools: typeof brief.tools) => tools.some((tool) => brief.tools.includes(tool));
    const needsRipping = design.parts.some(({ stockId, widthIn }) =>
      stock.some(({ id, actualWidthIn }) => id === stockId && widthIn < actualWidthIn.value),
    );
    return {
      ...(brief.lengthIn > longestIn
        ? { lengthIn: `The longest board the app considers is ${longestIn} in.` }
        : {}),
      ...(brief.depthIn > widestIn && !has("clamps")
        ? {
            depthIn: `The widest single board is ${widestIn} in, and you have no clamps to glue up a wider one.`,
          }
        : {}),
      ...(!needsRipping || has("table_saw", "circular_saw")
        ? {}
        : { tools: "Cutting a board to width needs a table saw or a circular saw." }),
    };
  },
  budget: () => ({ budgetUsd: "A higher budget allows more expensive boards and hardware." }),
};

const times = (count: number, checked: number): string => {
  if (checked === 1) return "";
  if (count === 1) return " Only the last design failed this.";
  return count === checked
    ? ` It failed in all ${checked} designs that were checked.`
    : ` It failed in ${count} of the ${checked} designs that were checked.`;
};

function summarize(attempts: readonly AttemptSummary[], anyFailed: boolean): string {
  const total = attempts.length;
  const unusable = attempts.filter(({ status }) => status === "invalid").length;
  if (unusable === total) {
    return "No reply from the model was a usable design, so there was nothing to check. This says nothing about your brief.";
  }
  const unusableWords =
    unusable > 0 ? ` ${unusable === 1 ? "1 reply wasn't a usable design." : `${unusable} replies weren't usable designs.`}` : "";
  const last = attempts.findLast(({ status }) => status === "checked");
  const about = total > 1 ? ` This is about the last design that was checked, attempt ${last?.attempt}.` : "";
  const outcome = anyFailed
    ? total === 1
      ? "The design didn't pass."
      : `None of the ${total} attempts passed.`
    : "No check failed, but some couldn't be calculated.";
  return `${outcome}${unusableWords}${about}`;
}

/**
 * Explains a run that ended without a design to approve, from the check results
 * alone. Nothing the model wrote is used. `reviewFor` gives the input that a
 * design was checked with.
 */
export function explainUnsolved(
  attempts: readonly AttemptSummary[],
  reviewFor: (design: Design) => ReviewInput,
): Explanation {
  const checked = attempts.flatMap((attempt) => (attempt.status === "checked" ? [attempt] : []));
  const last = checked.at(-1);
  if (!last) {
    return { summary: summarize(attempts, false), failed: [], missing: [], failedEarlier: [], changes: [] };
  }
  const review = reviewFor(last.design);
  const failures = last.results.filter((result) => result.status === "fail");
  const failedIn = (id: CheckId) =>
    checked.filter(({ results }) => results.some((result) => result.id === id && result.status === "fail"))
      .length;

  const failed = failures.map((result) => {
    const { actual, limit } = formatComparison(result);
    const text = `${actual} is over the limit of ${limit}.${times(failedIn(result.id), checked.length)}`;
    return { id: result.id, label: result.label, text };
  });

  // Several checks can lack the same value, and the user only has to find it once.
  const missing = new Map<string, Explanation["missing"][number]>();
  const help = helpWithMissing(review, last.results);
  for (const { id, label } of last.results) {
    // A budget that can't be verified doesn't block approval.
    if (id === "budget") continue;
    for (const item of help.get(id) ?? []) {
      const key = item.field && item.field !== "tools" ? item.field : item.what;
      const known = missing.get(key);
      if (known) known.checks.push(label);
      else missing.set(key, { ...item, checks: [label] });
    }
  }

  const earlier = checked
    .slice(0, -1)
    .flatMap(({ results }) => results.filter(({ status }) => status === "fail"));
  const failedEarlier = [
    ...new Set(
      earlier.filter(({ id }) => !failures.some((now) => now.id === id)).map(({ label }) => label),
    ),
  ];

  const changes = new Map<DraftField, Set<string>>();
  for (const result of failures) {
    for (const [field, reason] of Object.entries(adviceFor[result.id](review, result))) {
      const key = field as DraftField;
      changes.set(key, (changes.get(key) ?? new Set()).add(reason));
    }
  }

  return {
    summary: summarize(attempts, failures.length > 0),
    failed,
    missing: [...missing.values()],
    failedEarlier,
    changes: [...changes].map(([field, reasons]) => ({ field, reasons: [...reasons] })),
  };
}
