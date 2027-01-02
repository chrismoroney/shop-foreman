"use client";

import { useMemo, useRef } from "react";
import { MAX_ATTEMPTS } from "@/agent/design-loop";
import type { MissingEssential } from "@/domain/intake";
import { statusWords } from "@/format";
import { fieldInfo } from "@/workspace/fields";
import { approvable, describeEnding, isOutdated, type Session } from "@/workspace/session";
import type { Workspace } from "@/workspace/store";
import { ApprovalScreen } from "../approval/approval-screen";
import { FinalPlanView } from "../approval/final-plan-view";
import { RunResults } from "../results/run-results";
import styles from "./workspace.module.css";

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
  /** Stays in place when the approval screen becomes the final plan, so that it can take the focus. */
  const approval = useRef<HTMLDivElement>(null);
  const { run, approved } = session;
  const offer = useMemo(() => approvable(session), [session]);
  const going = run !== null && run.ending === null;
  const ending = run?.ending ? describeEnding(run.ending, inDemo, approved !== null) : null;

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

  const approve = async (hash: string): Promise<string | null> => {
    const problem = await workspace.approve(hash);
    if (problem === null) approval.current?.focus();
    return problem;
  };

  const finished = run?.attempts.at(-1);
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
            {offer && (
              <p>
                <a href="#approval">{approved ? "Go to the final plan" : "Go to the approval"}</a>
              </p>
            )}
            {isOutdated(session) && (
              <p>
                <strong>You have changed the brief since.</strong> These results are for the older
                one and can&apos;t be approved. Design it again first.
              </p>
            )}
            <p>Results are estimates, not engineering certification.</p>
          </div>
        )}
      </div>

      {run && run.attempts.length > 0 && (
        // A new run has no attempts at first, so this starts over with it.
        <RunResults run={run} inDemo={inDemo} />
      )}

      {offer && (
        <div id="approval" ref={approval} tabIndex={-1}>
          {approved ? (
            <FinalPlanView plan={approved} inDemo={inDemo} />
          ) : (
            <ApprovalScreen
              offer={offer}
              approve={approve}
              busy={busy}
              inDemo={inDemo}
            />
          )}
        </div>
      )}
    </section>
  );
}
