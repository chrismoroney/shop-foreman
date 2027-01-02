import { z } from "zod";
import { describeFailure } from "@/agent/describe-problems";
import { extractBrief } from "@/agent/extract-brief";
import { totalCostUsd } from "@/agent/model-cost";
import type { CallReport, FailureReason } from "@/agent/provider";
import type { RejectedClaim } from "@/agent/verify-extraction";
import { DraftBrief, DraftField, missingEssentials, type MissingEssential } from "@/domain/intake";
import { connectClaude, type Connection } from "./claude";
import { errorResponse, logFailure, readInput, streamEvents } from "./http";

export const MAX_MESSAGE_CHARS = 4_000;

const BriefInput = z.strictObject({
  message: z.string().trim().min(1).max(MAX_MESSAGE_CHARS),
  draft: DraftBrief,
  /** The field that the message replies to. The question itself is looked up here, not trusted. */
  asked: DraftField.nullable(),
});

export type BriefEvent =
  | { type: "started" }
  | {
      type: "finished";
      /** Unchanged if the call failed. */
      draft: DraftBrief;
      rejected: RejectedClaim[];
      missing: MissingEssential[];
      failure: { reason: FailureReason; message: string } | null;
      report: CallReport;
      /** Null if unknown. */
      costUsd: number | null;
    };

/** One chat message in, the updated draft and what is still missing out. */
export async function handleBrief(
  request: Request,
  connect: () => Connection = connectClaude,
): Promise<Response> {
  const read = await readInput(request, BriefInput);
  if (!read.ok) return read.response;
  const connection = connect();
  if (!connection.ok) return errorResponse(503, connection.error);

  const { message, draft, asked } = read.input;
  const question = missingEssentials(draft).find(({ field }) => field === asked) ?? null;
  return streamEvents<BriefEvent>(request, async (send, signal) => {
    send({ type: "started" });
    const outcome = await extractBrief(
      connection.provider,
      { message, draft, asked: question },
      { signal },
    );
    if (!outcome.ok) logFailure(outcome.failure);
    send({
      type: "finished",
      draft: outcome.draft,
      rejected: outcome.ok ? outcome.rejected : [],
      missing: missingEssentials(outcome.draft),
      failure: outcome.ok
        ? null
        : { reason: outcome.failure.reason, message: describeFailure(outcome.failure) },
      report: outcome.report,
      costUsd: totalCostUsd([outcome.report]),
    });
  });
}
