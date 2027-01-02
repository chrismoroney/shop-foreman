import { canonicalJson } from "@/approval/canonical-json";
import { extractBrief } from "@/agent/extract-brief";
import type { CallReport, ModelProvider, ProviderFailure } from "@/agent/provider";
import type { RejectedClaim } from "@/agent/verify-extraction";
import { emptyDraft, missingEssentials, type DraftBrief, type MissingEssential } from "@/domain/intake";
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

export interface Conversation {
  draft: DraftBrief;
  rejected: RejectedClaim[];
  unusedReplies: number;
  /** One for each message sent. */
  reports: CallReport[];
  /** Why the conversation stopped early, or null if it ran to its end. */
  failure: ProviderFailure | null;
}

/** Plays a case's messages through the app's intake. The tests that prove the cases use this too. */
export async function converse(
  provider: ModelProvider,
  { message, followUps }: Pick<EvalCase, "message" | "followUps">,
): Promise<Conversation> {
  const unused = [...followUps];
  const rejected: RejectedClaim[] = [];
  const reports: CallReport[] = [];
  let draft = emptyDraft;
  let next: { message: string; asked: MissingEssential | null } | null = { message, asked: null };
  while (next) {
    const read = await extractBrief(provider, { ...next, draft });
    reports.push(read.report);
    if (!read.ok) {
      return { draft, rejected, reports, unusedReplies: unused.length, failure: read.failure };
    }
    draft = read.draft;
    rejected.push(...read.rejected);
    const found = nextReply(unused, missingEssentials(draft));
    if (found) unused.splice(unused.indexOf(found.reply), 1);
    next = found && { message: found.reply.message, asked: found.asked };
  }
  return { draft, rejected, reports, unusedReplies: unused.length, failure: null };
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
