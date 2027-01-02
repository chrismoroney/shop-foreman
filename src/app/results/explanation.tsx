import type { DraftBrief } from "@/domain/intake";
import type { Explanation } from "@/review/explain";
import { fieldInfo, valueWords } from "@/workspace/fields";
import { BriefLink } from "./brief-link";
import styles from "./results.module.css";

/** Why a run ended without a design to approve. Every sentence is from code, not from the model. */
export function UnsolvedExplanation({
  explanation,
  draft,
}: {
  explanation: Explanation;
  /** The brief the run was for, which the user may have changed since. */
  draft: DraftBrief;
}) {
  const { summary, failed, missing, failedEarlier, changes } = explanation;
  return (
    <section aria-labelledby="unsolved-title" className={styles.panel}>
      <h3 id="unsolved-title">
        {failed.length === 0 && missing.length > 0
          ? "What couldn't be verified"
          : "What couldn't be solved"}
      </h3>
      <p>{summary}</p>
      {failed.length > 0 && (
        <ul>
          {failed.map(({ id, label, text }) => (
            <li key={id}>
              <strong>{label}</strong>: {text}
            </li>
          ))}
        </ul>
      )}
      {failedEarlier.length > 0 && (
        <p>
          Earlier attempts also failed: {failedEarlier.join("; ")}. The last one didn&apos;t
          {failed.length > 0 && ", so fixing one problem may have caused another"}.
        </p>
      )}

      {missing.length > 0 && (
        <>
          <h4>What the app needs to know</h4>
          <ul>
            {missing.map(({ what, how, field, checks }) => (
              <li key={what}>
                <strong>{what}</strong>. {how} {field && <BriefLink field={field} />}{" "}
                <span className={styles.source}>Needed for: {checks.join("; ")}.</span>
              </li>
            ))}
          </ul>
        </>
      )}

      {changes.length > 0 && (
        <>
          <h4>What you could change</h4>
          <p>
            Any of these may help, but only enter what is true for your shelf. The app can&apos;t
            say that a change is enough until it has checked a new design.
          </p>
          <ul>
            {changes.map(({ field, reasons }) => (
              <li key={field}>
                <strong>
                  {fieldInfo[field].label} (this run: {valueWords(draft, field) ?? "not known"})
                </strong>
                . {reasons.join(" ")} <BriefLink field={field} />
              </li>
            ))}
          </ul>
        </>
      )}
      {failed.length > 0 && changes.length === 0 && (
        <p>
          None of your answers cause this directly. It is about how the designs were put together, so
          another run may do better.
        </p>
      )}
    </section>
  );
}
