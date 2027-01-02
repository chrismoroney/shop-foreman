# 14. Missing data blocks approval

Status: proposed, 2027-01-01

## Context

Many brackets are sold without a complete spec. A check that needs a missing value has no honest result. The app could guess the value, warn and carry on, or stop.

## Decision

- **A check has three outcomes: `pass`, `fail` and `cannot_verify`.** The last one has to name what is missing. It has no field for an actual value or a limit, so there is no number to mistake for a result.
- **`cannot_verify` blocks approval like a failure does.** There is no "approve anyway" button.
- **It isn't a failure, though.** The user needs to know whether the shelf is too weak or the data is missing, because the next step is different.
- **The budget is the one exception.** A missing price makes the cost unknown, not the shelf unsafe.
- **A check that didn't run counts as unverified.** So a bug that drops a check can't turn into a pass.

## Alternatives

- **Fill the gap with a typical or cautious value.** More shelves would pass, but the user would see a result that rests on a number nobody gave. What is cautious also depends on the check: a thicker rod helps the droop and hurts the fit.
- **Warn, and let the user approve.** People click through warnings, and the final plan would look the same as a verified one.
- **Treat missing data as a failure.** Simpler, but the revision loop would spend attempts on something no design can fix.

## Consequences

- A user who can't find a rating gets no plan. For a shelf that may well hold, that is frustrating, and it is the intended answer.
- The woods with no published strength across the grain, the two maples, can never be approved.
- Someone can still get past this by typing in a rating they made up. Its source is then shown as the user.
