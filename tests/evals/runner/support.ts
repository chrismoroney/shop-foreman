import { MAX_ATTEMPTS } from "@/agent/design-loop";
import type { CaseRun } from "../../../evals/runner/case-run";
import { measure } from "../../../evals/runner/metrics";
import type { Summary } from "../../../evals/runner/summary";

/** Made-up runs. By default a request that was solved at the first try for $0.10. */
export const madeUpRun = (change: Partial<CaseRun> = {}): CaseRun => ({
  caseId: "a",
  category: "buildable",
  expected: "ready_for_approval",
  ended: "ready_for_approval",
  reason: null,
  readCorrectly: true,
  asExpected: true,
  attempts: ["pass"],
  calls: 2,
  latencyMs: 10_000,
  reportedCostUsd: 0.1,
  callsWithoutCost: 0,
  models: ["claude-opus-5-6"],
  ...change,
});

/** Made up, in the form that a real run would have. Only ever used in memory or a temporary folder. */
export const madeUpSummary = (runs: CaseRun[], change: Partial<Summary> = {}): Summary => ({
  version: 1,
  mock: false,
  startedAt: "2027-01-05T10:00:00.000Z",
  finishedAt: "2027-01-05T10:05:00.000Z",
  model: "claude-opus-5-6",
  effort: "medium",
  commit: "0123456789abcdef0123456789abcdef01234567",
  uncommittedChanges: false,
  settings: {
    pilot: false,
    cases: null,
    limit: null,
    concurrency: 2,
    maxCostUsd: null,
    maxAttempts: MAX_ATTEMPTS,
    maxOutputTokens: 16_000,
    maxRetries: 2,
  },
  prices: {
    checkedOn: "2027-01-01",
    inputUsdPerMTok: 4,
    outputUsdPerMTok: 20,
    source: "https://platform.claude.com/docs/en/about-claude/pricing",
  },
  casesInSet: runs.length,
  notStarted: [],
  stoppedBy: null,
  metrics: measure(runs),
  runs,
  ...change,
});
