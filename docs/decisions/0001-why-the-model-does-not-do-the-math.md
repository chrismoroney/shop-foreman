# 1. Why the model doesn't do the math

Status: accepted, 2027-01-01

## Context

A language model can write a convincing shelf plan, including plausible load figures. A wrong figure reads exactly like a right one, and the cost of being wrong is a loaded shelf coming off a wall.

Structural checks on a shelf are short, well-known formulas. They don't need judgment. Turning "a shelf for my heavy board games" into a specific design does.

## Decision

Split the work by what each side is good at.

- The model turns the request into a structured design, and revises it when a check fails.
- Pure functions do all the math and decide pass, fail or cannot verify.

The schemas enforce the split rather than relying on the prompt:

- A design names hardware by ID. There is no field for a rating, and unknown fields are rejected.
- A design has no field for a verdict.
- A hardware value can't be stored without a source.
- A check result whose status contradicts its own numbers doesn't parse.
- `cannot_verify` must say what is missing.

## Alternatives

- **Ask the model to show its working.** Easier to audit, but still not repeatable, and someone has to do the audit.
- **Give the model a calculator tool.** The arithmetic would be right, but the model would still choose the formula, the inputs and whether to call it at all.
- **Have a second model review the first.** Two models can share the same mistake, and it adds cost without adding a guarantee.

## Consequences

- Checks can be unit tested against hand-worked examples, and the same design always gets the same result.
- The model can be swapped without re-validating the engineering.
- The app only handles cases someone has written checks for. That is why version 1 covers floating shelves only.
- "Cannot verify" will be common, because many brackets are sold without a complete spec. That is the honest answer.
- The formulas are simplified models of real wood and hardware. Correct code is not the same as engineering certification.
