import { Category } from "../schema";
import type { Metrics, MetricsReport, Rate, Rates } from "./metrics";
import type { Summary } from "./summary";

export const dollars = (usd: number): string => `$${usd.toFixed(4)}`;
const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;

/** Always with its counts. With nothing to count there is no percentage. */
export const formatRate = ({ count, of }: Rate): string =>
  `${of === 0 ? "n/a" : `${Math.round((100 * count) / of)}%`} (${count} of ${of})`;

/** A number that is defined only for solved runs. */
function perDesign<T>({ passRateAfterRevision }: Metrics, value: T | null, show: (value: T) => string) {
  if (passRateAfterRevision.of === 0) return "n/a";
  if (passRateAfterRevision.count === 0) return "none solved";
  return value === null ? "unknown" : show(value);
}

const rateCells = ({ firstTryPassRate, passRateAfterRevision, correctRefusals }: Rates): string[] =>
  [firstTryPassRate, passRateAfterRevision, correctRefusals].map(formatRate);

const cells = (metrics: Metrics): string[] => [
  ...rateCells(metrics),
  perDesign(metrics, metrics.averageAttempts, (value) => value.toFixed(2)),
  perDesign(
    metrics,
    metrics.latencyPerDesignMs,
    ({ median, max }) => `${seconds(median)} / ${seconds(max)}`,
  ),
  perDesign(metrics, metrics.costPerDesignUsd, dollars),
];

const rateNames = ["First-try pass rate", "Pass rate after revision", "Correct refusals"];
const names = [
  ...rateNames,
  "Average attempts",
  "Latency per design, median / max",
  "Cost per design",
];

const groups = <T>({ total, byCategory }: { total: T; byCategory: Record<Category, T> }) => [
  { name: "All", value: total },
  ...Category.options.map((name) => ({ name, value: byCategory[name] })),
];

const spendingText = ({ totalUsd, reportedUsd, callsWithoutCost }: MetricsReport["spending"]) =>
  totalUsd === null
    ? `unknown. ${callsWithoutCost} call(s) have no known cost. The others cost ${dollars(reportedUsd)}`
    : dollars(totalUsd);

/** What has to be read next to the rates. */
function notes(metrics: MetricsReport): string[] {
  const { wrongApprovals, unscored, correctRefusalsByOutcome, spending } = metrics;
  const refusals = Object.entries(correctRefusalsByOutcome).map(
    ([outcome, rate]) => `${outcome} ${formatRate(rate)}`,
  );
  const approvals = wrongApprovals.map(({ caseId, why }) => `${caseId} (${why})`);
  const reasons = Object.entries(unscored.reasons).map(([reason, count]) => `${count} ${reason}`);
  return [
    `Correct refusals by expected outcome: ${refusals.join(", ")}`,
    `Wrong approvals: ${approvals.length === 0 ? "none" : `${approvals.length}: ${approvals.join(", ")}`}`,
    `Runs not scored because of provider errors: ${unscored.count} of ${unscored.of}${reasons.length > 0 ? ` (${reasons.join(", ")})` : ""}`,
    `Total spent: ${spendingText(spending)}`,
  ];
}

const STRICT = "With unscored runs counted as failures";

/** For the terminal. Not a table, so that it can't be pasted as one. */
export function reportLines({ mock, metrics }: Summary): string[] {
  const block = (title: string, labels: string[], values: string[]) => [
    title,
    ...labels.map((label, i) => `  ${label}: ${values[i]}`),
  ];
  return [
    ...(mock ? ["MOCK RUN. No model was called, so these numbers are not results.", ""] : []),
    ...groups(metrics).flatMap(({ name, value }) => block(name, names, cells(value))),
    ...(metrics.unscoredAsFailures
      ? groups(metrics.unscoredAsFailures).flatMap(({ name, value }) =>
          block(`${STRICT}: ${name}`, rateNames, rateCells(value)),
        )
      : []),
    ...notes(metrics),
  ];
}

const row = (values: readonly string[]): string => `| ${values.join(" | ")} |`;
const table = (head: readonly string[], rows: readonly string[][]): string[] => [
  row(head),
  row(head.map(() => "---")),
  ...rows.map(row),
];

/** Only for a summary that readRealSummary accepted. It refuses a mock one again, to be safe. */
export function readmeTable(summary: Summary, fileName: string): string {
  if (summary.mock) throw new Error("A mock run can't become a table of results.");
  const { metrics, runs, casesInSet, model, effort, commit, prices, startedAt } = summary;
  const version = commit ? `commit \`${commit.slice(0, 7)}\`` : "an unknown commit";
  return [
    `Run on ${startedAt.slice(0, 10)} with \`${model}\` at ${effort ?? "unknown"} effort, ${version}${summary.uncommittedChanges === false ? "" : " with uncommitted or unknown changes"}. ${runs.length} of ${casesInSet} cases.${runs.length < casesInSet ? " **This is a partial run.**" : ""}`,
    "",
    ...table(
      ["Cases", ...names],
      groups(metrics).map(({ name, value }) => [name, ...cells(value)]),
    ),
    "",
    ...(metrics.unscoredAsFailures
      ? [
          `${STRICT}:`,
          "",
          ...table(
            ["Cases", ...rateNames],
            groups(metrics.unscoredAsFailures).map(({ name, value }) => [name, ...rateCells(value)]),
          ),
          "",
        ]
      : []),
    ...notes(metrics).map((note) => `- ${note}`),
    `- Costs use list prices checked on ${prices?.checkedOn ?? "an unknown date"}. Source: \`evals/results/${fileName}\``,
  ].join("\n");
}
