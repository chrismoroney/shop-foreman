import type { CallReport, ModelProvider } from "@/agent/provider";
import type { EvalCase } from "../schema";
import type { CaseRun } from "./case-run";
import { playCase, type Transcript } from "./play-case";

export type StopReason = "max_cost" | "interrupted" | "runner_error";

export interface RunCasesOptions {
  cases: readonly EvalCase[];
  providerFor: (evalCase: EvalCase) => ModelProvider;
  concurrency: number;
  /** Null for no cap. */
  maxCostUsd: number | null;
  /** What a call adds to the spending that the cap looks at. */
  spendingOf: (report: CallReport) => number;
  /** Called after each case, with the spending so far. */
  onFinished: (transcript: Transcript, spentUsd: number) => Promise<void> | void;
  /** Aborting it starts no more cases. The ones that are running finish. */
  signal?: AbortSignal | undefined;
}

export interface RunCasesResult {
  /** In the order of the cases, whichever finished first. */
  runs: CaseRun[];
  notStarted: string[];
  /** Why not every case was run, or null if every one was. */
  stoppedBy: StopReason | null;
}

/** Plays the cases, a few at a time. Spending is counted call by call, and checked before each case. */
export async function runCases({
  cases,
  providerFor,
  concurrency,
  maxCostUsd,
  spendingOf,
  onFinished,
  signal,
}: RunCasesOptions): Promise<RunCasesResult> {
  const finished = new Map<string, CaseRun>();
  let started = 0;
  let spentUsd = 0;
  let crashed = false;

  const whyStop = (): StopReason | null => {
    if (crashed) return "runner_error";
    if (signal?.aborted) return "interrupted";
    return maxCostUsd !== null && spentUsd >= maxCostUsd ? "max_cost" : null;
  };
  const work = async () => {
    while (started < cases.length && !whyStop()) {
      const evalCase = cases[started++]!;
      try {
        const transcript = await playCase(evalCase, providerFor(evalCase), (report) => {
          spentUsd += spendingOf(report);
        });
        finished.set(evalCase.id, transcript.run);
        // A bug would probably hit the next cases too, and they cost money.
        if (transcript.crash !== null) crashed = true;
        await onFinished(transcript, spentUsd);
      } catch {
        // Saving the transcript failed. The result is kept, and the summary can still be written.
        crashed = true;
      }
    }
  };
  await Promise.all(Array.from({ length: concurrency }, work));

  const notStarted = cases.slice(started).map(({ id }) => id);
  return {
    runs: cases.flatMap(({ id }) => finished.get(id) ?? []),
    notStarted,
    stoppedBy: crashed || notStarted.length > 0 ? whyStop() : null,
  };
}
