# 4. Gaps that let a bad design pass

Status: accepted, 2027-01-01

## Context

A review of the finished checks found five ways a bad design could still pass. The rules for closing them are in the [plan](../plan.md). This records the choices behind them that aren't obvious.

## Decision

- **overhang_sag keeps its old formula as a minimum.** The real movement of a shelf end depends on the whole beam, and the old formula could read low. But weight between the rods lifts the ends, and a shelf loaded mostly at an end doesn't get that help. So the check uses the larger of the two.
- **An end that rises counts like one that drops.** A long span sags and levers the ends up. The limit is the same either way.
- **matches_request is a check, not a schema rule.** A smaller shelf is the easiest way to pass the other checks. As a check, it gives the model a named reason to revise, and the user can see it. Each rod with the wrong hardware counts separately.
- **It reuses the 0.01 in tolerance of slab_assembly.** Both ask whether two sizes are the same.
- **A rated moment with an unknown basis blocks the check.** Falling back to the load rating would ignore a limit the maker gave, and could turn a missing value into a pass.
- **The rod length is named `rodLengthInsideShelfIn`.** A maker's "rod length" may include the part inside the wall, which would make the wood past the rod tip look shorter than it is.
- **Upward force is `cannot_verify`, not `fail`.** The hardware may well hold, but nothing in its rating says so. Forces under a billionth of the total load are treated as rounding error.

## Alternatives

- **Compare upward force with the load rating.** That extrapolates a rating to a direction it may not have been tested in.
- **Use only the whole-beam formula for overhang_sag.** Simpler, but relies on the load always being spread evenly.

## Consequences

- A short overhang next to a long span can fail overhang_sag even when the span itself passes sag. The limit shrinks with the overhang, while the tilt at the end rod doesn't.
- The minimum in overhang_sag is not a full check of uneven loads. With two rods and weight only on both overhangs, the ends can drop further than either formula says. Version 1 still assumes an even load.
- rod_fit compares sizes only. Half the thickness is a project judgment, and splitting around the rod is not checked.
- Uneven rod layouts that used to pass may now need another rod, or more even spacing.
