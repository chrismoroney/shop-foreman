import { canonicalJson } from "@/approval/canonical-json";
import type { MissingEssential } from "@/domain/intake";
import type { Hardware, ProjectBrief, SourcedNumber } from "@/domain/schema";
import type { EvalCase, FollowUp } from "./schema";

/**
 * The scripted user's reply. The app always asks its first open question, and
 * each reply is used once. Null ends the conversation: the user has nothing
 * to add, so what is still missing stays missing.
 */
export function nextReply(
  unused: readonly FollowUp[],
  missing: readonly MissingEssential[],
): { asked: MissingEssential; reply: FollowUp } | null {
  const [asked] = missing;
  const reply = asked && unused.find(({ replyTo }) => replyTo.includes(asked.field));
  return asked && reply ? { asked, reply } : null;
}

const valueOf = (number: SourcedNumber | null): number | null => number?.value ?? null;

/** Leaves out the name and where each number came from, which depend on the words quoted. */
const values = (hardware: Hardware | null) =>
  hardware && {
    loadRatingLb: valueOf(hardware.loadRatingLb),
    ratingBasis: hardware.ratingBasis,
    rodsPerBracket: hardware.rodsPerBracket,
    ratedDepthIn: valueOf(hardware.ratedDepthIn),
    ratedMomentLbIn: valueOf(hardware.ratedMomentLbIn),
    ratedMomentBasis: hardware.ratedMomentBasis,
    rodDiameterIn: valueOf(hardware.rodDiameterIn),
    rodLengthInsideShelfIn: valueOf(hardware.rodLengthInsideShelfIn),
  };

/**
 * Whether the app understood the request. A design that passes for a misread
 * brief is a shelf the user didn't ask for, so it can't count as a success.
 */
export function readCorrectly(
  { hardware, expected }: EvalCase,
  read: { brief: ProjectBrief; hardware: Hardware | null },
): boolean {
  if (expected.outcome === "needs_information") return false;
  return (
    canonicalJson({ brief: read.brief, hardware: values(read.hardware) }) ===
    canonicalJson({ brief: expected.brief, hardware: values(hardware) })
  );
}
