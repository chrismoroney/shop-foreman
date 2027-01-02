import { z } from "zod";
import type { FailureReason } from "@/agent/provider";
import { Category, type EvalCase } from "../schema";

/** "runner_error" is a crash in this project's own code. It says nothing about the model either. */
export type Reason = FailureReason | "runner_error";

/** The table under "Provider errors" in evals/README.md. */
const countsAs: Record<Reason, "model_failure" | "provider_error"> = {
  invalid_output: "model_failure",
  truncated: "model_failure",
  refused: "model_failure",
  authentication: "provider_error",
  rate_limited: "provider_error",
  unavailable: "provider_error",
  timeout: "provider_error",
  canceled: "provider_error",
  invalid_request: "provider_error",
  unknown: "provider_error",
  runner_error: "provider_error",
};

export const endingFor = (reason: Reason) => countsAs[reason];

const Count = z.number().int().nonnegative();

export const ExpectedOutcome = z.enum([
  "ready_for_approval",
  "needs_information",
  "cannot_verify",
  "not_solvable",
]) satisfies z.ZodType<EvalCase["expected"]["outcome"]>;
export type ExpectedOutcome = z.infer<typeof ExpectedOutcome>;

/**
 * What happened in one case, in the values that the metrics need. It is
 * published in the summary, so it holds no text from the model or the provider.
 */
export const CaseRun = z.strictObject({
  caseId: z.string().min(1),
  category: Category,
  expected: ExpectedOutcome,
  ended: z.enum([
    "ready_for_approval",
    "needs_information",
    "cannot_verify",
    "not_solved",
    /** The model answered, but not usably. Scored as a failure. */
    "model_failure",
    /** The service or our request failed. Not scored. */
    "provider_error",
  ]),
  /** Null unless the run ended in a failure or an error. */
  reason: z
    .custom<Reason>((value) => typeof value === "string" && Object.hasOwn(countsAs, value))
    .nullable(),
  /** Null if the intake never finished a brief. */
  readCorrectly: z.boolean().nullable(),
  /** True if the run ended exactly as evals/README.md says it should. */
  asExpected: z.boolean(),
  /** Each design request in order, including unusable replies and failed calls. */
  attempts: z.array(z.enum(["pass", "fail", "cannot_verify", "invalid", "failed_call"])),
  /** Calls that read a message and calls that asked for a design. */
  calls: Count,
  /** Added up over every call. */
  latencyMs: z.number().nonnegative(),
  /** From the calls whose cost is known. It is the run's cost only if callsWithoutCost is 0. */
  reportedCostUsd: z.number().nonnegative(),
  callsWithoutCost: Count,
  /** The model IDs that the provider reported. */
  models: z.array(z.string()),
});
export type CaseRun = z.infer<typeof CaseRun>;

export const isScored = ({ ended }: CaseRun): boolean => ended !== "provider_error";

/** Null if any call's cost is unknown, so that a partial sum is never taken for the total. */
export const runCostUsd = ({ reportedCostUsd, callsWithoutCost }: CaseRun): number | null =>
  callsWithoutCost === 0 ? reportedCostUsd : null;
