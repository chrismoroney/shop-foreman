import { checkData, hardwareCatalog } from "@/data";
import { runChecks } from "@/domain/run-checks";
import { sampleBrief, sampleDesign } from "@/domain/sample";
import { CheckId, Design, ProjectBrief } from "@/domain/schema";
import { statusWords } from "@/format";
import { CheckCard } from "./check-card";
import styles from "./page.module.css";

/** The list in docs/plan.md, "Assumptions to show in the UI". The last one is in the footer. */
const assumptions = [
  "The load is spread evenly along the shelf and centered front to back.",
  "Rods are rigidly fixed at the wall.",
  "Wood is clear and straight-grained. Knots reduce real strength.",
  "Hardware is installed as its maker specifies, into solid studs.",
];

export default function Home() {
  const design = Design.parse(sampleDesign);
  const { slab, parts, mountingPoints } = design;
  const { results, verdict } = runChecks({
    ...checkData,
    design,
    brief: ProjectBrief.parse(sampleBrief),
    hardware: hardwareCatalog,
  });
  const labels = (ids: CheckId[]) =>
    ids.map((id) => results.find((result) => result.id === id)?.label ?? id).join(", ");

  return (
    <main className={styles.main}>
      <h1>Shop Foreman</h1>
      <p className={styles.lede}>The model proposes. Code verifies.</p>

      <p>
        This page checks one hand-written sample shelf, with an example load of{" "}
        {sampleBrief.load.totalLb} lb. Its hardware is a placeholder with no specifications, so
        don&apos;t build from it.
      </p>

      <h2>
        Floating shelf, {slab.lengthIn} × {slab.depthIn} × {slab.thicknessIn} in
      </h2>

      <div className={`${styles.verdict} ${styles[verdict.status]}`}>
        <p>
          <strong>Overall: {statusWords[verdict.status]}</strong>
        </p>
        {verdict.failed.length > 0 && <p>Failed: {labels(verdict.failed)}.</p>}
        {verdict.unverified.length > 0 && <p>Can&apos;t verify: {labels(verdict.unverified)}.</p>}
        <p>Results are estimates, not engineering certification.</p>
      </div>

      <h2>Check results</h2>
      <p>A check passes when the actual value is at or below its limit.</p>
      <ul className={styles.cards}>
        {results.map((result) => (
          <CheckCard key={result.id} result={result} />
        ))}
      </ul>

      <h2>Assumptions behind every result</h2>
      <ul>
        {assumptions.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>

      <h2>The sample design</h2>
      <h3>Parts</h3>
      <div className={styles.scroll}>
        <table>
          <thead>
            <tr>
              <th scope="col">Part</th>
              <th scope="col">Qty</th>
              <th scope="col">Size (in)</th>
              <th scope="col">Material</th>
              <th scope="col">Stock</th>
            </tr>
          </thead>
          <tbody>
            {parts.map((part) => (
              <tr key={part.id}>
                <td>{part.id}</td>
                <td>{part.quantity}</td>
                <td>
                  {part.lengthIn} × {part.widthIn} × {part.thicknessIn}
                </td>
                <td>{part.materialId}</td>
                <td>{part.stockId}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3>Mounting points</h3>
      <ul>
        {mountingPoints.map((point) => (
          <li key={point.id}>
            {point.id}: {point.xIn} in from the left end
          </li>
        ))}
      </ul>

      <footer className={styles.footer}>
        Results are estimates, not engineering certification.
      </footer>
    </main>
  );
}
