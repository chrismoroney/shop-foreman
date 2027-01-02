import { connectClaude } from "@/server/claude";
import styles from "./page.module.css";
import { Workspace } from "./workspace/workspace";

/** Whether there is an API key is decided when the app runs, not when it is built. */
export const dynamic = "force-dynamic";

/** The list in docs/plan.md, "Assumptions to show in the UI". The last one is under the title and in the footer. */
const assumptions = [
  "The load is spread evenly along the shelf and centered front to back.",
  "Rods are rigidly fixed at the wall.",
  "Wood is clear and straight-grained. Knots reduce real strength.",
  "Hardware is installed as its maker specifies, into solid studs.",
];

export default function Home() {
  const connection = connectClaude();

  return (
    <main className={styles.main}>
      <header>
        <h1>Shop Foreman</h1>
        <p className={styles.lede}>The model proposes. Code verifies.</p>
        <p>
          Plan a floating shelf on hidden steel rods.{" "}
          <strong>Results are estimates, not engineering certification.</strong>
        </p>
      </header>

      {/* Only the message is passed on. The key and the provider stay on the server. */}
      <Workspace apiProblem={connection.ok ? null : connection.error.message} />

      <section>
        <h2>Assumptions behind every result</h2>
        <ul>
          {assumptions.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>

      <footer className={styles.footer}>
        Results are estimates, not engineering certification.
      </footer>
    </main>
  );
}
