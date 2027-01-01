# 3. Prices and the budget check

Status: proposed, 2027-01-01

## Context

The budget check needs prices, and the project has no source for any. Prices also differ between stores and go out of date.

## Decision

- **The user enters prices** in `src/data/prices.ts`. Every one ships as null, and a price can't be stored without the date it was checked.
- **A missing price is never treated as zero.** The check returns `cannot_verify` and names each missing price. It doesn't compare a partial total, which would look cheaper than the shelf really is.
- **Boards are priced per board**, by wood, size and sold length, because that is how a store's shelf label reads. The file starts with rows only for the boards in the sample and the worked example. An item with no row counts as a missing price.
- **Hardware is priced per package**, with the number of rods in it, so single rods, brackets and pairs all work the same way.
- **The budget check and the shopping list share one list**, so they can't disagree.
- **Only boards and hardware are counted**, as the plan says. Glue is on the shopping list without a price.

## Alternatives

- **A null row for every wood, size and length.** Hundreds of rows, most for boards a given store doesn't sell.
- **A price per foot.** Shorter, but longer boards can cost more per foot, so the total could be wrong.

## Consequences

- Until someone enters prices, the budget is always "can't verify". Following the plan, that is shown but doesn't block a pass. A budget check that didn't run at all does block.
- A budget that is known to be exceeded gives `fail`, like any other check.
