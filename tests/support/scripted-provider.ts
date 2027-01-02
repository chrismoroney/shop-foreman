import type {
  CallReport,
  ExtractBriefRequest,
  ModelProvider,
  ProposeDesignRequest,
  ProviderFailure,
  ProviderResult,
} from "@/agent/provider";

export type ScriptedReply = { job: "extractBrief" | "proposeDesign" } & (
  | { output: unknown }
  | { failure: ProviderFailure }
) & { report?: Partial<CallReport> };

export type RecordedRequest =
  | { job: "extractBrief"; request: ExtractBriefRequest }
  | { job: "proposeDesign"; request: ProposeDesignRequest };

/**
 * A stand-in for a model that gives fixed replies in order and never touches
 * the network. It throws if it is called more often, or for another job, than
 * the script says, because that is a mistake in the test.
 */
export class ScriptedProvider implements ModelProvider {
  readonly requests: RecordedRequest[] = [];
  readonly #replies: ScriptedReply[];

  constructor(replies: readonly ScriptedReply[]) {
    this.#replies = [...replies];
  }

  async extractBrief(request: ExtractBriefRequest): Promise<ProviderResult> {
    return this.#reply({ job: "extractBrief", request });
  }

  async proposeDesign(request: ProposeDesignRequest): Promise<ProviderResult> {
    return this.#reply({ job: "proposeDesign", request });
  }

  #reply(call: RecordedRequest): ProviderResult {
    this.requests.push(call);
    const reply = this.#replies.shift();
    if (reply?.job !== call.job) {
      throw new Error(`script expected ${reply?.job ?? "no more calls"}, got ${call.job}`);
    }
    const report = { model: "scripted", latencyMs: 0, usage: null, ...reply.report };
    return "failure" in reply
      ? { ok: false, failure: reply.failure, report }
      : { ok: true, output: reply.output, report };
  }
}
