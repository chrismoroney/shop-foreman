import { missingFromDesign } from "@/domain/missing-data";
import { runChecks, type CheckReport, type ReviewInput } from "@/domain/run-checks";
import type { Design, Hardware, ProjectBrief } from "@/domain/schema";
import { describeFailure, describeIssues, describeResults, revisionProblems } from "./describe-problems";
import { proposeDesign } from "./propose-design";
import type {
  CallOptions,
  CallReport,
  ModelProvider,
  ProviderFailure,
  RevisionProblem,
  SchemaIssue,
  TokenUsage,
} from "./provider";

export const MAX_ATTEMPTS = 4;

export interface DesignLoopInput {
  brief: ProjectBrief;
  /** Null if the user doesn't know their hardware. */
  hardware: Hardware | null;
  /** The data files. */
  data: Omit<ReviewInput, "design" | "brief" | "hardware">;
}

/** One call to the model, and what code made of the reply. */
export type Attempt = { attempt: number; report: CallReport } & (
  | ({ status: "checked"; design: Design } & CheckReport)
  /** The reply was not a design. It uses up an attempt but gets no revision number. */
  | { status: "invalid"; issues: SchemaIssue[] }
  | { status: "provider_failure"; failure: ProviderFailure }
);

export interface LoopSummary {
  /** In order, including invalid replies and failed calls. */
  attempts: Attempt[];
  /** What is still wrong or unknown, in plain words. */
  unresolved: string[];
  totals: {
    attempts: number;
    latencyMs: number;
    /** Null if any call didn't report its usage, because a partial total would look too cheap. */
    usage: TokenUsage | null;
  };
}

/** Set by code from the check results. Nothing the model says can change it. */
export type LoopEnding =
  | { status: "ready_for_approval"; design: Design }
  /** Nothing failed, but data is missing that no revision can supply. */
  | { status: "cannot_verify"; design: Design }
  | { status: "not_solved" }
  /** Includes canceling, with the reason "canceled". */
  | { status: "provider_failure"; failure: ProviderFailure };

export type LoopOutcome = LoopSummary & LoopEnding;

export type LoopEvent =
  | { type: "attempt_started"; attempt: number; maxAttempts: number }
  | { type: "attempt_finished"; attempt: Attempt }
  | { type: "finished"; outcome: LoopOutcome };

export interface LoopOptions extends CallOptions {
  onEvent?: (event: LoopEvent) => void;
}

function addUp(attempts: readonly Attempt[]): LoopSummary["totals"] {
  const reports = attempts.map(({ report }) => report);
  return {
    attempts: attempts.length,
    latencyMs: reports.reduce((total, { latencyMs }) => total + latencyMs, 0),
    usage: reports.reduce<TokenUsage | null>(
      (total, { usage }) =>
        total &&
        usage && {
          inputTokens: total.inputTokens + usage.inputTokens,
          outputTokens: total.outputTokens + usage.outputTokens,
        },
      { inputTokens: 0, outputTokens: 0 },
    ),
  };
}

const canceled: ProviderFailure = { reason: "canceled", detail: "The design run was canceled." };

/**
 * The model proposes, the checks judge, and what failed goes back to the model,
 * for at most MAX_ATTEMPTS calls. An unusable reply counts as an attempt. Any
 * other provider failure ends the loop, so retrying a busy service is the adapter's job.
 */
export async function runDesignLoop(
  provider: ModelProvider,
  { brief, hardware, data }: DesignLoopInput,
  { signal, onEvent }: LoopOptions = {},
): Promise<LoopOutcome> {
  const { materials, stock } = data;
  const attempts: Attempt[] = [];
  let latest: { design: Design; problems: RevisionProblem[]; unresolved: string[] } | null = null;
  /** From the latest reply only. Empty if it was a design. */
  let issues: SchemaIssue[] = [];

  const finish = (ending: LoopEnding): LoopOutcome => {
    const unresolved = [
      ...(ending.status === "provider_failure" ? [describeFailure(ending.failure)] : []),
      ...(issues.length > 0 ? [describeIssues(issues)] : []),
      ...(latest?.unresolved ?? []),
    ];
    const outcome: LoopOutcome = { ...ending, attempts, unresolved, totals: addUp(attempts) };
    onEvent?.({ type: "finished", outcome });
    return outcome;
  };
  const record = (attempt: Attempt) => {
    attempts.push(attempt);
    onEvent?.({ type: "attempt_finished", attempt });
  };

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    if (signal?.aborted) return finish({ status: "provider_failure", failure: canceled });
    onEvent?.({ type: "attempt_started", attempt, maxAttempts: MAX_ATTEMPTS });

    const problems: RevisionProblem[] = [
      ...issues.map((issue) => ({ kind: "invalid_output" as const, ...issue })),
      ...(latest?.problems ?? []),
    ];
    const revise = problems.length > 0 ? { design: latest?.design ?? null, problems } : null;
    const reply = await proposeDesign(
      provider,
      { brief, hardware, materials, stock, revise },
      signal ? { signal } : {},
    );
    const { report } = reply;

    // Canceling wins over whatever came back, but the call still counts toward the totals.
    const failure = signal?.aborted ? canceled : reply.ok ? null : reply.failure;
    if (failure && failure.reason !== "invalid_output") {
      record({ attempt, report, status: "provider_failure", failure });
      return finish({ status: "provider_failure", failure });
    }
    if (!reply.ok) {
      const { detail, issues: found = [] } = reply.failure;
      issues = found.length > 0 ? found : [{ path: "", message: detail }];
      record({ attempt, report, status: "invalid", issues });
      continue;
    }

    issues = [];
    const design: Design = { ...reply.output, revision: (latest?.design.revision ?? 0) + 1 };
    const review: ReviewInput = { ...data, design, brief, hardware: hardware ? [hardware] : [] };
    const { results, verdict } = runChecks(review);
    latest = {
      design,
      problems: revisionProblems(results, missingFromDesign(review, results)),
      unresolved: describeResults(results),
    };
    record({ attempt, report, status: "checked", design, results, verdict });
    if (verdict.status === "pass") return finish({ status: "ready_for_approval", design });
    if (latest.problems.length === 0) return finish({ status: "cannot_verify", design });
  }
  return finish({ status: "not_solved" });
}
