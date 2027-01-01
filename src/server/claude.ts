import "server-only";
import Anthropic, { type ClientOptions } from "@anthropic-ai/sdk";
import { ClaudeProvider } from "@/agent/claude/claude-provider";
import type { ModelProvider } from "@/agent/provider";

/** The only module that reads the API key. "server-only" fails the build if client code imports it. */

type Env = Readonly<Record<string, string | undefined>>;

export const DEFAULT_MODEL = "claude-opus-5-6";

export interface ConfigError {
  code: "missing_api_key" | "invalid_api_key";
  message: string;
}

export type Connection =
  | { ok: true; provider: ModelProvider; model: string }
  | { ok: false; error: ConfigError };

export const modelFrom = (env: Env): string => env.SHOP_FOREMAN_MODEL?.trim() || DEFAULT_MODEL;

/** Returns a provider and never the key. `fetch` is replaced in tests. */
export function connectClaude(
  env: Env = process.env,
  options: Pick<ClientOptions, "fetch" | "maxRetries"> = {},
): Connection {
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) {
    const message = "No Claude API key is set. Put ANTHROPIC_API_KEY in .env.local and restart.";
    return { ok: false, error: { code: "missing_api_key", message } };
  }
  // A key that can't go in a header would end up in the error message that says so.
  if (!/^[\x21-\x7e]+$/.test(apiKey)) {
    const message = "ANTHROPIC_API_KEY has a space or another character that no key has.";
    return { ok: false, error: { code: "invalid_api_key", message } };
  }
  const model = modelFrom(env);
  // Fixed log level, so that an environment variable can't turn on logging of whole requests.
  const client = new Anthropic({ ...options, apiKey, logLevel: "warn" });
  return { ok: true, provider: new ClaudeProvider(client, model), model };
}
