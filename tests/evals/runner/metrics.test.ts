import { describe, expect, it } from "vitest";
import { measure } from "../../../evals/runner/metrics";
import { readmeTable, reportLines } from "../../../evals/runner/report";
import { madeUpRun as run, madeUpSummary } from "./support";

/**
 * Nine made-up runs, worked by hand.
 *
 * Expected to be approved and scored: a, b, c, d.
 *   First try: a. After revision: a and b. c passed for a misread brief, and d was cut off.
 *   Attempts of a and b: 1 + 3 = 4, over 2 solved = 2.
 *   Latency of a and b: 10 s and 30 s. Median 20 s, maximum 30 s. c's 99 s isn't in it.
 *   Cost of a, b, c and d: 0.10 + 0.30 + 0.20 + 0.40 = 1.00, over 2 solved = 0.50.
 * Expected to end another way and scored: e, f, g, h. Right: e and g.
 * Not scored: i. Counted as a failure it makes the pass rates 1 of 5 and 2 of 5.
 */
const runs = [
  run({ caseId: "a" }),
  run({
    caseId: "b",
    attempts: ["fail", "invalid", "pass"],
    latencyMs: 30_000,
    reportedCostUsd: 0.3,
  }),
  run({
    caseId: "c",
    readCorrectly: false,
    asExpected: false,
    latencyMs: 99_000,
    reportedCostUsd: 0.2,
  }),
  run({
    caseId: "d",
    category: "incomplete",
    ended: "model_failure",
    reason: "truncated",
    asExpected: false,
    attempts: ["fail", "failed_call"],
    reportedCostUsd: 0.4,
  }),
  run({
    caseId: "e",
    category: "incomplete",
    expected: "needs_information",
    ended: "needs_information",
    readCorrectly: null,
    attempts: [],
  }),
  run({
    caseId: "f",
    category: "contradictory",
    expected: "needs_information",
    readCorrectly: false,
    asExpected: false,
  }),
  run({
    caseId: "g",
    category: "impossible",
    expected: "not_solvable",
    ended: "not_solved",
    attempts: ["fail", "fail", "fail", "fail"],
  }),
  run({
    caseId: "h",
    category: "hardware_data",
    expected: "cannot_verify",
    ended: "not_solved",
    asExpected: false,
    attempts: ["fail", "fail", "fail", "fail"],
  }),
  run({
    caseId: "i",
    ended: "provider_error",
    reason: "rate_limited",
    asExpected: false,
    attempts: ["fail", "failed_call"],
    callsWithoutCost: 1,
  }),
];

describe("the metrics of the hand-worked set", () => {
  const report = measure(runs);

  it("match in total", () => {
    const { costPerDesignUsd, ...others } = report.total;
    expect(others).toEqual({
      firstTryPassRate: { count: 1, of: 4 },
      passRateAfterRevision: { count: 2, of: 4 },
      correctRefusals: { count: 2, of: 4 },
      averageAttempts: 2,
      latencyPerDesignMs: { median: 20_000, max: 30_000 },
    });
    expect(costPerDesignUsd).toBeCloseTo(0.5, 10);
  });

  it("match by category", () => {
    // buildable: a, b and c, so (0.10 + 0.30 + 0.20) / 2 = 0.30.
    expect(report.byCategory.buildable).toMatchObject({
      firstTryPassRate: { count: 1, of: 3 },
      passRateAfterRevision: { count: 2, of: 3 },
      correctRefusals: { count: 0, of: 0 },
    });
    expect(report.byCategory.buildable.costPerDesignUsd).toBeCloseTo(0.3, 10);
    expect(report.byCategory.incomplete).toEqual({
      firstTryPassRate: { count: 0, of: 1 },
      passRateAfterRevision: { count: 0, of: 1 },
      correctRefusals: { count: 1, of: 1 },
      averageAttempts: null,
      latencyPerDesignMs: null,
      costPerDesignUsd: null,
    });
  });

  it("split the correct refusals by outcome", () => {
    expect(report.correctRefusalsByOutcome).toEqual({
      needs_information: { count: 1, of: 2 },
      cannot_verify: { count: 0, of: 1 },
      not_solvable: { count: 1, of: 1 },
    });
  });

  it("list both kinds of wrong approval", () => {
    expect(report.wrongApprovals).toEqual([
      { caseId: "c", why: "misread_brief" },
      { caseId: "f", why: "another_outcome_expected" },
    ]);
  });

  it("leave out the provider error, and also show it as a failure", () => {
    expect(report.unscored).toEqual({ count: 1, of: 9, reasons: { rate_limited: 1 } });
    expect(report.unscoredAsFailures?.total).toEqual({
      firstTryPassRate: { count: 1, of: 5 },
      passRateAfterRevision: { count: 2, of: 5 },
      correctRefusals: { count: 2, of: 4 },
    });
    expect(report.unscoredAsFailures?.byCategory.buildable.passRateAfterRevision).toEqual({
      count: 2,
      of: 4,
    });
  });

  it("don't give a total when one call's cost is unknown", () => {
    // 0.10 + 0.30 + 0.20 + 0.40 + five times 0.10.
    expect(report.spending).toMatchObject({ totalUsd: null, callsWithoutCost: 1 });
    expect(report.spending.reportedUsd).toBeCloseTo(1.5, 10);
  });
});

describe("the edges", () => {
  it("has no rate and no percentage without runs", () => {
    const report = measure([]);
    expect(report.total).toEqual({
      firstTryPassRate: { count: 0, of: 0 },
      passRateAfterRevision: { count: 0, of: 0 },
      correctRefusals: { count: 0, of: 0 },
      averageAttempts: null,
      latencyPerDesignMs: null,
      costPerDesignUsd: null,
    });
    expect(report.unscoredAsFailures).toBeNull();
    const text = reportLines(madeUpSummary([])).join("\n");
    expect(text).toContain("First-try pass rate: n/a (0 of 0)");
    expect(text).not.toMatch(/NaN|Infinity/);
  });

  it("counts only failures if every run had a provider error", () => {
    const failed = run({ ended: "provider_error", reason: "timeout", asExpected: false, attempts: [] });
    const report = measure([failed, failed]);
    expect(report.total.passRateAfterRevision).toEqual({ count: 0, of: 0 });
    expect(report.unscoredAsFailures?.total.passRateAfterRevision).toEqual({ count: 0, of: 2 });
  });

  it("has an unknown cost per design if a failed run's cost is unknown", () => {
    const unsolved = run({ ended: "not_solved", asExpected: false, attempts: ["fail"], callsWithoutCost: 1 });
    const { total } = measure([run(), unsolved]);
    expect(total.costPerDesignUsd).toBeNull();
    expect(total.averageAttempts).toBe(1);
  });

  it("takes the middle latency of an odd number", () => {
    const report = measure([40_000, 10_000, 20_000].map((latencyMs) => run({ latencyMs })));
    expect(report.total.latencyPerDesignMs).toEqual({ median: 20_000, max: 40_000 });
  });
});

describe("the README table", () => {
  const text = readmeTable(madeUpSummary(runs), "made-up.json");

  it("puts counts next to every percentage", () => {
    const rates = text.match(/\d+%[^|,]*/g) ?? [];
    expect(rates.length).toBeGreaterThan(20);
    for (const rate of rates) expect(rate).toMatch(/^\d+% \(\d+ of \d+\)/);
  });

  it("says what was run and how it went", () => {
    expect(text).toContain("Run on 2027-01-05 with `claude-opus-5-6` at medium effort, commit `0123456`. 9 of 9 cases.");
    expect(text).toContain(
      "| All | 25% (1 of 4) | 50% (2 of 4) | 50% (2 of 4) | 2.00 | 20.0 s / 30.0 s | $0.5000 |",
    );
    expect(text).toContain("| incomplete | 0% (0 of 1) | 0% (0 of 1) | 100% (1 of 1) | none solved | none solved | none solved |");
    expect(text).toContain("| impossible | n/a (0 of 0) | n/a (0 of 0) | 100% (1 of 1) | n/a | n/a | n/a |");
    expect(text).toContain("| All | 20% (1 of 5) | 40% (2 of 5) | 50% (2 of 4) |");
    expect(text).toContain("Wrong approvals: 2: c (misread_brief), f (another_outcome_expected)");
    expect(text).toContain("provider errors: 1 of 9 (1 rate_limited)");
    expect(text).toContain("Total spent: unknown. 1 call(s) have no known cost.");
  });

  it("says when the run was partial or the code wasn't committed", () => {
    const partial = madeUpSummary(runs, { casesInSet: 30, uncommittedChanges: true });
    expect(readmeTable(partial, "x.json")).toMatch(/with uncommitted .* 9 of 30 cases\. \*\*This is a partial run/);
  });

  it("is never made from a mock run", () => {
    expect(() => readmeTable(madeUpSummary(runs, { mock: true }), "x.json")).toThrow(/mock/);
    expect(reportLines(madeUpSummary(runs, { mock: true }))[0]).toMatch(/^MOCK RUN/);
  });
});
