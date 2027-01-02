import { PublishedNumber } from "@/domain/schema";

/** For rough cost estimates only. Real costs always use the tokens that the API reports. */

/** On the tokenizer that every model in model-prices.ts uses. Checked 2027-01-01. */
export const charsPerToken: PublishedNumber = PublishedNumber.parse({
  value: 2.5,
  source: {
    kind: "published",
    title: "Claude Opus 5.6 overview",
    url: "https://platform.claude.com/docs/en/models/opus-5-6/overview",
    locator: "Compare models, Context: 1M tokens is roughly 2.5M Unicode characters",
  },
} satisfies PublishedNumber);

/** What the API adds to every request that has tools. Checked 2027-01-01. */
export const toolPromptTokens: PublishedNumber = PublishedNumber.parse({
  value: 285,
  source: {
    kind: "published",
    title: "Claude API pricing",
    url: "https://platform.claude.com/docs/en/about-claude/pricing",
    locator: "Tool use pricing, Claude Opus 5.6 and Claude Sonnet 5.6 with tool choice auto",
  },
} satisfies PublishedNumber);
