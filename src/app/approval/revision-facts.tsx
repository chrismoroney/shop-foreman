import type { Revision } from "@/approval/revision";
import type { CheckResult } from "@/domain/schema";
import { listAssumptions, standingAssumptions } from "@/review/assumptions";
import { describeRevision } from "@/review/describe-revision";
import styles from "./approval.module.css";

/** What is or was approved. Shared, so the plan can't describe it in other words than the approval did. */
export function RevisionFacts({
  revision,
  results,
}: {
  revision: Revision;
  results: readonly CheckResult[];
}) {
  return (
    <dl className={styles.facts}>
      {describeRevision(revision, results).map(({ name, lines }) => (
        <div key={name}>
          <dt>{name}</dt>
          {lines.map((line) => (
            <dd key={line}>{line}</dd>
          ))}
        </div>
      ))}
    </dl>
  );
}

const Items = ({ items }: { items: readonly string[] }) => (
  <ul>
    {items.map((text) => (
      <li key={text}>{text}</li>
    ))}
  </ul>
);

export function Assumptions({ results }: { results: readonly CheckResult[] }) {
  const { judgmentCalls, others } = listAssumptions(results);
  const standing = new Set(standingAssumptions);
  return (
    <>
      <Items
        items={[
          ...standingAssumptions,
          ...others.map(({ text }) => text).filter((text) => !standing.has(text)),
        ]}
      />
      <p>These limits are this project&apos;s own judgment calls, not published ones:</p>
      <Items items={judgmentCalls.map(({ text }) => text)} />
    </>
  );
}

export const MadeUpWarning = () => (
  <p className={styles.warning}>
    <strong>Demo.</strong> The hardware and its rating are made up. Don&apos;t build from this.
  </p>
);
