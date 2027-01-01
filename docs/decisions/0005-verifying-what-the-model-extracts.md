# 5. Verifying what the model extracts

Status: proposed, 2027-01-01

## Context

A model reads the user's chat messages and fills in the brief. If it turns "heavy board games" into 200 lb, or adds a load rating it remembers, the checks would verify the wrong shelf. The number would look like the user's own.

## Decision

- **Every claim comes with the user's exact words.** Code finds the quote in the message, reads the number and its unit itself, and stores its own reading. The model's number only has to agree.
- **Units come from the whole message.** A quote of "48" from "48 ft" can't pass as 48 in.
- **Conversions are limited to feet, yards and lb-ft.** Metric units are rejected, so the user is asked again.
- **A number with no unit counts as inches, pounds or dollars**, because the questions ask for those. It is rejected if an unknown word follows, as in "200 books". A rated moment always needs a unit, since lb-in and lb-ft are 12 times apart.
- **Ranges, lower limits and weights per foot or per item are not a total load**, so they are rejected.
- **Claims without a number need matching words too.** This covers what a rating applies to, tools, and "don't know". A plain "I don't know" counts only for the question that was asked, so the model can't use it to skip others.
- **Contradictions go back to the user.** Two different answers leave the field unanswered, whichever came last. If two products are named, the ratings are cleared as well, because they may belong to the other one.
- **"Don't know" is final only where a brief can hold it:** studs, hardware and budget. Length, depth, load and tools are asked for again.

## Alternatives

- **Trust the model and ask the user to confirm a summary.** People skim summaries, and a plausible number is easy to miss.
- **Let the latest answer win.** Smoother for corrections, but a misread message could silently replace a good value.
- **Extract with code only.** Code can find "48 in", but not reliably tell a length from a depth.

## Consequences

- Code proves that a number is the user's, not that it is in the right field. A model could still swap a length and a depth, or miss a "not" before a number. The user has to see the finished brief before relying on it.
- A correction costs one extra question.
- Unusual wording is sometimes rejected even though it is correct, such as "one hundred and sixty pounds". The user is asked again.
