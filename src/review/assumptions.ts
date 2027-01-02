import type { CheckResult } from "@/domain/schema";

/**
 * The list in docs/plan.md, "Assumptions to show in the UI". The last one there,
 * that results are estimates, is shown on its own.
 */
export const standingAssumptions: readonly string[] = [
  "The load is spread evenly along the shelf and centered front to back.",
  "Rods are rigidly fixed at the wall.",
  "Wood is clear and straight-grained. Knots reduce real strength.",
  "Hardware is installed as its maker specifies, into solid studs.",
];

export interface Assumption {
  text: string;
  /** Labels of the checks that rely on it. */
  checks: string[];
}

export interface AssumptionList {
  /** Limits this project chose. They aren't published ones, and the UI must say so. */
  judgmentCalls: Assumption[];
  others: Assumption[];
}

function group(entries: readonly { text: string; check: string }[]): Assumption[] {
  const checks = new Map<string, Set<string>>();
  for (const { text, check } of entries) {
    checks.set(text, (checks.get(text) ?? new Set()).add(check));
  }
  return [...checks].map(([text, labels]) => ({ text, checks: [...labels] }));
}

/** Everything the results rest on, each once. The checks themselves say which limits are judgment calls. */
export function listAssumptions(results: readonly CheckResult[]): AssumptionList {
  const judgmentCalls = group(
    results.flatMap(({ label, inputs }) =>
      inputs.flatMap(({ source }) =>
        source?.kind === "project_judgment" ? [{ text: source.note, check: label }] : [],
      ),
    ),
  );
  const judged = new Set(judgmentCalls.map(({ text }) => text));
  const others = group(
    results.flatMap(({ label, assumptions }) =>
      assumptions.filter((text) => !judged.has(text)).map((text) => ({ text, check: label })),
    ),
  );
  return { judgmentCalls, others };
}
