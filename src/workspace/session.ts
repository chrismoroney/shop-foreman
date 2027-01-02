import { z } from "zod";
import { describeIssues } from "@/agent/describe-problems";
import { woodMaterials } from "@/data/materials";
import { lumberStock } from "@/data/stock";
import { DraftBrief, emptyDraft, missingEssentials, type MissingEssential } from "@/domain/intake";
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
});
export type Session = z.infer<typeof Session>;

export const emptySession: Session = { draft: emptyDraft, log: [], composer: "", run: null };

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
): { title: string; text: string; tone: CheckResult["status"] } {
  switch (ending.status) {
    case "ready_for_approval":
      return {
        title: "Pass",
        text: demo
          ? "The design passed its checks, but the demo's hardware is made up. Don't build from it."
          : "The design passed its checks and is waiting for your approval. Approving it isn't built yet, so there is no cut list.",
        tone: "pass",
      };
    case "cannot_verify":
      return {
        title: "Can't verify",
        text: "Nothing failed, but the app can't say that this design is strong enough. Another design wouldn't help. It needs the missing information below.",
        tone: "cannot_verify",
      };
    case "not_solved":
      return {
        title: "No design passed",
        text: "The attempts are used up. This is what is still wrong with the last design. Changing the brief may help.",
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
