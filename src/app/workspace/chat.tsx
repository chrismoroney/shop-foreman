"use client";

import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { MAX_MESSAGE_CHARS } from "@/agent/extract-brief";
import { nextQuestion } from "@/workspace/session";
import { activeSession, nextExample, type Workspace, type WorkspaceState } from "@/workspace/store";
import styles from "./workspace.module.css";

function Bubble({ from, children }: { from: "app" | "user"; children: ReactNode }) {
  return (
    <li className={from === "user" ? styles.fromUser : styles.fromApp}>
      <span className={styles.hidden}>{from === "user" ? "You: " : "Shop Foreman: "}</span>
      {children}
    </li>
  );
}

const Lines = ({ lines }: { lines: string[] }) => lines.map((line, i) => <p key={i}>{line}</p>);

export function Chat({
  workspace,
  state,
  available,
}: {
  workspace: Workspace;
  state: WorkspaceState;
  /** False if there is no model to read messages. */
  available: boolean;
}) {
  const id = useId();
  const session = activeSession(state);
  const { asked, text } = nextQuestion(session);
  const { task, chatError } = state;
  const reading = task?.kind === "message";
  const example = nextExample(state);
  const inDemo = state.demo !== null;

  const log = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);

  // Keeps the latest message in view.
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [session.log.length, reading, text, chatError]);

  // A button can disappear while it has the focus, and a keyboard user would lose their place.
  const waiting = task !== null;
  const heldFocus = useRef(false);
  useEffect(() => {
    if (heldFocus.current && document.activeElement === document.body) {
      (composer.current ?? heading.current)?.focus();
    }
    heldFocus.current = panel.current?.contains(document.activeElement) ?? false;
  }, [waiting, example]);

  // Switching to another brief removes the button that did it. A first load leaves the focus alone.
  const switched = state.generation > 0;
  useEffect(() => {
    if (switched) heading.current?.focus();
  }, [switched]);

  const send = () => {
    heldFocus.current = true;
    void workspace.send();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    // While an input method is composing, Enter picks a character.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    send();
  };

  const canSend = !waiting && (inDemo ? example !== null : session.composer.trim() !== "");
  const sendLabel = chatError ? "Try again" : inDemo ? "Send this example message" : "Send";

  return (
    <section className={styles.chat} aria-labelledby={`${id}-title`} ref={panel}>
      <h2 id={`${id}-title`} tabIndex={-1} ref={heading}>
        Chat
      </h2>
      <div className={styles.log} role="log" aria-label="Conversation" tabIndex={0} ref={log}>
        <ol>
          {session.log.map(({ from, lines }, i) => (
            <Bubble key={i} from={from}>
              <Lines lines={lines} />
            </Bubble>
          ))}
          <Bubble from="app">
            <p id={`${id}-question`}>{text}</p>
            {asked?.field === "load" && session.draft.lengthIn.status === "answered" && (
              <p>
                Not sure? <a href="#typical-load">See a typical load with its source</a>.
              </p>
            )}
          </Bubble>
          {reading && (
            <>
              <Bubble from="user">
                <p>{task.message}</p>
              </Bubble>
              <Bubble from="app">
                <p>Reading your message…</p>
              </Bubble>
            </>
          )}
        </ol>
      </div>

      {chatError && (
        <p role="alert" className={styles.error}>
          {chatError} Nothing in the brief changed, and your message is still here.
        </p>
      )}

      {!available && <p>Answer in the form instead. The questions here follow along.</p>}
      {available && (!inDemo || example !== null) && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
        >
          {inDemo ? (
            <p className={styles.example}>
              <span>Next example message:</span> {example}
            </p>
          ) : (
            <>
              <label htmlFor={`${id}-message`}>Your message</label>
              <textarea
                id={`${id}-message`}
                ref={composer}
                rows={3}
                maxLength={MAX_MESSAGE_CHARS}
                aria-describedby={`${id}-question ${id}-hint`}
                value={session.composer}
                readOnly={waiting}
                onChange={(event) => workspace.compose(event.target.value)}
                onKeyDown={onKeyDown}
              />
              <p id={`${id}-hint`} className={styles.hint}>
                Enter sends, and Shift+Enter starts a new line. Messages go to the Claude API, which
                costs money.
              </p>
            </>
          )}
          <div className={styles.actions}>
            {/* Not really disabled, because that would take the focus away. */}
            <button type="submit" className={styles.primary} aria-disabled={!canSend}>
              {sendLabel}
            </button>
            {reading && (
              <button type="button" onClick={workspace.cancel}>
                Cancel
              </button>
            )}
          </div>
        </form>
      )}
      {inDemo && example === null && asked && (
        <p>The script has no more messages. Use the form to answer what is left.</p>
      )}
    </section>
  );
}
