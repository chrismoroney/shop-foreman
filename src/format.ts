import type { CheckResult } from "./domain/schema";

/** Wording shared by the page and the demo. Display only: nothing here decides a result. */

export const statusWords: Record<CheckResult["status"], string> = {
  pass: "Pass",
  fail: "Fail",
  cannot_verify: "Can't verify",
};

const round = (value: number, digits: number): string =>
  new Intl.NumberFormat("en-US", { maximumSignificantDigits: digits }).format(value);

const withUnit = (text: string, unit: string): string => (unit ? `${text} ${unit}` : text);

export const formatNumber = (value: number, unit: string): string =>
  withUnit(round(value, 6), unit);

/**
 * Short forms of an actual and its limit. Adds digits if rounding would make two
 * different numbers look the same, so a near miss never reads as an exact fit.
 */
export function formatComparison({
  actual,
  limit,
  unit,
}: {
  actual: number;
  limit: number;
  unit: string;
}): { actual: string; limit: string } {
  let digits = 4;
  while (actual !== limit && digits < 17 && round(actual, digits) === round(limit, digits)) {
    digits += 1;
  }
  return { actual: withUnit(round(actual, digits), unit), limit: withUnit(round(limit, digits), unit) };
}
