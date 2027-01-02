"use client";

import { useState, useSyncExternalStore } from "react";
import { missingEssentials } from "@/domain/intake";
import { demoBackend } from "@/workspace/demo-backend";
import { serverBackend } from "@/workspace/server-backend";
import { activeSession, createWorkspace, initialState } from "@/workspace/store";
import { BriefForm } from "./brief-form";
import { Chat } from "./chat";
import { DesignRun } from "./design-run";
import styles from "./workspace.module.css";

/** Some browsers throw when storage is blocked. */
function browserStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

const create = () =>
  createWorkspace({ storage: browserStorage(), server: serverBackend(), demo: demoBackend() });

/** `apiProblem` says in plain words why the model can't be used, or is null if it can. */
export function Workspace({ apiProblem }: { apiProblem: string | null }) {
  const [workspace] = useState(create);
  // The server renders a fresh start. The browser then switches to what it saved.
  const state = useSyncExternalStore(workspace.subscribe, workspace.getState, () => initialState);
  const session = activeSession(state);
  const inDemo = state.demo !== null;
  const missing = missingEssentials(session.draft);

  const startOver = () => {
    if (window.confirm("Clear the chat, the brief and the results?")) workspace.startOver();
  };

  return (
    <>
      {inDemo && (
        <section className={styles.banner} aria-label="Demo mode">
          <p>
            <strong>Demo mode.</strong> The model&apos;s replies are scripted, and no AI is used.
            The checks are real. The hardware is <strong>made up</strong>, so don&apos;t build from
            this.
          </p>
          <div className={styles.actions}>
            <button type="button" onClick={workspace.startDemo}>
              Restart the demo
            </button>
            <button type="button" onClick={workspace.leaveDemo}>
              Leave the demo
            </button>
          </div>
        </section>
      )}
      {!inDemo && apiProblem && (
        <section className={styles.banner} aria-label="Model not available">
          <p>
            <strong>The chat and the designer are off.</strong> {apiProblem} You can still fill in
            the brief, or see how the app works in a demo. It uses scripted replies for one example
            shelf with made-up hardware, and runs the real checks on it.
          </p>
          <div className={styles.actions}>
            <button type="button" className={styles.primary} onClick={workspace.startDemo}>
              Try the demo
            </button>
          </div>
        </section>
      )}
      {!state.saved && (
        <p className={styles.banner}>
          Your browser isn&apos;t keeping this page&apos;s state, so a refresh will lose it.
        </p>
      )}

      <div className={styles.columns}>
        <Chat
          key={`chat-${state.generation}`}
          workspace={workspace}
          state={state}
          available={inDemo || apiProblem === null}
        />
        <BriefForm
          key={`brief-${state.generation}`}
          workspace={workspace}
          session={session}
          missing={missing}
          inDemo={inDemo}
          locked={state.task !== null}
          notice={state.notice}
        />
      </div>

      <DesignRun
        key={`design-${state.generation}`}
        workspace={workspace}
        session={session}
        missing={missing}
        inDemo={inDemo}
        available={inDemo || apiProblem === null}
        busy={state.task !== null}
      />

      {!inDemo && (
        <p>
          <button type="button" className={styles.startOver} onClick={startOver}>
            Start over
          </button>
        </p>
      )}
    </>
  );
}
