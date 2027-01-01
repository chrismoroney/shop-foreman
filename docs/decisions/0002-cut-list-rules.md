# 2. Cut list rules

Status: proposed, 2027-01-01

## Context

The cut list has to say what to buy and where to cut, and the `stock_fit` check has to agree with it. Both use the same packer, in `src/domain/cutlist`. Several rules in it are choices rather than facts.

## Decision

- **Kerf.** A kerf is lost at every cut and nowhere else. Parts laid end to end have one between neighbors. The last part needs a cut only if some board is left past it, so parts that end exactly at the end of the board fit. If less than a kerf is left over, the blade takes all of it and there is no offcut.
- **Cutting to width.** Ripping needs a table saw or a circular saw in the user's tools. A miter saw can't do it. A hand saw can, but a long straight rip by hand is hard, so it doesn't count.
- **Cutting to length.** Assumed to be possible whatever the tools, and shown as an assumption.
- **Grain.** It always runs along a board. A part with its grain across its length is laid on the board that way round.
- **Packing.** First-fit decreasing, as if every board were the longest one sold. Each board is then swapped for the shortest sold length that still holds its parts.
- **One part across the width.** Two narrow strips are never ripped side by side from the same length of board.
- **Order.** Parts are sorted by length, width, ID and copy before packing, so the order the model lists them in can't change the result.

## Alternatives

- **An optimal packer.** A shelf has a handful of parts, so the gain is small and the code is harder to check by hand.
- **Packing for the lowest price.** There is no sourced price data.
- **Ripping strips side by side.** Sometimes saves a board, but needs two-dimensional packing.

## Consequences

- Whether a part fits never depends on the packing, only on its own size and the user's tools. Packing decides how many boards to buy.
- The list can ask for more wood than strictly needed, and it favors fewer, longer boards. Those may be hard to get home, so the sold lengths stay editable.
