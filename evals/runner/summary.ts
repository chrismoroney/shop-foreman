import { z } from "zod";
import { canonicalJson } from "@/approval/canonical-json";
import { CaseRun } from "./case-run";
import { measure, MetricsReport } from "./metrics";
import { MOCK_MODEL } from "./mock-model";

const Whole = z.number().int().nonnegative();

/** What one run saves. Real ones may be committed, so this holds no paths and no text from a model. */
export const Summary = z.strictObject({
  version: z.literal(1),
  /** True whenever anything but the real API answered. Such a file is never a result. */
  mock: z.boolean(),
  startedAt: z.iso.datetime(),
  finishedAt: z.iso.datetime(),
  /** The model that was asked for. */
  model: z.string().min(1),
  /** Null for the mock. */
  effort: z.string().nullable(),
  /** Null if git couldn't say. */
  commit: z.string().nullable(),
  /** True if the code that ran wasn't exactly that commit. */
  uncommittedChanges: z.boolean().nullable(),
  settings: z.strictObject({
    pilot: z.boolean(),
    /** What was asked for. Null if the option wasn't used. */
    cases: z.array(z.string()).nullable(),
    limit: Whole.nullable(),
    concurrency: Whole,
    maxCostUsd: z.number().nullable(),
    maxAttempts: Whole,
    maxOutputTokens: Whole,
    maxRetries: Whole,
  }),
  /** Null for the mock, which has no price. */
  prices: z
    .strictObject({
      checkedOn: z.iso.date(),
      inputUsdPerMTok: z.number(),
      outputUsdPerMTok: z.number(),
      source: z.url(),
    })
    .nullable(),
  /** How many cases the eval set had. */
  casesInSet: Whole,
  notStarted: z.array(z.string()),
  stoppedBy: z.enum(["max_cost", "interrupted", "runner_error"]).nullable(),
  metrics: MetricsReport,
  runs: z.array(CaseRun),
});
export type Summary = z.infer<typeof Summary>;

/** Reads a saved summary. Returns why it can't be used as a result, if it can't. */
export function readRealSummary(
  text: string,
): { ok: true; summary: Summary } | { ok: false; problem: string } {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, problem: "The file isn't JSON." };
  }
  // Looked at before anything else, so that a mock file is always called that.
  if (typeof json === "object" && json !== null && "mock" in json && json.mock !== false) {
    return { ok: false, problem: "This is a mock run. Its numbers say nothing about a model." };
  }
  const parsed = Summary.safeParse(json);
  if (!parsed.success) return { ok: false, problem: "The file isn't a summary that npm run eval saved." };
  const summary = parsed.data;
  if (summary.model === MOCK_MODEL || summary.runs.some(({ models }) => models.includes(MOCK_MODEL))) {
    return { ok: false, problem: "The mock answered in this run, although the file says it is real." };
  }
  if (canonicalJson(measure(summary.runs)) !== canonicalJson(summary.metrics)) {
    return { ok: false, problem: "The metrics don't match the cases in the file, so it was changed." };
  }
  return { ok: true, summary };
}
