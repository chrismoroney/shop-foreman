"use client";

import { useMemo, useState } from "react";
import { explainUnsolved } from "@/review/explain";
import { helpWithMissing } from "@/review/missing-help";
import { reviewInputs } from "@/review/review-input";
import { describeInvalid, type Run } from "@/workspace/session";
import { DesignPreview } from "../preview/design-preview";
import workspaceStyles from "../workspace/workspace.module.css";
import { Status } from "./check-card";
import { UnsolvedExplanation } from "./explanation";
import { ResultsPanel, type CheckedAttempt } from "./results-panel";
import { RevisionHistory } from "./revision-diff-view";
import styles from "./results.module.css";

/**
 * Everything about a run's attempts. One choice of attempt drives the preview,
 * the results and the comparison, so they can never show different designs.
 */
export function RunResults({ run, inDemo }: { run: Run; inDemo: boolean }) {
  /** Null follows the newest attempt as the run goes on. */
  const [chosen, setChosen] = useState<number | null>(null);
  /** Null compares with the attempt before the one shown. */
  const [baseline, setBaseline] = useState<number | null>(null);
  const reviewFor = useMemo(() => reviewInputs(run.draft), [run.draft]);

  const checked = run.attempts.filter(
    (attempt): attempt is CheckedAttempt => attempt.status === "checked",
  );
  const invalid = run.attempts.filter((attempt) => attempt.status === "invalid");
  const shown = checked.find(({ attempt }) => attempt === chosen) ?? checked.at(-1);
  const before =
    checked.find(({ attempt }) => attempt === baseline) ??
    checked.findLast(({ attempt }) => shown && attempt < shown.attempt) ??
    null;
  const unsolved = run.ending?.status === "not_solved" || run.ending?.status === "cannot_verify";

  return (
    <>
      {unsolved && reviewFor && (
        <UnsolvedExplanation
          explanation={explainUnsolved(run.attempts, reviewFor)}
          draft={run.draft}
        />
      )}
      {invalid.map((attempt) => (
        <p key={attempt.attempt}>
          <strong>Attempt {attempt.attempt} isn&apos;t a usable design,</strong> so it can&apos;t be
          shown or checked. {describeInvalid(attempt)}
        </p>
      ))}
      {shown && (
        <>
          <fieldset className={styles.picker}>
            <legend>Attempt to show</legend>
            {checked.map(({ attempt, verdict }) => (
              <label key={attempt}>
                <input
                  type="radio"
                  name="shown-attempt"
                  checked={attempt === shown.attempt}
                  onChange={() => setChosen(attempt)}
                />
                <span>
                  Attempt {attempt} <Status status={verdict.status} />
                </span>
              </label>
            ))}
          </fieldset>
          <div className={workspaceStyles.results}>
            <div>
              <DesignPreview draft={run.draft} attempt={shown} />
              {checked.length > 1 && (
                <RevisionHistory
                  attempts={checked}
                  before={before}
                  after={shown}
                  onBefore={setBaseline}
                  onAfter={setChosen}
                />
              )}
            </div>
            <ResultsPanel
              attempt={shown}
              help={reviewFor ? helpWithMissing(reviewFor(shown.design), shown.results) : new Map()}
              inDemo={inDemo}
            />
          </div>
        </>
      )}
    </>
  );
}
