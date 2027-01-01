import { sampleDesign } from "@/domain/sample";
import { Design } from "@/domain/schema";
import styles from "./page.module.css";

export default function Home() {
  const design = Design.parse(sampleDesign);
  const { slab, parts, mountingPoints } = design;

  return (
    <main className={styles.main}>
      <h1>Shop Foreman</h1>
      <p className={styles.lede}>The model proposes. Code verifies.</p>

      <p className={styles.notice}>
        Milestone 1: this page shows a hand-written sample that matches the design schema. No
        structural checks have run on it, so don&apos;t build from it.
      </p>

      <h2>
        Floating shelf, {slab.lengthIn} × {slab.depthIn} × {slab.thicknessIn} in
      </h2>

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
