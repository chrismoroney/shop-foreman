import { describe, expect, it } from "vitest";
import { BriefExtraction } from "@/agent/brief-extraction";
import { briefTool, designTool } from "@/agent/claude/tools";
import { DesignProposal } from "@/domain/schema";

/** What strict tools accept, from the docs' schema rules. Anything else is a 400 error. */
const allowedKeywords = new Set([
  "type",
  "properties",
  "required",
  "additionalProperties",
  "items",
  "minItems",
  "enum",
  "const",
  "anyOf",
  "description",
]);

function checkSchema(schema: Record<string, unknown>): void {
  for (const keyword of Object.keys(schema)) expect(allowedKeywords).toContain(keyword);
  if (schema.minItems !== undefined) expect([0, 1]).toContain(schema.minItems);
  if (schema.type === "object") {
    const properties = schema.properties as Record<string, Record<string, unknown>>;
    expect(schema.additionalProperties).toBe(false);
    expect(schema.required).toEqual(Object.keys(properties));
    Object.values(properties).forEach(checkSchema);
  }
  if (schema.items) checkSchema(schema.items as Record<string, unknown>);
}

describe.each([
  [briefTool, BriefExtraction],
  [designTool, DesignProposal],
])("the $name tool", (tool, zodSchema) => {
  it("is strict and uses only what strict tools accept", () => {
    expect(tool.strict).toBe(true);
    checkSchema(tool.input_schema);
  });

  it("has exactly the fields of the Zod schema", () => {
    const properties = Object.keys(tool.input_schema.properties as object);
    expect(properties).toEqual(Object.keys(zodSchema.shape));
  });
});

it("has nowhere for the model to put a rating or a verdict", () => {
  expect(JSON.stringify(designTool.input_schema)).not.toMatch(/rating|verdict|status|pass/i);
});
