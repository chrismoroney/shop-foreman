import { useId } from "react";
import { statusWords } from "@/format";
import {
  diffRevisions,
  type CheckChange,
  type FieldChange,
  type ItemChange,
} from "@/review/revision-diff";
import type { CheckedAttempt } from "./results-panel";
import styles from "./results.module.css";

const Change = ({ change: { field, before, after, unit } }: { change: FieldChange }) => (
  <>
    {field} {before} <span aria-hidden="true">→</span>
    <span className={styles.hidden}>changed to</span>{" "}
    <strong>
      {after}
      {unit && ` ${unit}`}
    </strong>
  </>
);

const Changes = ({ changes }: { changes: readonly FieldChange[] }) =>
  changes.map((change, i) => (
    <span key={change.field}>
      {i > 0 && "; "}
      <Change change={change} />
    </span>
  ));

function Items({ title, items }: { title: string; items: readonly (ItemChange | CheckChange)[] }) {
  return (
    <>
      <h4>{title}</h4>
      {items.length === 0 ? (
        <p>No changes.</p>
      ) : (
        <ul>
          {items.map((item) => (
            <li key={item.id}>
              {"label" in item ? item.label : item.id}:{" "}
              {item.kind === "changed" ? <Changes changes={item.changes} /> : <strong>{item.kind}</strong>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Diff({ before, after }: { before: CheckedAttempt; after: CheckedAttempt }) {
  const { verdict, slab, parts, joints, rods, checks } = diffRevisions(before, after);
  const other = checks.filter(({ statusChanged }) => !statusChanged);
  return (
    <>
      <p>
        {verdict ? (
          <>
            Overall: <Change change={{ ...verdict, field: "" }} />
          </>
        ) : (
          `Overall: still “${statusWords[after.verdict.status]}”.`
        )}
      </p>
      <h4>Slab</h4>
      {slab.length === 0 ? (
        <p>No changes.</p>
      ) : (
        <ul>
          {slab.map((change) => (
            <li key={change.field}>
              <Change change={change} />
            </li>
          ))}
        </ul>
      )}
      <Items title="Parts" items={parts} />
      <Items title="Joints" items={joints} />
      <Items title="Rods" items={rods} />
      <Items
        title="Checks with another status"
        items={checks.filter(({ statusChanged }) => statusChanged)}
      />
      {other.length > 0 && (
        <details>
          <summary>
            {other.length} {other.length === 1 ? "check has" : "checks have"} the same status but
            other details
          </summary>
          <ul>
            {other.map(({ id, label, changes }) => (
              <li key={id}>
                {label}: <Changes changes={changes} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

const nameOf = ({ attempt, verdict }: CheckedAttempt): string =>
  `Attempt ${attempt}: ${statusWords[verdict.status]}`;

/** Compares any two attempts. The second one is also what the preview and the results show. */
export function RevisionHistory({
  attempts,
  before,
  after,
  onBefore,
  onAfter,
}: {
  attempts: readonly CheckedAttempt[];
  before: CheckedAttempt | null;
  after: CheckedAttempt;
  onBefore: (attempt: number) => void;
  onAfter: (attempt: number) => void;
}) {
  const id = useId();
  return (
    <section aria-labelledby={`${id}-title`} className={styles.panel}>
      <h3 id={`${id}-title`}>What changed between attempts</h3>
      <div className={styles.selects}>
        <div>
          <label htmlFor={`${id}-before`}>From</label>
          <select
            id={`${id}-before`}
            value={before?.attempt ?? ""}
            onChange={(event) => onBefore(Number(event.target.value))}
          >
            {!before && <option value="">Choose an attempt</option>}
            {attempts.map((attempt) => (
              <option key={attempt.attempt} value={attempt.attempt}>
                {nameOf(attempt)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-after`}>To, also shown in the preview and results</label>
          <select
            id={`${id}-after`}
            value={after.attempt}
            onChange={(event) => onAfter(Number(event.target.value))}
          >
            {attempts.map((attempt) => (
              <option key={attempt.attempt} value={attempt.attempt}>
                {nameOf(attempt)}
              </option>
            ))}
          </select>
        </div>
      </div>
      {!before && <p>Nothing was checked before this attempt. Choose one to compare it with.</p>}
      {before?.attempt === after.attempt && <p>This is the same attempt twice. Choose two different ones.</p>}
      {before && before.attempt !== after.attempt && <Diff before={before} after={after} />}
    </section>
  );
}
