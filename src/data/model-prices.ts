import { z } from "zod";
import { PublishedSource } from "@/domain/schema";

const ModelPrice = z.strictObject({
  /** The exact model ID that the API reports. */
  model: z.string().min(1),
  /** US dollars per million tokens, without caching or batch discounts. */
  inputUsdPerMTok: z.number().positive(),
  outputUsdPerMTok: z.number().positive(),
  source: PublishedSource,
  /** The day the source was read, YYYY-MM-DD. */
  checkedOn: z.iso.date(),
});
export type ModelPrice = z.infer<typeof ModelPrice>;

const source = {
  kind: "published",
  title: "Claude API pricing",
  url: "https://platform.claude.com/docs/en/about-claude/pricing",
  locator: "Model pricing table, base input tokens and output tokens",
} as const;

/** A model that isn't listed has an unknown cost. Check the source before adding one. */
export const modelPrices: readonly ModelPrice[] = z.array(ModelPrice).parse([
  {
    model: "claude-opus-5-6",
    inputUsdPerMTok: 4,
    outputUsdPerMTok: 20,
    source,
    checkedOn: "2027-01-01",
  },
  {
    model: "claude-sonnet-5-6",
    inputUsdPerMTok: 2,
    outputUsdPerMTok: 10,
    source,
    checkedOn: "2027-01-01",
  },
] satisfies ModelPrice[]);
