"use client";

import { useRef } from "react";
import { MAX_ATTEMPTS } from "@/agent/design-loop";
import { describeResults } from "@/agent/describe-problems";
import type { MissingEssential } from "@/domain/intake";
import { statusWords } from "@/format";
import { fieldInfo } from "@/workspace/fields";
import {
  describeDesign,
  describeEnding,
  describeInvalid,
  isOutdated,
  type RunAttempt,
  type Session,
} from "@/workspace/session";
import type { Workspace } from "@/workspace/store";
import { CheckCard } from "../check-card";
import { DesignPreview } from "../preview/design-preview";
import styles from "./workspace.module.css";

function Attempt({ attempt }: { attempt: RunAttempt }) {
  if (attempt.status === "invalid") {
    return (
      <li className={styles.attempt}>
        <h3>
          Attempt {attempt.attempt}: <span className={styles.fail}>Not a usable design</span>
        </h3>
        <p>{describeInvalid(attempt)}</p>
      </li>
    );
  }
  const { design, results, verdict } = attempt;
  const open = describeResults(results);
  return (
    <li className={styles.attempt}>
      <h3>
        Attempt {attempt.attempt}:{" "}
        <span className={styles[verdict.status]}>{statusWords[verdict.status]}</span>
      </h3>
      {describeDesign(design).map((line) => (
        <p key={line}>{line}</p>
      ))}
      <p>
        <span className={styles.unit}>The model&apos;s reason, which no check reads:</span>{" "}
        {design.rationale}
      </p>
      {open.length > 0 && (
        <>
          <h4>What the checks found</h4>
          <ul>
            {open.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </>
      )}
      <details>
        <summary>
          All {results.length} checks
          <span className={styles.hidden}> for attempt {attempt.attempt}</span>
        </summary>
        <p>A check passes when the actual value is at or below its limit.</p>
        <ul className={styles.plain}>
          {results.map((result) => (
            <CheckCard key={result.id} result={result} />
          ))}
        </ul>
      </details>
    </li>
  );
}

export function DesignRun({
  workspace,
  session,
  missing,
  inDemo,
  available,
  busy,
}: {
  workspace: Workspace;
  session: Session;
  missing: MissingEssential[];
  inDemo: boolean;
  /** False if there is no model to propose designs. */
  available: boolean;
  busy: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const { run } = session;
  const going = run !== null && run.ending === null;
  const ending = run?.ending ? describeEnding(run.ending, inDemo) : null;

  const start = () => {
    if (busy) return;
    // This button is about to be replaced, so the focus moves to the results.
    heading.current?.focus();
    void workspace.design();
  };
  const cancel = () => {
    heading.current?.focus();
    workspace.cancel();
  };

  const finished = run?.attempts.at(-1);
  // The newest reply that was a design. One that wasn't leaves nothing to draw.
  const drawable = run?.attempts.findLast((attempt) => attempt.status === "checked");
  const progress = going
    ? run.current
      ? `Working on attempt ${run.current.attempt} of up to ${run.current.maxAttempts}.`
      : "Starting."
    : "";
  const last = finished
    ? ` Attempt ${finished.attempt}: ${finished.status === "invalid" ? "not a usable design" : statusWords[finished.verdict.status]}.`
    : "";

  return (
    <section aria-labelledby="design-title" className={styles.design}>
      <h2 id="design-title" tabIndex={-1} ref={heading}>
        Design
      </h2>

      {missing.length > 0 && (
        <>
          <p>
            {missing.length === 1 ? "One question is" : `${missing.length} questions are`} still open
            before a design can start:
          </p>
          <ul>
            {missing.map(({ field }) => (
              <li key={field}>
                <a href={`#brief-${field}`}>{fieldInfo[field].label}</a>
              </li>
            ))}
          </ul>
        </>
      )}
      {missing.length === 0 && !going && !available && (
        <p>The brief is complete. Designing the shelf needs the model, which is off.</p>
      )}
      {missing.length === 0 && !going && available && (
        <>
          <p>
            The brief is complete. {inDemo ? "The script" : "The model"} proposes a design, code
            checks it, and failures go back for another try, up to {MAX_ATTEMPTS} attempts.
            {!inDemo && " Each attempt is a paid call to the Claude API."}
          </p>
          <button
            type="button"
            className={styles.primary}
            aria-disabled={busy}
            onClick={start}
          >
            {run ? "Design it again" : "Design my shelf"}
          </button>
        </>
      )}
      {going && (
        <button type="button" onClick={cancel}>
          Cancel
        </button>
      )}

      <div role="status">
        {going && <p>{progress + last}</p>}
        {run && ending && (
          <div className={`${styles.ending} ${styles[ending.tone]}`}>
            <p>
              <strong>{ending.title}</strong>
            </p>
            <p>{ending.text}</p>
            {isOutdated(session) && (
              <p>
                <strong>You have changed the brief since.</strong> These results are for the older
                one.
              </p>
            )}
            {run.ending && "unresolved" in run.ending && run.ending.unresolved.length > 0 && (
              <ul>
                {run.ending.unresolved.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
            <p>Results are estimates, not engineering certification.</p>
          </div>
        )}
      </div>

      {run && run.attempts.length > 0 && (
        <div className={styles.results}>
          {drawable && <DesignPreview draft={run.draft} attempt={drawable} />}
          <ol className={styles.plain}>
            {run.attempts.map((attempt) => (
              <Attempt key={attempt.attempt} attempt={attempt} />
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
