import type { CheckResult } from "@/domain/schema";
import { formatComparison } from "@/format";
import type { FailureReason, ProviderFailure, RevisionProblem, SchemaIssue } from "./provider";

/** Everything about a design that a new design could fix, for the model. Empty if there is nothing. */
export function revisionProblems(
  results: readonly CheckResult[],
  missingFromDesign: ReadonlyMap<CheckResult["id"], string[]>,
): RevisionProblem[] {
  return results.flatMap((result): RevisionProblem[] => {
    const { id: checkId } = result;
    if (result.status === "fail") {
      const { actual, limit, unit, suggestion } = result;
      return [{ kind: "check_failed", checkId, actual, limit, unit, suggestion }];
    }
    // A budget that can't be verified doesn't block approval, so it isn't worth an attempt.
    const missing = checkId === "budget" ? undefined : missingFromDesign.get(checkId);
    return missing ? [{ kind: "check_unverified", checkId, missing }] : [];
  });
}

/** The checks that didn't pass, in plain words for the user. */
export function describeResults(results: readonly CheckResult[]): string[] {
  return results.flatMap((result) => {
    if (result.status === "pass") return [];
    if (result.status === "fail") {
      const { actual, limit } = formatComparison(result);
      return [`${result.label}: ${actual} is over the limit of ${limit}. ${result.suggestion}`];
    }
    const note = result.id === "budget" ? " This doesn't block approval." : "";
    return [`${result.label}: can't be verified. Missing: ${result.missing.join("; ")}.${note}`];
  });
}

export function describeIssues(issues: readonly SchemaIssue[]): string {
  const list = issues.map(({ path, message }) => (path ? `${path}: ${message}` : message));
  return `The model's last reply wasn't a usable design. ${list.join("; ")}`;
}

const failureWords: Record<FailureReason, string> = {
  authentication: "The model service didn't accept the app's credentials.",
  rate_limited: "The model service is limiting requests. Try again later.",
  unavailable: "The model service is unavailable. Try again later.",
  timeout: "The model took too long to reply.",
  canceled: "The run was canceled before it finished.",
  refused: "The model declined to answer.",
  truncated: "The model's reply was cut off before it was complete.",
  invalid_output: "The model's reply wasn't usable.",
  invalid_request: "The model service rejected the request.",
  unknown: "The call to the model failed.",
};

/** The provider's own detail is for logs, so it isn't repeated here. */
export const describeFailure = ({ reason }: ProviderFailure): string => failureWords[reason];
