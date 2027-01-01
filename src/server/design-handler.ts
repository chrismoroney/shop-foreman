import { z } from "zod";
import { runDesignLoop, type LoopEvent, type LoopOutcome } from "@/agent/design-loop";
import { totalCostUsd } from "@/agent/model-cost";
import { checkData } from "@/data";
import { DraftBrief, finishBrief } from "@/domain/intake";
import { connectClaude, type Connection } from "./claude";
import { errorResponse, logFailure, readInput, streamEvents } from "./http";

/** Takes the draft and not a brief, so that code works out the brief and the hardware's source. */
const DesignInput = z.strictObject({ draft: DraftBrief });

export type DesignEvent =
  | Exclude<LoopEvent, { type: "finished" }>
  /** costUsd is null if unknown. */
  | { type: "finished"; outcome: LoopOutcome; costUsd: number | null };

export async function handleDesign(
  request: Request,
  connect: () => Connection = connectClaude,
): Promise<Response> {
  const read = await readInput(request, DesignInput);
  if (!read.ok) return read.response;
  const finished = finishBrief(read.input.draft);
  if (!finished.ok) {
    const error = { code: "incomplete_brief", message: "Some questions are still open." } as const;
    return errorResponse(422, error, { missing: finished.missing });
  }
  const connection = connect();
  if (!connection.ok) return errorResponse(503, connection.error);

  const { brief, hardware } = finished;
  return streamEvents<DesignEvent>(request, async (send, signal) => {
    const onEvent = (event: LoopEvent) => {
      if (event.type !== "finished") return send(event);
      const { outcome } = event;
      if (outcome.status === "provider_failure") logFailure(outcome.failure);
      send({ ...event, costUsd: totalCostUsd(outcome.attempts.map(({ report }) => report)) });
    };
    await runDesignLoop(connection.provider, { brief, hardware, data: checkData }, { signal, onEvent });
  });
}
