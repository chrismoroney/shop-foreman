import { z } from "zod";
import { MAX_MESSAGE_CHARS } from "@/agent/extract-brief";
import { exampleMessages } from "@/demo/example-chat";
import {
  confirmReferenceLoad,
  editAnswer,
  leaveHardwareBlank,
  missingEssentials,
  type Answer,
  type DraftBrief,
  type DraftField,
  type DraftValue,
} from "@/domain/intake";
import type { ReferenceLoad } from "@/domain/schema";
import type { Backend } from "./backend";
import { clearedByEdit, describeReply } from "./fields";
import {
  approvable,
  dropStaleApproval,
  emptySession,
  nextQuestion,
  Session,
  type Run,
  type RunEnding,
} from "./session";

/** Change the number if the saved shape changes. Older saves are then ignored. */
const STORAGE_KEY = "shop-foreman.workspace.3";
const APPROVAL_CANCELED =
  "The brief changed, so your approval is canceled and the final plan is gone.";
const UNEXPECTED = "Something went wrong on this page.";

const Saved = z.strictObject({
  own: Session,
  /** Kept apart, so that trying the demo never touches the user's own brief. */
  demo: Session.nullable(),
});

export interface WorkspaceState extends z.infer<typeof Saved> {
  /** What is being waited for. The brief can't change in the meantime. */
  task: { kind: "message"; message: string } | { kind: "design" } | { kind: "approval" } | null;
  /** Why the last message wasn't read, in plain words. */
  chatError: string | null;
  /** Something the user should know about their last edit. */
  notice: string | null;
  /** False if the browser refused to keep the state. */
  saved: boolean;
  /** Goes up when another brief is shown, so that forms start over. */
  generation: number;
}

export const initialState: WorkspaceState = {
  own: emptySession,
  demo: null,
  task: null,
  chatError: null,
  notice: null,
  saved: true,
  generation: 0,
};

export const activeSession = ({ own, demo }: WorkspaceState): Session => demo ?? own;

/** The demo's next message to send. Null outside the demo and when there is nothing left to say. */
export function nextExample({ demo }: WorkspaceState): string | null {
  if (!demo || missingEssentials(demo.draft).length === 0) return null;
  const sent = demo.log.filter(({ from }) => from === "user").length;
  return exampleMessages[sent]?.message ?? null;
}

const interrupted = (session: Session): Session =>
  session.run && session.run.ending === null
    ? { ...session, run: { ...session.run, current: null, ending: { status: "interrupted" } } }
    : session;

type Store = Pick<Storage, "getItem" | "setItem">;

/** What was saved, or a fresh start if it is missing, damaged or from an older version. */
export function restore(storage: Store | null): WorkspaceState {
  try {
    const saved = Saved.safeParse(JSON.parse(storage?.getItem(STORAGE_KEY) ?? "null"));
    if (!saved.success) return initialState;
    const { own, demo } = saved.data;
    const reopen = (session: Session) => dropStaleApproval(interrupted(session));
    return { ...initialState, own: reopen(own), demo: demo && reopen(demo) };
  } catch {
    return initialState;
  }
}

export interface WorkspaceOptions {
  /** Null if the browser has none. */
  storage: Store | null;
  server: Backend;
  demo: Backend;
}

/** Holds the page's state and everything that can happen to it. Components only show it. */
export function createWorkspace({ storage, server, demo }: WorkspaceOptions) {
  let state = restore(storage);
  let running: AbortController | null = null;
  const listeners = new Set<() => void>();

  function update(change: Partial<WorkspaceState>): void {
    state = { ...state, ...change };
    try {
      if (!storage) throw new Error("no storage");
      storage.setItem(STORAGE_KEY, JSON.stringify({ own: state.own, demo: state.demo }));
      state = { ...state, saved: true };
    } catch {
      state = { ...state, saved: false };
    }
    for (const listener of listeners) listener();
  }

  /** Every change to a session goes through here, so none can leave an old approval standing. */
  function updateSession(change: Partial<Session>, more: Partial<WorkspaceState> = {}): void {
    const before = activeSession(state);
    const session = dropStaleApproval({ ...before, ...change });
    const canceled = before.approved && !session.approved && !change.run;
    const notice = canceled ? { notice: [APPROVAL_CANCELED, more.notice ?? ""].join(" ").trim() } : {};
    update({ ...more, ...notice, ...(state.demo ? { demo: session } : { own: session }) });
  }

  const updateRun = (change: Partial<Run>, more?: Partial<WorkspaceState>): void => {
    const { run } = activeSession(state);
    if (run) updateSession({ run: { ...run, ...change } }, more);
  };

  const backend = (): Backend => (state.demo ? demo : server);

  function cancel(): void {
    running?.abort();
    running = null;
    if (state.task?.kind === "design") {
      updateRun({ current: null, ending: { status: "canceled" } }, { task: null });
    } else if (state.task) update({ task: null });
  }

  /** Only if nothing is running, because the work in progress is for the brief as it was. */
  function changeDraft(change: (draft: DraftBrief) => DraftBrief, edited: DraftField): void {
    if (state.task) return;
    const { draft } = activeSession(state);
    const next = change(draft);
    if (next !== draft) updateSession({ draft: next }, { notice: clearedByEdit(draft, next, edited) });
  }

  return {
    getState: (): WorkspaceState => state,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    compose: (composer: string): void => updateSession({ composer }),

    edit: (field: DraftField, answer: Answer<DraftValue<DraftField>>): void =>
      changeDraft((draft) => editAnswer(draft, field, answer), field),

    leaveHardwareBlank: (): void => changeDraft(leaveHardwareBlank, "hardwareName"),

    /** False if the total isn't in the range that the source supports. */
    useReferenceLoad(reference: ReferenceLoad, totalLb: number): boolean {
      const next = confirmReferenceLoad(activeSession(state).draft, reference, totalLb);
      if (next) changeDraft(() => next, "load");
      return next !== null;
    },

    /** Sends the message in the box, or the demo's next one. Also how to try again after an error. */
    async send(): Promise<void> {
      const session = activeSession(state);
      const message = (state.demo ? (nextExample(state) ?? "") : session.composer).trim();
      if (state.task || message === "") return;
      if (message.length > MAX_MESSAGE_CHARS) {
        const limit = MAX_MESSAGE_CHARS.toLocaleString("en-US");
        return update({ chatError: `That message is too long. The limit is ${limit} characters.` });
      }
      const { asked, text } = nextQuestion(session);
      const controller = new AbortController();
      running = controller;
      update({ task: { kind: "message", message }, chatError: null, notice: null });
      const result = await backend()
        .readMessage({ message, draft: session.draft, asked }, controller.signal)
        .catch(() => ({ ok: false as const, message: UNEXPECTED }));
      // Canceled, so whatever came back is dropped.
      if (running !== controller) return;
      running = null;
      if (!result.ok) return update({ task: null, chatError: result.message });
      const { draft, rejected } = result;
      const log: Session["log"] = [
        ...session.log,
        { from: "app", lines: [text] },
        { from: "user", lines: [message] },
        { from: "app", lines: describeReply(session.draft, draft, rejected) },
      ];
      updateSession({ draft, log, composer: "" }, { task: null });
    },

    /** Starts the design loop, or starts it again. */
    async design(): Promise<void> {
      const { draft } = activeSession(state);
      if (state.task || missingEssentials(draft).length > 0) return;
      const controller = new AbortController();
      running = controller;
      const run: Run = { draft, attempts: [], current: null, ending: null };
      updateSession({ run }, { task: { kind: "design" }, notice: null });
      const ending = await backend()
        .design(
          draft,
          (progress) => {
            if (running !== controller) return;
            if (progress.type === "attempt_started") {
              const { attempt, maxAttempts } = progress;
              return updateRun({ current: { attempt, maxAttempts } });
            }
            const attempts = activeSession(state).run?.attempts ?? [];
            updateRun({ current: null, attempts: [...attempts, progress.attempt] });
          },
          controller.signal,
        )
        .catch((): RunEnding => ({ status: "failed", message: UNEXPECTED }));
      if (running !== controller) return;
      running = null;
      updateRun({ current: null, ending }, { task: null });
    },

    /**
     * Approves the revision that the screen showed, by its hash, and asks the
     * server for the final plan. Returns what went wrong in plain words, or null.
     */
    async approve(hash: string): Promise<string | null> {
      const now = approvable(activeSession(state));
      if (state.task || !now) return "There is no design to approve right now.";
      const controller = new AbortController();
      running = controller;
      update({ task: { kind: "approval" }, notice: null });
      const result = await backend()
        .finalPlan({ ...now.revision, hash }, controller.signal)
        .catch(() => ({ ok: false as const, message: UNEXPECTED }));
      if (running !== controller) return null;
      running = null;
      if (!result.ok) {
        update({ task: null });
        return result.message;
      }
      updateSession({ approved: result.plan }, { task: null });
      return activeSession(state).approved ? null : "The server's plan is for another design.";
    },

    cancel,

    /** Opens the demo, or starts it over. */
    startDemo(): void {
      cancel();
      const { own, saved, generation } = state;
      update({ ...initialState, own, saved, demo: emptySession, generation: generation + 1 });
    },
    leaveDemo(): void {
      cancel();
      const { own, saved, generation } = state;
      update({ ...initialState, own, saved, generation: generation + 1 });
    },
    /** Clears the user's own brief. */
    startOver(): void {
      cancel();
      update({ ...initialState, generation: state.generation + 1 });
    },
  };
}

export type Workspace = ReturnType<typeof createWorkspace>;
