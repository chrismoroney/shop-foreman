import Anthropic from "@anthropic-ai/sdk";
import type {
  CallOptions,
  ExtractBriefRequest,
  FailureReason,
  ModelProvider,
  ProposeDesignRequest,
  ProviderFailure,
  ProviderResult,
  TokenUsage,
} from "../provider";
import { MAX_OUTPUT_TOKENS, MAX_REQUEST_BYTES } from "./limits";
import { briefMessage, briefSystem, designMessage, designSystem } from "./prompts";
import { briefTool, designTool } from "./tools";

/** The default on Claude Opus 5.6, set here so that a change of model can't change it. */
export const EFFORT = "medium";

const failed = (reason: FailureReason, detail: string): { ok: false; failure: ProviderFailure } => ({
  ok: false,
  failure: { reason, detail },
});

/** Null if caching was used, which this app never asks for, because it is priced differently. */
function readUsage(usage: Anthropic.Usage): TokenUsage | null {
  if (usage.cache_creation_input_tokens || usage.cache_read_input_tokens) return null;
  return { inputTokens: usage.input_tokens, outputTokens: usage.output_tokens };
}

/** A tool call counts only if the stop reason is tool_use. After any other stop it may be cut short. */
function readReply(
  { stop_reason, stop_details, content }: Anthropic.Message,
  toolName: string,
): { ok: true; output: unknown } | { ok: false; failure: ProviderFailure } {
  switch (stop_reason) {
    case "tool_use": {
      const calls = content.filter((block) => block.type === "tool_use");
      const [call] = calls;
      return call && calls.length === 1 && call.name === toolName
        ? { ok: true, output: call.input }
        : failed("invalid_output", `The reply has to call ${toolName} exactly once.`);
    }
    case "end_turn":
      return failed("invalid_output", `The reply didn't call ${toolName}.`);
    case "schema_enforcement_failed":
      return failed("invalid_output", `The reply didn't match the schema of ${toolName}.`);
    case "max_tokens":
    case "model_context_window_exceeded":
      return failed("truncated", `The reply stopped early: ${stop_reason}.`);
    case "refusal":
      return failed("refused", `Refusal category: ${stop_details?.category ?? "none given"}.`);
    default:
      return failed("unknown", `Unexpected stop reason: ${stop_reason}.`);
  }
}

function reasonForStatus(status: number): FailureReason {
  if (status === 401 || status === 403) return "authentication";
  if (status === 408 || status === 504) return "timeout";
  if (status === 429) return "rate_limited";
  return status >= 500 ? "unavailable" : "invalid_request";
}

/** Error messages can repeat what was sent, so only a rejected request's message is kept. */
function readError(error: unknown): { ok: false; failure: ProviderFailure } {
  if (error instanceof Anthropic.APIUserAbortError) return failed("canceled", "The call was canceled.");
  if (error instanceof Anthropic.APIConnectionTimeoutError) return failed("timeout", "No reply in time.");
  if (error instanceof Anthropic.APIConnectionError) return failed("unavailable", "Couldn't connect.");
  if (error instanceof Anthropic.APIError && typeof error.status === "number") {
    const { status, type, requestID, apiMessage } = error;
    const reason = reasonForStatus(status);
    const message = reason === "invalid_request" && apiMessage ? ` ${apiMessage}` : "";
    const detail = `HTTP ${status}, ${type ?? "no error type"}, request ${requestID ?? "unknown"}.`;
    return failed(reason, detail + message);
  }
  return failed("unknown", error instanceof Error ? error.name : "Not an error object.");
}

/**
 * Talks to the Claude API. Each call is a single user message with no history,
 * so no thinking blocks are ever sent back. The SDK retries busy and failed
 * requests. See docs/decisions/0007.
 */
export class ClaudeProvider implements ModelProvider {
  readonly #client: Pick<Anthropic, "messages">;
  readonly #model: string;

  constructor(client: Pick<Anthropic, "messages">, model: string) {
    this.#client = client;
    this.#model = model;
  }

  extractBrief(request: ExtractBriefRequest, options?: CallOptions): Promise<ProviderResult> {
    return this.#call(briefTool, briefSystem, briefMessage(request), options);
  }

  proposeDesign(request: ProposeDesignRequest, options?: CallOptions): Promise<ProviderResult> {
    return this.#call(designTool, designSystem, designMessage(request), options);
  }

  async #call(
    tool: Anthropic.Tool,
    system: string,
    content: string,
    { signal }: CallOptions = {},
  ): Promise<ProviderResult> {
    const params: Anthropic.MessageCreateParamsNonStreaming = {
      model: this.#model,
      max_tokens: MAX_OUTPUT_TOKENS,
      thinking: { type: "adaptive" },
      output_config: { effort: EFFORT },
      system,
      tools: [tool],
      // Opus 5.6 rejects a forced tool, so the prompt asks for the call instead.
      tool_choice: { type: "auto", disable_parallel_tool_use: true },
      messages: [{ role: "user", content }],
    };
    const bytes = new TextEncoder().encode(JSON.stringify(params)).length;
    if (bytes > MAX_REQUEST_BYTES) {
      const detail = `Not sent: the request is ${bytes} bytes and the limit is ${MAX_REQUEST_BYTES}.`;
      const usage = { inputTokens: 0, outputTokens: 0 };
      return { ...failed("invalid_request", detail), report: { model: this.#model, latencyMs: 0, usage } };
    }

    const startedAt = performance.now();
    const report = (model: string, usage: TokenUsage | null) => ({
      model,
      latencyMs: Math.round(performance.now() - startedAt),
      usage,
    });
    try {
      const message = await this.#client.messages.create(params, signal ? { signal } : {});
      return {
        ...readReply(message, tool.name),
        report: report(message.model, readUsage(message.usage)),
      };
    } catch (error) {
      return { ...readError(error), report: report(this.#model, null) };
    }
  }
}
