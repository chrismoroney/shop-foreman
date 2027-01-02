import { useEffect, useState } from "react";
import { canHash, hashRevision, type Revision } from "@/approval/revision";
import type { Approvable } from "@/workspace/session";
import { Assumptions, MadeUpWarning, RevisionFacts } from "./revision-facts";
import styles from "./approval.module.css";

const NO_HASH =
  "This browser can't identify the revision, because the page isn't on a secure address. Open it on https or on localhost to approve.";

/** The hash of what is on the screen. Null until it is worked out. */
function useHash(revision: Revision): string | null {
  const [known, setKnown] = useState<{ revision: Revision; hash: string } | null>(null);
  useEffect(() => {
    if (!canHash()) return;
    let current = true;
    void hashRevision(revision).then((hash) => {
      if (current) setKnown({ revision, hash });
    });
    return () => {
      current = false;
    };
  }, [revision]);
  return known?.revision === revision ? known.hash : null;
}

/** States what is being approved. Nothing is approved until the button is pressed. */
export function ApprovalScreen({
  offer: { attempt, revision, results },
  approve,
  busy,
  inDemo,
}: {
  offer: Approvable;
  /** Returns what went wrong, or null. */
  approve: (hash: string) => Promise<string | null>;
  busy: boolean;
  inDemo: boolean;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const hash = useHash(revision);
  const { design } = revision;

  const press = async () => {
    if (busy || !hash) return;
    setProblem(null);
    setProblem(await approve(hash));
  };

  return (
    <section aria-labelledby="approval-title" className={styles.panel}>
      <h3 id="approval-title">Approve revision {design.revision}</h3>
      {inDemo && <MadeUpWarning />}
      <p>
        This revision, from attempt {attempt}, passed its checks. It isn&apos;t approved yet. This is
        what you would approve:
      </p>
      <RevisionFacts revision={revision} results={results} />
      <h4>Assumptions you accept</h4>
      <Assumptions results={results} />
      {design.assumptions.length > 0 && (
        <>
          <p>
            {inDemo ? "The scripted model" : "The model"} also says it assumed the following. No check
            reads this:
          </p>
          <ul>
            {design.assumptions.map((text, i) => (
              <li key={i}>{text}</li>
            ))}
          </ul>
        </>
      )}
      <p>
        <strong>These are estimates, not engineering certification.</strong>
      </p>
      <p>
        When you approve, the server runs every check again. Only if they pass does it write the cut
        list, the shopping list and the build steps. Changing the brief or the design afterwards
        cancels the approval.
      </p>
      {canHash() ? (
        <button
          type="button"
          className={styles.approve}
          aria-disabled={busy || !hash}
          onClick={() => void press()}
        >
          Approve revision {design.revision}
        </button>
      ) : (
        <p className={styles.warning}>{NO_HASH}</p>
      )}
      <div role="status">
        {problem && (
          <p className={styles.problem}>
            <strong>Not approved.</strong> {problem}
          </p>
        )}
      </div>
    </section>
  );
}
