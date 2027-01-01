import { z } from "zod";
import type { ProviderFailure, ProviderResult } from "./provider";

/** Checks a provider's output against a schema. Every provider goes through this, so none has to be trusted. */
export function parseOutput<T>(result: ProviderResult, schema: z.ZodType<T>): ProviderResult<T> {
  if (!result.ok) return result;
  const parsed = schema.safeParse(result.output);
  if (parsed.success) return { ok: true, output: parsed.data, report: result.report };
  const failure: ProviderFailure = {
    reason: "invalid_output",
    detail: z.prettifyError(parsed.error),
    issues: parsed.error.issues.map(({ path, message }) => ({
      path: path.map(String).join("."),
      message,
    })),
  };
  return { ok: false, failure, report: result.report };
}
