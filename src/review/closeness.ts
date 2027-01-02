import type { CheckResult } from "@/domain/schema";

type Measured = Exclude<CheckResult, { status: "cannot_verify" }>;

const percent = (share: number): number => Math.round(share * 100);

/**
 * How close a result is to its limit, in words. Rounding never turns a near miss
 * into an exact fit. Display only: the status was decided by the check.
 */
export function describeCloseness({ actual, limit }: Pick<Measured, "actual" | "limit">): string {
  if (actual === limit) return limit === 0 ? "None allowed, and there are none." : "Exactly at the limit.";
  if (limit === 0) return "None are allowed.";
  const share = actual / limit;
  if (share < 1) {
    if (share > 0.99) return "Uses more than 99% of the limit, so it only just passes.";
    if (share > 0 && share < 0.01) return "Uses less than 1% of the limit.";
    return `Uses ${percent(share)}% of the limit.`;
  }
  if (share < 1.01) return "Less than 1% over the limit.";
  if (share < 2) return `${percent(share - 1)}% over the limit.`;
  const times = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 3 }).format(share);
  return `${times} times the limit.`;
}
