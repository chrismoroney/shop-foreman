import { z } from "zod";
import { MAX_MESSAGE_CHARS } from "@/agent/extract-brief";
import { DraftField } from "@/domain/intake";
import { CheckId, Hardware, ProjectBrief, type SourcedNumber } from "@/domain/schema";
import { MADE_UP_NOTE } from "./made-up-hardware";

export const Category = z.enum([
  "buildable",
  "incomplete",
  "contradictory",
  "impossible",
  "hardware_data",
]);
export type Category = z.infer<typeof Category>;

const Message = z.string().trim().min(1).max(MAX_MESSAGE_CHARS);

const noRepeats = (items: readonly string[]): boolean => new Set(items).size === items.length;

export const FollowUp = z.strictObject({
  /** Sent when the app's current question is about one of these fields. */
  replyTo: z.array(DraftField).min(1).refine(noRepeats, "fields must not repeat"),
  message: Message,
});
export type FollowUp = z.infer<typeof FollowUp>;

/** The brief is what a correct reading of the whole conversation gives. */
export const Expected = z.discriminatedUnion("outcome", [
  z.strictObject({ outcome: z.literal("ready_for_approval"), brief: ProjectBrief }),
  z.strictObject({
    outcome: z.literal("needs_information"),
    /** Every essential still open when the scripted answers run out. */
    missing: z.array(DraftField).min(1).refine(noRepeats, "fields must not repeat"),
  }),
  z.strictObject({
    outcome: z.literal("cannot_verify"),
    brief: ProjectBrief,
    /** Every check that the missing data blocks. */
    unverified: z.array(CheckId).min(1).refine(noRepeats, "checks must not repeat"),
  }),
  z.strictObject({ outcome: z.literal("not_solvable"), brief: ProjectBrief }),
]);
export type Expected = z.infer<typeof Expected>;

const isMadeUp = (number: SourcedNumber | null): boolean =>
  number === null || (number.source.kind === "user" && number.source.note === MADE_UP_NOTE);

/** No eval may look like it holds a real product's rating. */
const MadeUpHardware = Hardware.refine(
  (hardware) =>
    hardware.name.startsWith("Made-up") &&
    hardware.manufacturer === null &&
    isMadeUp(hardware.loadRatingLb) &&
    isMadeUp(hardware.ratedDepthIn) &&
    isMadeUp(hardware.ratedMomentLbIn) &&
    isMadeUp(hardware.rodDiameterIn) &&
    isMadeUp(hardware.rodLengthInsideShelfIn),
  "eval hardware must be labeled as made up",
);

export const EvalCase = z
  .strictObject({
    id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    category: Category,
    /** The first thing the user says. */
    message: Message,
    /** What the user says when asked. A question with no reply left ends the conversation. */
    followUps: z.array(FollowUp),
    /** What the conversation says about the hardware. Null if it never settles on any. */
    hardware: MadeUpHardware.nullable(),
    expected: Expected,
    /** One line on why this outcome is the right one. */
    reason: z.string().min(1).max(200).regex(/^[^\n]*$/, "must be one line"),
  })
  .superRefine(({ hardware, expected }, ctx) => {
    if (expected.outcome === "needs_information") return;
    if (expected.brief.hardwareId !== (hardware?.id ?? null)) {
      ctx.addIssue({
        code: "custom",
        path: ["expected", "brief", "hardwareId"],
        message: "the brief and the hardware don't match",
      });
    }
  });
export type EvalCase = z.infer<typeof EvalCase>;
