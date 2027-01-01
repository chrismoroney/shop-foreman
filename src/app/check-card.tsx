import type { CheckResult } from "@/domain/schema";
import { formatComparison, formatNumber, statusWords } from "@/format";
import styles from "./page.module.css";

function Numbers({ entries }: { entries: CheckResult["inputs"] }) {
  return (
    <dl className={styles.numbers}>
      {entries.map(({ name, value, unit }) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{formatNumber(value, unit)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Outcome({ result }: { result: CheckResult }) {
  if (result.status === "cannot_verify") {
    return (
      <>
        <p>Not compared with a limit, because this is missing:</p>
        <ul>
          {result.missing.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </>
    );
  }
  const { actual, limit } = formatComparison(result);
  return (
    <>
      <p>
        Actual <strong>{actual}</strong>, limit <strong>{limit}</strong>
      </p>
      {result.status === "fail" && <p>{result.suggestion}</p>}
      {result.information.length > 0 && (
        <>
          <h4>For information, not part of the result</h4>
          <Numbers entries={result.information} />
        </>
      )}
    </>
  );
}

export function CheckCard({ result }: { result: CheckResult }) {
  return (
    <li className={styles.card}>
      <div className={styles.cardHeader}>
        <h3>{result.label}</h3>
        <span className={`${styles.status} ${styles[result.status]}`}>
          {statusWords[result.status]}
        </span>
      </div>
      <Outcome result={result} />
      <p className={styles.formula}>
        <span>Formula:</span> {result.formula}
      </p>
      <details>
        <summary>
          Inputs and assumptions<span className={styles.hidden}> for {result.label}</span>
        </summary>
        <h4>Inputs</h4>
        {result.inputs.length > 0 ? <Numbers entries={result.inputs} /> : <p>None known.</p>}
        <h4>Assumptions</h4>
        <ul>
          {result.assumptions.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </details>
    </li>
  );
}
