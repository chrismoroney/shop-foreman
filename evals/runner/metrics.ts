import { z } from "zod";
import { Category } from "../schema";
import { ExpectedOutcome, isScored, runCostUsd, type CaseRun } from "./case-run";

/** The metrics, exactly as evals/README.md defines them. Nothing is rounded here. */

const Whole = z.number().int().nonnegative();
/** A rate as its counts. `of` can be 0, and then there is no rate. */
const Rate = z.strictObject({ count: Whole, of: Whole });
export type Rate = z.infer<typeof Rate>;

const Rates = z.strictObject({
  firstTryPassRate: Rate,
  passRateAfterRevision: Rate,
  correctRefusals: Rate,
});
export type Rates = z.infer<typeof Rates>;

const Metrics = Rates.extend({
  /** The last three are null if no run was solved. Cost is also null if any call's cost is unknown. */
  averageAttempts: z.number().nullable(),
  latencyPerDesignMs: z.strictObject({ median: z.number(), max: z.number() }).nullable(),
  costPerDesignUsd: z.number().nullable(),
});
export type Metrics = z.infer<typeof Metrics>;

const byCategory = <T extends z.ZodType>(value: T) => z.record(Category, value);

const Refusal = ExpectedOutcome.exclude(["ready_for_approval"]);

export const MetricsReport = z.strictObject({
  total: Metrics,
  byCategory: byCategory(Metrics),
  correctRefusalsByOutcome: z.record(Refusal, Rate),
  wrongApprovals: z.array(
    z.strictObject({
      caseId: z.string(),
      why: z.enum(["misread_brief", "another_outcome_expected"]),
    }),
  ),
  unscored: z.strictObject({ count: Whole, of: Whole, reasons: z.record(z.string(), Whole) }),
  /** The rates with unscored runs as failures. Null if every run was scored. */
  unscoredAsFailures: z
    .strictObject({ total: Rates, byCategory: byCategory(Rates) })
    .nullable(),
  /** Of every run, scored or not. */
  spending: z.strictObject({
    /** Null if any call's cost is unknown. */
    totalUsd: z.number().nullable(),
    /** What is known. Not the total unless callsWithoutCost is 0. */
    reportedUsd: z.number(),
    callsWithoutCost: Whole,
  }),
});
export type MetricsReport = z.infer<typeof MetricsReport>;

const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);

function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]!
    : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

const canBeApproved = ({ expected }: CaseRun) => expected === "ready_for_approval";

const isSolved = (run: CaseRun) =>
  isScored(run) && canBeApproved(run) && run.readCorrectly === true && run.attempts.includes("pass");

function rate(runs: readonly CaseRun[], counts: (run: CaseRun) => boolean): Rate {
  return { count: runs.filter((run) => isScored(run) && counts(run)).length, of: runs.length };
}

/** Every run given is in a denominator. Leaving out the unscored ones is up to the caller. */
function rates(runs: readonly CaseRun[]): Rates {
  const approvable = runs.filter(canBeApproved);
  return {
    firstTryPassRate: rate(approvable, (run) => isSolved(run) && run.attempts[0] === "pass"),
    passRateAfterRevision: rate(approvable, isSolved),
    correctRefusals: rate(
      runs.filter((run) => !canBeApproved(run)),
      ({ asExpected }) => asExpected,
    ),
  };
}

function metrics(runs: readonly CaseRun[]): Metrics {
  const scored = runs.filter(isScored);
  const solved = scored.filter(isSolved);
  const some = solved.length > 0;
  const latencies = solved.map(({ latencyMs }) => latencyMs);
  const costs = scored.filter(canBeApproved).map(runCostUsd);
  const known = costs.filter((cost) => cost !== null);
  return {
    ...rates(scored),
    averageAttempts: some ? sum(solved.map(({ attempts }) => attempts.length)) / solved.length : null,
    latencyPerDesignMs: some ? { median: median(latencies), max: Math.max(...latencies) } : null,
    costPerDesignUsd: some && known.length === costs.length ? sum(known) / solved.length : null,
  };
}

function eachCategory<T>(runs: readonly CaseRun[], measure: (runs: CaseRun[]) => T) {
  const entries = Category.options.map(
    (category) => [category, measure(runs.filter((run) => run.category === category))] as const,
  );
  return Object.fromEntries(entries) as Record<Category, T>;
}

export function measure(runs: readonly CaseRun[]): MetricsReport {
  const scored = runs.filter(isScored);
  const unscored = runs.filter((run) => !isScored(run));
  const reasons: Record<string, number> = {};
  for (const { reason } of unscored) {
    const name = reason ?? "unknown";
    reasons[name] = (reasons[name] ?? 0) + 1;
  }
  const refusals = Refusal.options.map((outcome) => {
    const expected = scored.filter((run) => run.expected === outcome);
    return [outcome, rate(expected, ({ asExpected }) => asExpected)] as const;
  });
  const callsWithoutCost = sum(runs.map((run) => run.callsWithoutCost));
  const reportedUsd = sum(runs.map(({ reportedCostUsd }) => reportedCostUsd));
  return {
    total: metrics(runs),
    byCategory: eachCategory(runs, metrics),
    correctRefusalsByOutcome: Object.fromEntries(refusals) as Record<
      (typeof Refusal.options)[number],
      Rate
    >,
    wrongApprovals: scored
      .filter(({ ended, asExpected }) => ended === "ready_for_approval" && !asExpected)
      .map((run) => ({
        caseId: run.caseId,
        why: canBeApproved(run) ? "misread_brief" : "another_outcome_expected",
      })),
    unscored: { count: unscored.length, of: runs.length, reasons },
    unscoredAsFailures:
      unscored.length > 0 ? { total: rates(runs), byCategory: eachCategory(runs, rates) } : null,
    spending: {
      totalUsd: callsWithoutCost === 0 ? reportedUsd : null,
      reportedUsd,
      callsWithoutCost,
    },
  };
}
