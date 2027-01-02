# 12. Evals with proven answers

Status: proposed, 2027-01-01. No model has been run on them yet.

## Context

An eval is only as good as its expected answers. A request labeled impossible that does have a solution would punish a model for being right, and nobody would notice. Wording can go wrong too: the app rejects some correct phrases, so a "clear" request might never get through.

## Decision

- **Tests prove every expected outcome.** They play each conversation through the real intake with hand-written readings, and run the real checks on a reference design or a search. Definitions are in [evals/README.md](../../evals/README.md).
- **Impossible cases need a search and a bound.** The search uses the real checks but tries only some rod positions. The bound covers all of them.
- **A misread brief is a failure, even if the design passes.**
- **The expected outcome is how the app ends, not the verdict on one design.** A rating for a shallower shelf gives `cannot_verify` on any one design, but by record 6 the loop keeps revising and ends as `not_solved`.
- **Service failures aren't scored, and unusable replies are.** The first say nothing about the model. Both are reported.

## Alternatives

- **Let a second model grade the results.** Code can already decide every outcome exactly.
- **Count every provider error as a failure.** Simpler, but a busy service would look like a bad model. The stricter rate is reported as well.

## Consequences

- If a check, limit or data file changes, a label may become wrong, and a test then fails.
- The scripted user can't repeat or rephrase, so a run is stricter than a real chat.
- 30 cases are few. They show large differences between models, not small ones.
