import type { CheckResult, InputSource } from "@/domain/schema";
import { formatComparison, formatNumber, statusWords } from "@/format";
import { describeCloseness } from "@/review/closeness";
import type { MissingItem } from "@/review/missing-help";
import { BriefLink } from "./brief-link";
import styles from "./results.module.css";

/** A different sign for each status, so that none of them depends on color. */
const signs: Record<CheckResult["status"], string> = { pass: "✓", fail: "✕", cannot_verify: "?" };

export function Status({ status }: { status: CheckResult["status"] }) {
  return (
    <span className={`${styles.status} ${styles[status]}`}>
      <span aria-hidden="true">{signs[status]} </span>
      {statusWords[status]}
    </span>
  );
}

function SourceLine({ source, inDemo }: { source: InputSource; inDemo: boolean }) {
  switch (source.kind) {
    case "published":
      return (
        <>
          Source: <a href={source.url}>{source.title}</a>. {source.locator}.
        </>
      );
    case "plan":
      return (
        <>
          Source: this project&apos;s plan, {source.document}. {source.locator}. The plan cites no
          publication for it.
        </>
      );
    case "user":
      return (
        <>
          {inDemo ? "Source: the demo's script. " : "Source: you. "}
          {source.note}.
        </>
      );
    case "project_judgment":
      return <>Project judgment call: {source.note}</>;
    case "assumption":
      return <>Assumption: {source.note}</>;
  }
}

function Numbers({ entries, inDemo }: { entries: CheckResult["inputs"]; inDemo: boolean }) {
  return (
    <dl className={styles.numbers}>
      {entries.map(({ name, value, unit, source }) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{formatNumber(value, unit)}</dd>
          {source && (
            <dd className={styles.source}>
              <SourceLine source={source} inDemo={inDemo} />
            </dd>
          )}
        </div>
      ))}
    </dl>
  );
}

/** What a check lacks and how to provide it. Always visible, because nothing else can settle the check. */
function Missing({ items, blocks }: { items: readonly MissingItem[]; blocks: boolean }) {
  return (
    <div className={styles.missing}>
      <p>
        <strong>Not calculated, so this is neither a pass nor a fail.</strong>{" "}
        {blocks ? "It blocks approval." : "It doesn't block approval."} Missing:
      </p>
      <ul>
        {items.map(({ what, how, field }) => (
          <li key={what}>
            <strong>{what}</strong>. {how} {field && <BriefLink field={field} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Outcome({ result }: { result: Exclude<CheckResult, { status: "cannot_verify" }> }) {
  const { actual, limit } = formatComparison(result);
  return (
    <p>
      Actual <strong>{actual}</strong>, limit <strong>{limit}</strong>. {describeCloseness(result)}
    </p>
  );
}

/** One check. The working is folded away, and everything that decides what to do next isn't. */
export function CheckCard({
  result,
  missing,
  inDemo,
}: {
  result: CheckResult;
  /** With help, for a check that couldn't be verified. */
  missing: readonly MissingItem[];
  inDemo: boolean;
}) {
  return (
    <li className={`${styles.card} ${styles[`card_${result.status}`]}`}>
      <div className={styles.cardHeader}>
        <h5>{result.label}</h5>
        <Status status={result.status} />
      </div>
      {result.status === "cannot_verify" ? (
        <Missing items={missing} blocks={result.id !== "budget"} />
      ) : (
        <Outcome result={result} />
      )}
      <details>
        <summary>
          How this was checked<span className={styles.hidden}>: {result.label}</span>
        </summary>
        {result.status === "fail" && (
          <>
            <h6>Suggestion</h6>
            <p>{result.suggestion}</p>
          </>
        )}
        <h6>Formula</h6>
        <p>{result.formula}</p>
        <h6>Inputs</h6>
        {result.inputs.length > 0 ? (
          <>
            <p className={styles.source}>
              A number without a source is part of the design or was calculated.
            </p>
            <Numbers entries={result.inputs} inDemo={inDemo} />
          </>
        ) : (
          <p>None known.</p>
        )}
        {result.status !== "cannot_verify" && result.information.length > 0 && (
          <>
            <h6>For information, not part of the result</h6>
            <Numbers entries={result.information} inDemo={inDemo} />
          </>
        )}
        <h6>Assumptions</h6>
        <ul>
          {result.assumptions.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </details>
    </li>
  );
}
