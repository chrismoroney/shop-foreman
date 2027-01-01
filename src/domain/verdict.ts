import { CheckId, type CheckResult } from "./schema";

export interface Verdict {
  status: CheckResult["status"];
  /** Checks that failed. */
  failed: CheckId[];
  /** Checks that block a pass: unverified, missing, or reported more than once. */
  unverified: CheckId[];
}

/**
 * The rules in docs/plan.md, "Verdict". A pass has to be earned: every check
 * must be there exactly once. A budget that can't be verified doesn't block,
 * but the budget check still has to have run.
 */
export function decideVerdict(
  results: readonly Pick<CheckResult, "id" | "status">[],
): Verdict {
  const withId = (id: CheckId) => results.filter((result) => result.id === id);
  const failed = CheckId.options.filter((id) =>
    withId(id).some(({ status }) => status === "fail"),
  );
  const unverified = CheckId.options.filter((id) => {
    const found = withId(id);
    if (found.length !== 1) return true;
    return id !== "budget" && found[0]?.status === "cannot_verify";
  });

  let status: Verdict["status"] = "pass";
  if (failed.length > 0) status = "fail";
  else if (unverified.length > 0) status = "cannot_verify";
  return { status, failed, unverified };
}
