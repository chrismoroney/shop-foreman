import { runDesignLoop, type Attempt, type LoopOutcome } from "@/agent/design-loop";
import { usageCostUsd } from "@/agent/model-cost";
import type {
  CallReport,
  ExtractBriefRequest,
  ModelProvider,
  ProposeDesignRequest,
  ProviderResult,
} from "@/agent/provider";
import { checkData } from "@/data";
import { finishBrief, type FinishedBrief } from "@/domain/intake";
import { converse, readCorrectly, type Conversation } from "../conversation";
import type { EvalCase } from "../schema";
import { endingFor, type CaseRun, type Reason } from "./case-run";

type RecordedCall = { result: ProviderResult } & (
  | { job: "extractBrief"; request: ExtractBriefRequest }
  | { job: "proposeDesign"; request: ProposeDesignRequest }
);

/** Everything that was said, for the ignored raw folder. */
export interface Transcript {
  run: CaseRun;
  evalCase: EvalCase;
  calls: RecordedCall[];
  conversation: Conversation | null;
  outcome: LoopOutcome | null;
  /** Set only if our own code crashed. */
  crash: string | null;
}

/** Passes calls on unchanged and keeps what was sent and what came back. */
function recordCalls(
  provider: ModelProvider,
  calls: RecordedCall[],
  onCall: (report: CallReport) => void,
): ModelProvider {
  const keep = (call: RecordedCall): ProviderResult => {
    calls.push(call);
    onCall(call.result.report);
    return call.result;
  };
  return {
    extractBrief: async (request, options) =>
      keep({ job: "extractBrief", request, result: await provider.extractBrief(request, options) }),
    proposeDesign: async (request, options) =>
      keep({ job: "proposeDesign", request, result: await provider.proposeDesign(request, options) }),
  };
}

const sameItems = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((item) => b.includes(item));

const attemptResult = (attempt: Attempt): CaseRun["attempts"][number] => {
  if (attempt.status === "checked") return attempt.verdict.status;
  return attempt.status === "invalid" ? "invalid" : "failed_call";
};

/** The "Expected outcomes" table in evals/README.md. */
function endedAsExpected(
  { expected }: EvalCase,
  finished: FinishedBrief,
  readRight: boolean,
  outcome: LoopOutcome | null,
): boolean {
  if (expected.outcome === "needs_information") {
    return !finished.ok && sameItems(finished.missing.map(({ field }) => field), expected.missing);
  }
  if (!readRight || !outcome) return false;
  switch (expected.outcome) {
    case "ready_for_approval":
      return outcome.status === "ready_for_approval";
    case "not_solvable":
      return outcome.status === "not_solved";
    case "cannot_verify": {
      const last = outcome.attempts.at(-1);
      return (
        outcome.status === "cannot_verify" &&
        last?.status === "checked" &&
        sameItems(last.verdict.unverified, expected.unverified)
      );
    }
  }
}

/**
 * One case from the first message to the end, through the intake and the loop
 * that the app uses. It never throws, so a crash can't lose calls that were paid for.
 */
export async function playCase(
  evalCase: EvalCase,
  provider: ModelProvider,
  onCall: (report: CallReport) => void = () => {},
): Promise<Transcript> {
  const calls: RecordedCall[] = [];
  const recorded = recordCalls(provider, calls, onCall);
  let conversation: Conversation | null = null;
  let outcome: LoopOutcome | null = null;
  let crash: string | null = null;
  let readRight: boolean | null = null;
  let asExpected = false;
  let ended: CaseRun["ended"] = "needs_information";
  let reason: Reason | null = null;
  const stop = (why: Reason) => {
    reason = why;
    ended = endingFor(why);
  };

  try {
    conversation = await converse(recorded, evalCase);
    if (conversation.failure) {
      stop(conversation.failure.reason);
    } else {
      const finished = finishBrief(conversation.draft);
      if (finished.ok) {
        const { brief, hardware } = finished;
        readRight = readCorrectly(evalCase, { brief, hardware });
        outcome = await runDesignLoop(recorded, { brief, hardware, data: checkData });
        if (outcome.status === "provider_failure") stop(outcome.failure.reason);
        else ended = outcome.status;
      }
      asExpected = endedAsExpected(evalCase, finished, readRight ?? false, outcome);
    }
  } catch (error) {
    crash = error instanceof Error ? (error.stack ?? error.message) : String(error);
    asExpected = false;
    stop("runner_error");
  }

  const reports = calls.map(({ result }) => result.report);
  const costs = reports.map(({ model, usage }) => usageCostUsd(model, usage));
  const run: CaseRun = {
    caseId: evalCase.id,
    category: evalCase.category,
    expected: evalCase.expected.outcome,
    ended,
    reason,
    readCorrectly: readRight,
    asExpected,
    attempts: outcome?.attempts.map(attemptResult) ?? [],
    calls: calls.length,
    latencyMs: reports.reduce((total, { latencyMs }) => total + latencyMs, 0),
    reportedCostUsd: costs.reduce<number>((total, cost) => total + (cost ?? 0), 0),
    callsWithoutCost: costs.filter((cost) => cost === null).length,
    models: [...new Set(reports.map(({ model }) => model))],
  };
  return { run, evalCase, calls, conversation, outcome, crash };
}
