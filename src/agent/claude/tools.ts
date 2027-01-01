import type Anthropic from "@anthropic-ai/sdk";
import { transformJSONSchema } from "@anthropic-ai/sdk/lib/transform-json-schema";
import { z } from "zod";
import { DesignProposal } from "@/domain/schema";
import { BriefExtraction } from "../brief-extraction";

/**
 * Strict tools accept only part of JSON Schema, so the SDK moves limits such as
 * "greater than 0" into the descriptions. The same Zod schema checks them in
 * full when the reply is parsed.
 */
function strictTool(name: string, description: string, schema: z.ZodType): Anthropic.Tool {
  const inputSchema = transformJSONSchema(z.toJSONSchema(schema));
  return {
    name,
    description,
    strict: true,
    input_schema: inputSchema as Anthropic.Tool.InputSchema,
  };
}

export const briefTool = strictTool(
  "submit_brief_answers",
  "Records what the user's message says about their shelf. Call it once for every message, with empty lists for anything the message doesn't mention.",
  BriefExtraction,
);

export const designTool = strictTool(
  "submit_design",
  "Submits one complete shelf design, which code then checks. Call it once, for a first design and for every revision.",
  DesignProposal,
);
