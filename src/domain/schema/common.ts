import { z } from "zod";

/** All lengths are inches, all forces are pounds. Field names carry the unit. */
export const Inches = z.number().positive();
export const Pounds = z.number().positive();

/** Lowercase slug, used for part IDs and for keys into the data files. */
export const Id = z
  .string()
  .regex(/^[a-z0-9]+(?:[-_.][a-z0-9]+)*$/, "must be a lowercase slug such as 'yellow-poplar'");

export const PublishedSource = z.strictObject({
  kind: z.literal("published"),
  title: z.string().min(1),
  url: z.url({ protocol: /^https$/ }),
  /** Table, page or section, so a reader can find the exact value. */
  locator: z.string().min(1),
});
export type PublishedSource = z.infer<typeof PublishedSource>;

/** Where a number came from. A physical value without one of these cannot be represented. */
export const Source = z.discriminatedUnion("kind", [
  PublishedSource,
  z.strictObject({
    kind: z.literal("user"),
    /** What the user read it from, e.g. "printed on the packaging". */
    note: z.string().min(1),
  }),
]);
export type Source = z.infer<typeof Source>;

export const SourcedNumber = z.strictObject({
  value: z.number().positive(),
  source: Source,
});
export type SourcedNumber = z.infer<typeof SourcedNumber>;

/** For the built-in data files, where "the user said so" is not an acceptable source. */
export const PublishedNumber = z.strictObject({
  value: z.number().positive(),
  source: PublishedSource,
});
export type PublishedNumber = z.infer<typeof PublishedNumber>;
