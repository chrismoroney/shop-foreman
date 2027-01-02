import { CheckId, type CheckResult } from "@/domain/schema";
import { listAssumptions, type Assumption } from "@/review/assumptions";
import type { MissingItem } from "@/review/missing-help";
import { describeDesign, type RunAttempt } from "@/workspace/session";
import { CheckCard, Status } from "./check-card";
import styles from "./results.module.css";

export type CheckedAttempt = Extract<RunAttempt, { status: "checked" }>;

const count = (number: number, one: string, many: string): string =>
  `${number} ${number === 1 ? one : many}`;

/** Why the verdict is what it is. The verdict itself was decided by the domain code. */
function verdictWords({ verdict, results }: CheckedAttempt): string {
  const unknown = count(verdict.unverified.length, "check", "checks");
  switch (verdict.status) {
    case "fail": {
      const also =
        verdict.unverified.length > 0 ? ` Another ${unknown} couldn't be verified.` : "";
      return `${count(verdict.failed.length, "check", "checks")} failed.${also}`;
    }
    case "cannot_verify":
      return `Nothing failed, but ${unknown} couldn't be verified. That isn't a pass, and it blocks approval.`;
    case "pass":
      return results.some(({ status }) => status === "cannot_verify")
        ? "Every check that can block approval passed. The budget couldn't be verified, which doesn't block it."
        : "Every check passed.";
  }
}

/** What needs attention comes first. Otherwise the order is the plan's. */
const order: CheckResult["status"][] = ["fail", "cannot_verify", "pass"];
const byUrgency = (results: readonly CheckResult[]): CheckResult[] =>
  order.flatMap((status) => results.filter((result) => result.status === status));

function AssumptionItems({ items, total }: { items: readonly Assumption[]; total: number }) {
  return (
    <ul>
      {items.map(({ text, checks }) => (
        <li key={text}>
          {text}{" "}
          <span className={styles.source}>
            {checks.length === total ? "Used by every check." : `Used by: ${checks.join("; ")}.`}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** One attempt's verdict, its checks, what they assume, and, apart from those, what the model said. */
export function ResultsPanel({
  attempt,
  help,
  inDemo,
}: {
  attempt: CheckedAttempt;
  help: ReadonlyMap<CheckId, MissingItem[]>;
  inDemo: boolean;
}) {
  const { design, results, verdict } = attempt;
  const { judgmentCalls, others } = listAssumptions(results);
  const notRun = CheckId.options.filter((id) => !results.some((result) => result.id === id));
  return (
    <section aria-labelledby="results-title" className={styles.panel}>
      <h3 id="results-title">Results of attempt {attempt.attempt}</h3>
      <div className={`${styles.verdict} ${styles[verdict.status]}`}>
        <p>
          <strong>Overall: </strong>
          <Status status={verdict.status} />
        </p>
        <p>{verdictWords(attempt)}</p>
        {notRun.length > 0 && <p>These checks have no result: {notRun.join(", ")}.</p>}
      </div>
      {describeDesign(design).map((line) => (
        <p key={line}>{line}</p>
      ))}

      <h4>Checks</h4>
      <p>A check passes when the actual value is at or below its limit.</p>
      <ul className={styles.plain}>
        {byUrgency(results).map((result) => (
          <CheckCard
            // Another attempt's check starts folded.
            key={`${attempt.attempt}-${result.id}`}
            result={result}
            missing={
              help.get(result.id) ??
              (result.status === "cannot_verify"
                ? result.missing.map((what) => ({ what, how: "", field: null }))
                : [])
            }
            inDemo={inDemo}
          />
        ))}
      </ul>

      <h4>Assumptions behind these results</h4>
      <details>
        <summary>{count(judgmentCalls.length, "limit is a", "limits are")} project judgment {judgmentCalls.length === 1 ? "call" : "calls"}</summary>
        <p>This project chose these. They are not published limits.</p>
        <AssumptionItems items={judgmentCalls} total={results.length} />
      </details>
      <details>
        <summary>{count(others.length, "other assumption", "other assumptions")}</summary>
        <AssumptionItems items={others} total={results.length} />
      </details>

      <section aria-labelledby="model-title" className={styles.model}>
        <h4 id="model-title">
          {inDemo ? "The scripted model's own words, not verified" : "The model's own words, not verified"}
        </h4>
        <p>No check reads this, and it has no effect on the results.</p>
        <blockquote>
          <p>{design.rationale}</p>
          {design.assumptions.length > 0 && (
            <>
              <p>It also says that it assumed:</p>
              <ul>
                {design.assumptions.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </>
          )}
        </blockquote>
      </section>
    </section>
  );
}
