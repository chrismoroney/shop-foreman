import { z } from "zod";

/** Validates a data file when it loads, so a bad entry or a repeated ID stops the app. */
export function parseCatalog<T extends { id: string }>(
  schema: z.ZodType<T>,
  entries: readonly T[],
): readonly T[] {
  return z
    .array(schema)
    .superRefine((items, ctx) => {
      const seen = new Set<string>();
      items.forEach(({ id }, i) => {
        if (seen.has(id)) {
          ctx.addIssue({ code: "custom", path: [i, "id"], message: `duplicate id '${id}'` });
        }
        seen.add(id);
      });
    })
    .parse(entries);
}
