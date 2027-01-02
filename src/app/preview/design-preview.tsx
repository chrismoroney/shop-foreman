"use client";

import dynamic from "next/dynamic";
import { Component, useCallback, useId, useMemo, useState, type ReactNode } from "react";
import { checkData } from "@/data";
import { finishBrief } from "@/domain/intake";
import { buildScene, describeFailure, describeScene, sceneTitle } from "@/preview/scene";
import type { Run, RunAttempt } from "@/workspace/session";
import styles from "./preview.module.css";

/** three.js is downloaded only when there is a design to draw and a browser that can draw it. */
const SceneView = dynamic(() => import("./scene-view"), {
  ssr: false,
  loading: () => <p className={styles.frame}>Loading the 3D view.</p>,
});

function hasWebGl(): boolean {
  try {
    const context = document.createElement("canvas").getContext("webgl2");
    // Browsers allow only a few at a time, so this one is given back.
    context?.getExtension("WEBGL_lose_context")?.loseContext();
    return context !== null;
  } catch {
    return false;
  }
}

/** Catches a failed download as well as a drawing that can't start. */
class Fallback extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** The design of one checked attempt, drawn and in words. Only rendered in the browser. */
export function DesignPreview({
  draft,
  attempt,
}: {
  /** The brief the attempt was for, which the user may have changed since. */
  draft: Run["draft"];
  attempt: Extract<RunAttempt, { status: "checked" }>;
}) {
  const [canDraw, setCanDraw] = useState(hasWebGl);
  const giveUp = useCallback(() => setCanDraw(false), []);
  const titleId = useId();
  const descriptionId = useId();

  const { design, results } = attempt;
  const scene = useMemo(() => {
    const finished = finishBrief(draft);
    if (!finished.ok) return null;
    const { brief, hardware } = finished;
    return buildScene(
      { ...checkData, design, brief, hardware: hardware ? [hardware] : [] },
      results,
    );
  }, [draft, design, results]);
  if (!scene) return null;

  const description = (
    <ul id={descriptionId}>
      {describeScene(scene).map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );

  return (
    <section className={styles.preview} aria-labelledby={titleId}>
      <h3 id={titleId}>Preview of attempt {attempt.attempt}</h3>
      {canDraw ? (
        <>
          <Fallback onError={giveUp}>
            <SceneView
              scene={scene}
              title={sceneTitle(scene)}
              descriptionId={descriptionId}
              onLost={giveUp}
            />
          </Fallback>
          {scene.failures.length > 0 && (
            <ul className={styles.failures}>
              {scene.failures.map((failure) => (
                <li key={failure.label}>{describeFailure(failure)}</li>
              ))}
            </ul>
          )}
          {scene.warnings.length > 0 && (
            <ul className={styles.warnings}>
              {scene.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          )}
          <details>
            <summary>The drawing in words, and how to read it</summary>
            {description}
            <h4>How to read it</h4>
            <ul>
              {scene.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </details>
        </>
      ) : (
        <>
          <p>The 3D view isn&apos;t available in this browser right now. This is the design in words:</p>
          {description}
        </>
      )}
    </section>
  );
}
