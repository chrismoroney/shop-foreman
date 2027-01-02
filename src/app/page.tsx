import { standingAssumptions } from "@/review/assumptions";
import { connectClaude } from "@/server/claude";
import styles from "./page.module.css";
import { Workspace } from "./workspace/workspace";

/** Whether there is an API key is decided when the app runs, not when it is built. */
export const dynamic = "force-dynamic";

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
          {standingAssumptions.map((item) => (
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
