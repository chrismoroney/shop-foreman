import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CallReport } from "@/agent/provider";
import { evalCases } from "../../../evals/cases";
import { runEval, type EvalOptions } from "../../../evals/runner/cli";
import { ceilingUsd, estimateFromRuns, pilotCases } from "../../../evals/runner/estimate";
import { mockModel } from "../../../evals/runner/mock-model";
import { runCases } from "../../../evals/runner/run-cases";
import { readRealSummary, Summary } from "../../../evals/runner/summary";
import { runTable } from "../../../evals/runner/table-cli";
import { madeUpRun, madeUpSummary } from "./support";

let resultsDir: string;
beforeEach(() => {
  resultsDir = mkdtempSync(join(tmpdir(), "evals-"));
});
afterEach(() => rmSync(resultsDir, { recursive: true }));

/** Each call costs 1,000 x $4 + 200 x $20 per million = $0.008. */
const priced: CallReport = {
  model: "claude-opus-5-6",
  latencyMs: 1_000,
  usage: { inputTokens: 1_000, outputTokens: 200 },
};

/** Stands in for the real connection, and counts how often it is asked for. */
const fakeConnect = (report = priced) =>
  vi.fn<NonNullable<EvalOptions["connect"]>>(() => ({
    ok: true,
    providerFor: (evalCase) => mockModel(evalCase, report),
  }));

async function run(args: string[], change: Partial<EvalOptions> = {}) {
  const lines: string[] = [];
  const connect = fakeConnect();
  const code = await runEval({
    args,
    env: {},
    print: (line) => lines.push(line),
    resultsDir,
    now: () => new Date("2027-01-05T10:00:00Z"),
    codeVersion: () => ({ commit: "abc", uncommittedChanges: false }),
    connect,
    ...change,
  });
  return { code, output: lines.join("\n"), connect: vi.mocked(change.connect ?? connect) };
}

const savedMock = (name = "mock-2027-01-05T10-00-00Z") =>
  Summary.parse(JSON.parse(readFileSync(join(resultsDir, "mock", `${name}.json`), "utf8")));

describe("without --yes", () => {
  it.each([[[]], [["--pilot"]], [["--limit", "2", "--max-cost", "1"]]])(
    "%j makes no calls and saves nothing",
    async (args) => {
      const { code, output, connect } = await run(args);
      expect(code).toBe(0);
      expect(connect).not.toHaveBeenCalled();
      expect(readdirSync(resultsDir)).toEqual([]);
      expect(output).toContain("Nothing was sent. Add --yes");
    },
  );

  it("prints the model, the cases, the estimate with its working, and the worst case", async () => {
    const { output } = await run(["--cases", "books-48"]);
    expect(output).toContain("Model: claude-opus-5-6, medium effort");
    expect(output).toContain("Cases: 1 of 30, 2 at a time");
    expect(output).toMatch(/Estimated cost: about \$\d+\.\d\d BEFORE thinking/);
    expect(output).toContain("How: 2 calls");
    expect(output).toContain("2.5 characters a token");
    // No follow-ups, so 1 + 4 calls, each sent 3 times: 15 x $0.488 = $7.32.
    expect(output).toContain("Worst case: $7.32. That is 5 calls, each sent 3 times");
  });

  it("uses the cost of a real run once there is one", async () => {
    const real = madeUpSummary([madeUpRun({ reportedCostUsd: 0.25 })]);
    writeFileSync(join(resultsDir, "2027-01-04T10-00-00Z.json"), JSON.stringify(real));
    const { output } = await run(["--cases", "books-48,mugs-36"]);
    expect(output).toContain("about $0.50, from the real run in 2027-01-04T10-00-00Z.json");
    expect(output).toContain("2 ready_for_approval x $0.2500, the average of 1 measured run(s)");
    // It has nothing on the other outcomes, so it can't be used for the whole set.
    expect((await run([])).output).toContain("BEFORE thinking");
  });
});

describe("refuses to run", () => {
  it.each(["true", "1", "false", ""])("when CI is %j, even with --yes or --mock", async (CI) => {
    for (const args of [["--yes"], ["--mock"], []]) {
      const { code, output, connect } = await run(args, { env: { CI } });
      expect(code).toBe(1);
      expect(output).toMatch(/never run in CI/);
      expect(connect).not.toHaveBeenCalled();
    }
    expect(readdirSync(resultsDir)).toEqual([]);
  });

  it.each([
    [["--yes", "--fast"], /Usage/],
    [["--yes", "books-48"], /Usage/],
    [["--yes", "--cases", "books-48,nope"], /No case is called nope/],
    [["--yes", "--limit", "0"], /--limit has to be a whole number above 0/],
    [["--yes", "--concurrency", "1.5"], /--concurrency has to be/],
    [["--yes", "--max-cost", "lots"], /--max-cost has to be/],
    [["--yes", "--pilot", "--limit", "3"], /--pilot picks its own cases/],
  ])("with %j", async (args, words) => {
    const { code, output, connect } = await run(args);
    expect(code).toBe(1);
    expect(output).toMatch(words);
    expect(connect).not.toHaveBeenCalled();
  });

  it("without a price for the model", async () => {
    const { code, output, connect } = await run(["--yes"], { env: { SHOP_FOREMAN_MODEL: "other" } });
    expect(code).toBe(1);
    expect(output).toContain("no price");
    expect(connect).not.toHaveBeenCalled();
  });

  it("without a key", async () => {
    const lines: string[] = [];
    const code = await runEval({ args: ["--yes"], env: {}, print: (line) => lines.push(line), resultsDir });
    expect(code).toBe(1);
    expect(lines.at(-1)).toMatch(/Nothing was sent. No Claude API key/);
    expect(readdirSync(resultsDir)).toEqual([]);
  });
});

describe("the mock", () => {
  it("gets every case right, and never connects, even with --yes", async () => {
    const { code, output, connect } = await run(["--mock", "--yes"]);
    expect(code).toBe(0);
    expect(connect).not.toHaveBeenCalled();
    expect(output).toMatch(/^MOCK RUN of 30 cases/);
    const { metrics, mock, model, effort, runs } = savedMock();
    expect({ mock, model, effort }).toEqual({ mock: true, model: "mock", effort: null });
    expect(metrics.total).toMatchObject({
      firstTryPassRate: { count: 14, of: 14 },
      correctRefusals: { count: 16, of: 16 },
    });
    // In the order of the cases, although they ran two at a time.
    expect(runs.map(({ caseId }) => caseId)).toEqual(evalCases.map(({ id }) => id));
    const raw = join(resultsDir, "raw", "mock-2027-01-05T10-00-00Z");
    expect(readdirSync(raw)).toHaveLength(30);
    expect(readFileSync(join(raw, "books-48.json"), "utf8")).toContain(evalCases[0]!.message);
  });
});

describe("a run with --yes", () => {
  it("saves what it ran with, and marks it as mock because the connection was replaced", async () => {
    const { code } = await run(["--yes", "--limit", "3", "--concurrency", "1", "--max-cost", "9"]);
    expect(code).toBe(0);
    expect(readdirSync(resultsDir).sort()).toEqual(["mock", "raw"]);
    const summary = savedMock();
    expect(summary).toMatchObject({
      mock: true,
      model: "claude-opus-5-6",
      effort: "medium",
      commit: "abc",
      settings: { limit: 3, concurrency: 1, maxCostUsd: 9, maxAttempts: 4, maxRetries: 2 },
      prices: { checkedOn: "2027-01-01", inputUsdPerMTok: 4, outputUsdPerMTok: 20 },
      casesInSet: 30,
      notStarted: [],
      stoppedBy: null,
    });
    expect(summary.runs).toHaveLength(3);
  });

  it("starts no more cases once the cap is reached", async () => {
    // books-48 makes 2 calls for $0.016, under the cap. mugs-36 makes 4 more, which brings it to $0.048.
    const { code, output } = await run(["--yes", "--concurrency", "1", "--max-cost", "0.02"]);
    expect(code).toBe(0);
    const { runs, notStarted, stoppedBy, metrics } = savedMock();
    expect(runs.map(({ caseId }) => caseId)).toEqual(["books-48", "mugs-36"]);
    expect(notStarted).toHaveLength(28);
    expect(stoppedBy).toBe("max_cost");
    expect(metrics.spending.totalUsd).toBeCloseTo(0.048, 10);
    expect(output).toContain("Not started (max_cost): photo-ledge-24");
  });

  it("stops at exactly the cap", async () => {
    await run(["--yes", "--concurrency", "1", "--max-cost", "0.016"]);
    expect(savedMock().runs).toHaveLength(1);
  });

  it("counts an unknown cost as the worst case for the cap, and reports it as unknown", async () => {
    // 2 calls, each at most 3 x $0.488 = $1.464.
    const connect = fakeConnect({ ...priced, usage: null });
    await run(["--yes", "--concurrency", "1", "--max-cost", "2.9"], { connect });
    const { runs, metrics } = savedMock();
    expect(runs).toHaveLength(1);
    expect(metrics.spending).toEqual({ totalUsd: null, reportedUsd: 0, callsWithoutCost: 2 });
  });

  it("stops after a crash, and still saves a summary", async () => {
    const connect: EvalOptions["connect"] = () => ({
      ok: true,
      providerFor: (evalCase) => ({
        ...mockModel(evalCase, priced),
        proposeDesign: () => Promise.reject(new Error("a bug")),
      }),
    });
    const { code } = await run(["--yes", "--concurrency", "1"], { connect });
    expect(code).toBe(1);
    expect(savedMock()).toMatchObject({
      stoppedBy: "runner_error",
      metrics: { unscored: { count: 1, of: 1, reasons: { runner_error: 1 } } },
    });
  });
});

describe("the pilot", () => {
  it("runs one case for each outcome and scales the cost up", async () => {
    const { output } = await run(["--pilot", "--yes"]);
    const { runs, settings } = savedMock("mock-2027-01-05T10-00-00Z-pilot");
    expect(settings.pilot).toBe(true);
    expect(runs.map(({ expected }) => expected)).toEqual([
      "ready_for_approval",
      "needs_information",
      "cannot_verify",
      "not_solvable",
    ]);
    // At $0.008 a call, times the number of cases with each outcome.
    const [ready, needs, cannot, never] = runs.map(({ calls }) => calls) as [number, number, number, number];
    const usd = 0.008 * (14 * ready + 6 * needs + 4 * cannot + 6 * never);
    const shown = Number(/full run: about \$([\d.]+)/.exec(output)?.[1]);
    expect(shown).toBeGreaterThanOrEqual(usd - 1e-9);
    expect(shown).toBeLessThan(usd + 0.011);
  });

  it("works out the full cost by hand, outcome by outcome", () => {
    const runs = [
      madeUpRun({ reportedCostUsd: 0.1 }),
      madeUpRun({ reportedCostUsd: 0.3 }),
      // Cut short by the service, so it doesn't count.
      madeUpRun({ reportedCostUsd: 0.01, ended: "provider_error", reason: "timeout" }),
      madeUpRun({ expected: "needs_information", reportedCostUsd: 0.05 }),
      madeUpRun({ expected: "cannot_verify", reportedCostUsd: 0.2 }),
      madeUpRun({ expected: "not_solvable", reportedCostUsd: 0.5 }),
    ];
    // 14 x (0.10 + 0.30) / 2 + 6 x 0.05 + 4 x 0.20 + 6 x 0.50 = 2.8 + 0.3 + 0.8 + 3.0 = 6.9.
    expect(estimateFromRuns(runs, evalCases)?.costUsd).toBeCloseTo(6.9, 10);
    expect(estimateFromRuns(runs.slice(0, 5), evalCases)).toBeNull();
    const unknown = runs.map((run) => ({ ...run, callsWithoutCost: 1 }));
    expect(estimateFromRuns(unknown, evalCases)).toBeNull();
  });

  it("is part of the eval set", () => expect(pilotCases(evalCases)).toHaveLength(4));
});

describe("running several at a time", () => {
  const base = { maxCostUsd: null, spendingOf: () => 0, onFinished: () => {} };

  it("never runs more than asked", async () => {
    let running = 0;
    let most = 0;
    const result = await runCases({
      ...base,
      cases: evalCases,
      concurrency: 3,
      providerFor: (evalCase) => {
        most = Math.max(most, ++running);
        return mockModel(evalCase);
      },
      onFinished: () => void (running -= 1),
    });
    expect(result.runs).toHaveLength(30);
    expect(most).toBe(3);
  });

  it("finishes the running cases when interrupted", async () => {
    const interrupt = new AbortController();
    const result = await runCases({
      ...base,
      cases: evalCases,
      concurrency: 2,
      providerFor: (evalCase) => mockModel(evalCase),
      onFinished: () => interrupt.abort(),
      signal: interrupt.signal,
    });
    expect(result.stoppedBy).toBe("interrupted");
    expect(result.runs.length).toBeGreaterThan(0);
    expect(result.runs.length + result.notStarted.length).toBe(30);
  });

  it("has a ceiling that covers every follow-up, attempt and retry", () => {
    const mugs = evalCases.find(({ id }) => id === "mugs-36")!;
    // 1 message + 2 follow-ups + 4 attempts = 7 calls, sent 3 times: 21 x $0.488 = $10.248.
    expect(mugs.followUps).toHaveLength(2);
    expect(ceilingUsd("claude-opus-5-6", [mugs])).toBeCloseTo(10.248, 10);
  });
});

describe("the table command", () => {
  const table = (content: string) => {
    const file = join(resultsDir, "summary.json");
    writeFileSync(file, content);
    const out: string[] = [];
    const errors: string[] = [];
    const code = runTable([file], (line) => out.push(line), (line) => errors.push(line));
    return { code, out: out.join("\n"), errors: errors.join("\n") };
  };

  it("prints a real summary, without the path it was read from", () => {
    const { code, out } = table(JSON.stringify(madeUpSummary([madeUpRun()])));
    expect(code).toBe(0);
    expect(out).toContain("| All | 100% (1 of 1) |");
    expect(out).toContain("`evals/results/summary.json`");
    expect(out).not.toContain(resultsDir);
  });

  it("refuses a mock run, also with its mark removed", async () => {
    await run(["--mock", "--limit", "1"]);
    const summary = savedMock();
    const { mock: _mock, ...unmarked } = summary;
    for (const change of [summary, unmarked, { ...summary, mock: false }, { ...summary, mock: false, model: "claude-opus-5-6" }]) {
      const { code, out, errors } = table(JSON.stringify(change));
      expect(code).toBe(1);
      expect(out).toBe("");
      expect(errors).toMatch(/^No table\./);
    }
    expect(table(JSON.stringify(summary)).errors).toContain("mock run");
  });

  it("refuses changed metrics and anything that isn't a summary", () => {
    const summary = madeUpSummary([madeUpRun({ attempts: ["fail", "pass"] })]);
    summary.metrics.total.firstTryPassRate.count = 1;
    const read = readRealSummary(JSON.stringify(summary));
    expect(read.ok ? "accepted" : read.problem).toContain("so it was changed");
    expect(table("{}").code).toBe(1);
    expect(table("not JSON").errors).toContain("isn't JSON");
    expect(runTable([], () => {}, () => {})).toBe(1);
    expect(existsSync(join(resultsDir, "mock"))).toBe(false);
  });
});
