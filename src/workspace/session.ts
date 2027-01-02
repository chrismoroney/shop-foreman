import { z } from "zod";
import { describeIssues } from "@/agent/describe-problems";
import { woodMaterials } from "@/data/materials";
import { lumberStock } from "@/data/stock";
import { canonicalJson } from "@/approval/canonical-json";
import { FinalPlan } from "@/approval/final-plan";
import type { Revision } from "@/approval/revision";
import { DraftBrief, emptyDraft, finishBrief, missingEssentials, type MissingEssential } from "@/domain/intake";
import { CheckId, CheckResult, Design } from "@/domain/schema";

/** What the browser keeps for one brief. All of it is parsed again when it is read back. */

const LogEntry = z.strictObject({ from: z.enum(["app", "user"]), lines: z.array(z.string()) });

/** One finished attempt. Also used to read the server's stream, so fields the page doesn't use are dropped. */
export const RunAttempt = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("checked"),
    attempt: z.number().int().positive(),
    design: Design,
    results: z.array(CheckResult),
    verdict: z.object({
      status: z.enum(["pass", "fail", "cannot_verify"]),
      failed: z.array(CheckId),
      unverified: z.array(CheckId),
    }),
  }),
  z.object({
    status: z.literal("invalid"),
    attempt: z.number().int().positive(),
    issues: z.array(z.object({ path: z.string(), message: z.string() })),
  }),
]);
export type RunAttempt = z.infer<typeof RunAttempt>;

export const RunEnding = z.discriminatedUnion("status", [
  z.object({
    status: z.enum(["ready_for_approval", "cannot_verify", "not_solved"]),
    unresolved: z.array(z.string()),
  }),
  z.object({ status: z.literal("failed"), message: z.string() }),
  z.object({ status: z.literal("canceled") }),
  /** The page was refreshed or closed while the run was going. */
  z.object({ status: z.literal("interrupted") }),
]);
export type RunEnding = z.infer<typeof RunEnding>;

const Run = z.strictObject({
  /** The brief this run was for. The user may change theirs later. */
  draft: DraftBrief,
  attempts: z.array(RunAttempt),
  /** The attempt being worked on. */
  current: z.strictObject({ attempt: z.number(), maxAttempts: z.number() }).nullable(),
  /** Null while the run is going. */
  ending: RunEnding.nullable(),
});
export type Run = z.infer<typeof Run>;

export const Session = z.strictObject({
  draft: DraftBrief,
  log: z.array(LogEntry),
  /** What is in the message box. It stays there until the message has been read. */
  composer: z.string(),
  run: Run.nullable(),
  /** The server's plan for the approved revision. Null if nothing is approved. */
  approved: FinalPlan.nullable(),
});
export type Session = z.infer<typeof Session>;

export const emptySession: Session = { draft: emptyDraft, log: [], composer: "", run: null, approved: null };

const INTRO =
  "Describe the floating shelf you want in your own words. Sizes, what it will hold, where the studs are and which hardware you have are all useful.";
const COMPLETE =
  "That's everything I need. Check that the brief is right, then start the design. You can still change any answer.";

/** What the chat says next. Code picks the question and its words. */
export function nextQuestion({ draft, log }: Session): {
  asked: MissingEssential | null;
  text: string;
} {
  const untouched =
    log.length === 0 && Object.values(draft).every(({ status }) => status === "unanswered");
  if (untouched) return { asked: null, text: INTRO };
  const [asked] = missingEssentials(draft);
  return asked ? { asked, text: asked.question } : { asked: null, text: COMPLETE };
}

/** True if the brief has changed since the run, so its results are for an older one. */
export const isOutdated = ({ draft, run }: Session): boolean =>
  run !== null && JSON.stringify(draft) !== JSON.stringify(run.draft);

export interface Approvable {
  attempt: number;
  revision: Revision;
  results: CheckResult[];
}

/**
 * The revision that can be approved now: the run is over, this attempt passed
 * and the brief is still the one it was for. Null if there is none. This only
 * decides what the page offers. The server decides again for itself.
 */
export function approvable(session: Session): Approvable | null {
  const { run, draft } = session;
  if (!run?.ending || isOutdated(session)) return null;
  const passed = run.attempts.findLast(
    (attempt) => attempt.status === "checked" && attempt.verdict.status === "pass",
  );
  const finished = finishBrief(draft);
  if (passed?.status !== "checked" || !finished.ok) return null;
  const { brief, hardware } = finished;
  const { attempt, design, results } = passed;
  return { attempt, revision: { brief, hardware, design }, results };
}

/** Takes the approval away unless it is for exactly the brief, hardware and design that are there now. */
export function dropStaleApproval(session: Session): Session {
  if (!session.approved) return session;
  const now = approvable(session);
  const holds =
    now !== null && canonicalJson(now.revision) === canonicalJson(session.approved.revision);
  return holds ? session : { ...session, approved: null };
}

/** One or two lines about the design an attempt produced. */
export function describeDesign({ slab, parts, mountingPoints }: Design): string[] {
  const boards = parts.map(({ quantity, materialId, stockId }) => {
    const wood = woodMaterials.find(({ id }) => id === materialId)?.name ?? materialId;
    const size = lumberStock.find(({ id }) => id === stockId)?.nominalName ?? stockId;
    return `${quantity} × ${wood} cut from ${size}`;
  });
  const rods = mountingPoints.map(({ xIn }) => xIn).join(", ");
  return [
    `Slab ${slab.lengthIn} × ${slab.depthIn} × ${slab.thicknessIn} in: ${boards.join("; ")}.`,
    `Rods at ${rods} in from the left end.`,
  ];
}

export const describeInvalid = (attempt: Extract<RunAttempt, { status: "invalid" }>): string =>
  describeIssues(attempt.issues).replace("The model's last reply", "The model's reply");

/** The run's result in words. The tone only repeats them in color. */
export function describeEnding(
  ending: RunEnding,
  demo: boolean,
  approved = false,
): { title: string; text: string; tone: CheckResult["status"] } {
  switch (ending.status) {
    case "ready_for_approval":
      return {
        title: "Pass",
        text: [
          approved
            ? "You approved this design. Its final plan is below."
            : "The design passed its checks. There is no cut list until you approve it below.",
          ...(demo ? ["The demo's hardware is made up, so don't build from it."] : []),
        ].join(" "),
        tone: "pass",
      };
    case "cannot_verify":
      return {
        title: "Can't verify",
        text: "Nothing failed, but the app can't say that this design is strong enough. Another design wouldn't help. It needs the missing information listed below.",
        tone: "cannot_verify",
      };
    case "not_solved":
      return {
        title: "No design passed",
        text: "The attempts are used up. What couldn't be solved, and what you could change, is explained below.",
        tone: "fail",
      };
    case "failed":
      return { title: "The run stopped", text: ending.message, tone: "fail" };
    case "canceled":
      return {
        title: "Canceled",
        text: "You canceled this run. Attempts that finished are still below.",
        tone: "cannot_verify",
      };
    case "interrupted":
      return {
        title: "Interrupted",
        text: "The page was refreshed or closed during this run, so it stopped. Nothing was started again.",
        tone: "cannot_verify",
      };
  }
}
