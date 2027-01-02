import type { FinalPlan } from "@/approval/final-plan";
import { inches, pieceName } from "@/domain/build-steps";
import { boardShapes } from "@/review/board-diagram";
import { Assumptions, MadeUpWarning, RevisionFacts } from "./revision-facts";
import styles from "./approval.module.css";

const dollars = (usd: number): string =>
  usd.toLocaleString("en-US", { style: "currency", currency: "USD" });

const percent = (part: number, whole: number): string => `${(100 * part) / whole}%`;

/** To scale. The numbers above the board are the rows of the table below it. */
function BoardDiagram({ board, kerfIn }: Pick<FinalPlan, "kerfIn"> & FinalPlan["boards"][number]) {
  return (
    // The table has the same facts in words.
    <div aria-hidden="true">
      <div className={styles.marks}>
        {board.pieces.map(({ partId, copy, startIn, lengthIn }, i) => (
          <span key={`${partId} ${copy}`} style={{ left: percent(startIn + lengthIn / 2, board.lengthIn) }}>
            {i + 1}
          </span>
        ))}
      </div>
      <svg className={styles.board} viewBox={`0 0 ${board.lengthIn} ${board.widthIn}`}>
        <rect className={styles.kerf} width={board.lengthIn} height={board.widthIn} />
        {boardShapes(board, kerfIn).map(({ kind, xIn, yIn, lengthIn, widthIn }) => (
          <rect
            key={`${kind} ${xIn} ${yIn}`}
            className={styles[kind]}
            x={xIn}
            y={yIn}
            width={lengthIn}
            height={widthIn}
          />
        ))}
      </svg>
      <div className={styles.ends}>
        <span>0</span>
        <span>{inches(board.lengthIn)}</span>
      </div>
    </div>
  );
}

function CutList({ plan: { boards, kerfIn, revision } }: { plan: FinalPlan }) {
  return (
    <>
      <p>
        Measure from each board&apos;s left end. Solid areas are parts, and dashed areas are left
        over. Each cut turns {inches(kerfIn)} of wood into sawdust, which is an assumption about your
        saw.
      </p>
      {boards.map(({ name, board }, i) => (
        <section key={i} className={styles.keep} aria-labelledby={`board-${i}`}>
          <h5 id={`board-${i}`}>
            Board {i + 1} of {boards.length}: {name}
          </h5>
          <p>
            Really {inches(board.widthIn)} wide and {inches(board.thicknessIn)} thick.
          </p>
          <BoardDiagram name={name} board={board} kerfIn={kerfIn} />
          <div className={styles.scroll}>
            <table>
              <thead>
                <tr>
                  <th scope="col">No.</th>
                  <th scope="col">Part</th>
                  <th scope="col">Starts at</th>
                  <th scope="col">Length</th>
                  <th scope="col">Width</th>
                </tr>
              </thead>
              <tbody>
                {board.pieces.map((piece, row) => (
                  <tr key={`${piece.partId} ${piece.copy}`}>
                    <td>{row + 1}</td>
                    <td>{pieceName(piece, revision.design.parts)}</td>
                    <td>{inches(piece.startIn)}</td>
                    <td>{inches(piece.lengthIn)}</td>
                    <td>{inches(piece.widthIn)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            Left over:{" "}
            {board.offcuts.length === 0
              ? "nothing"
              : board.offcuts
                  .map(({ lengthIn, widthIn }) => `${inches(lengthIn)} × ${inches(widthIn)}`)
                  .join("; ")}
            .
          </p>
        </section>
      ))}
    </>
  );
}

function Shopping({ plan: { shoppingList, totalUsd } }: { plan: FinalPlan }) {
  return (
    <>
      <ul className={styles.keep}>
        {shoppingList.priced.map(({ name, quantity, unit, price, missing }) => (
          <li key={name}>
            <strong>
              {quantity} {unit}
              {quantity === 1 ? "" : "s"}
            </strong>{" "}
            {name}.{" "}
            {price
              ? `${dollars(price.amountUsd)} for one, checked on ${price.checkedOn}.`
              : "Price unknown."}
            {missing.length > 0 && ` Look up: ${missing.join("; ")}.`}
          </li>
        ))}
        {shoppingList.supplies.map(({ name }) => (
          <li key={name}>{name}. Price not counted.</li>
        ))}
      </ul>
      <p>
        {totalUsd === null
          ? "Total unknown, because at least one price or package size is unknown."
          : `Total for boards and hardware: ${dollars(totalUsd)}. Prices may have changed since they were checked.`}{" "}
        Tax, delivery, glue, separate fasteners and finish aren&apos;t counted.
      </p>
    </>
  );
}

/** The server's plan for the approved revision. It is all that gets printed: see globals.css. */
export function FinalPlanView({ plan, inDemo }: { plan: FinalPlan; inDemo: boolean }) {
  const { revision, results, hash, steps } = plan;
  return (
    <article data-final-plan aria-labelledby="plan-title" className={styles.panel}>
      <h3 id="plan-title">Final plan: floating shelf, revision {revision.design.revision}</h3>
      {inDemo && <MadeUpWarning />}
      <p>
        You approved this revision, and the server checked it again before writing this plan.{" "}
        <strong>These are estimates, not engineering certification.</strong>
      </p>
      <button type="button" onClick={() => window.print()}>
        Print this plan
      </button>

      <h4>What you approved</h4>
      <RevisionFacts revision={revision} results={results} />

      <h4>Shopping list</h4>
      <Shopping plan={plan} />

      <h4>Cut list</h4>
      <CutList plan={plan} />

      <h4>Build steps</h4>
      <ol className={styles.steps}>
        {steps.map(({ title, details }, i) => (
          <li key={i}>
            <strong>{title}</strong>
            <ul>
              {details.map((detail, j) => (
                <li key={j}>{detail}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>

      <h4>Assumptions</h4>
      <Assumptions results={results} />

      <p className={styles.hash}>
        Revision hash (SHA-256): {hash}. It identifies what was approved. It isn&apos;t a signature
        or a proof of safety.
      </p>
    </article>
  );
}
