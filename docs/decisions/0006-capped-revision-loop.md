# 6. A capped revision loop fed by structured failures

Status: proposed, 2027-01-01

## Context

A first design often fails a check. The model can revise it, but each revision costs money and time, and some requests have no solution. The model also needs to know what to change, without being given a say in whether the design passes.

## Decision

- **At most 4 attempts in total, counted by code.** A reply that doesn't match the schema uses one up. Otherwise a model that never returns a valid design would run forever.
- **Failures go back as fields, not prose.** A failed check sends its ID, actual, limit, unit and suggestion. A schema error sends its path and message. The numbers are copied from the check results, so nothing is reworded or rounded on the way, and tests can compare them exactly.
- **Each request stands alone.** It holds the latest readable design and its problems, plus any schema errors since. There is no growing chat history.
- **Stop early when only missing data is left.** No revision can supply a load rating the user doesn't have.
- **The checks decide which missing items are the design's fault.** Code runs them again on a plain design: one board of a documented wood on two evenly placed rods. What is still missing there needs data. Anything else, such as grain running the wrong way or a rod pushed upward, goes back to the model.
- **Only code sets the outcome.** The loop never reads the model's rationale or assumptions.
- **Canceling is a provider failure with the reason `canceled`.** A reply that arrives after canceling is dropped, but its usage still counts.

## Alternatives

- **Describe the failures in a paragraph.** It reads well, but the wording becomes something else to test, and a number could be lost or changed.
- **Loop until it passes, or until a budget runs out.** More designs would be solved, but the cost of an impossible request is hard to predict.
- **Mark every missing item in the checks as fixable or not.** More explicit, but it repeats in each check what running them already shows.

## Consequences

- A request with no solution costs 4 calls, and the user gets the remaining problems instead of a design.
- A shelf deeper than its hardware is rated for counts as fixable. If the user asked for that depth, a shallower shelf fails matches_request, so all 4 attempts are spent.
- Missing items are compared by their text. If a check words the same gap differently for two designs, the loop revises when it could have stopped. The cap limits the cost.
- Total usage is unknown if any call didn't report it. A partial total would look too cheap.
- The loop doesn't retry a busy or failed service. That belongs in the provider's adapter.
