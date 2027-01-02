# Shop Foreman v1 plan

Approved 2027-01-01. Scope: floating shelves only, as a solid wood slab on hidden steel rods fixed to wall studs.

The model proposes and code verifies. The LLM never does structural math, invents a load rating, or decides whether a design passes.

## Flow

chat -> ProjectBrief -> model proposes a design -> Zod -> checks -> verdict. Structured failures go back to the model, up to 4 attempts in total, then the app reports honestly what it couldn't solve. A passing design waits for the user's explicit approval. On approval the server re-runs the checks on the exact revision (matched by hash) before it produces the cut list, shopping list and build steps.

- Code decides which essentials are missing. The model only extracts what the user said.
- Hardware comes from the user (source kind `user`) or a cited manufacturer spec. No rating is ever filled in by the model.
- Vague loads ("heavy board games") are never turned into a number silently. The app may offer a sourced reference load, and the user must confirm it.
- No login and no database. State lives in the browser; the server is stateless and trusts nothing it is sent.

## Verdict

- Any fail: `fail`.
- Otherwise, any `cannot_verify` on a check other than budget: `cannot_verify`, which blocks approval.
- Every check must be present exactly once. A missing one counts as `cannot_verify`.
- Otherwise `pass`. Budget `cannot_verify` (a missing price) is shown but doesn't block.

## Checks

Units are inches and pounds. Symbols: L slab length, b slab depth front to back, t thickness, S span between neighboring rods, a overhang past an end rod, N number of rods, E wood modulus of elasticity, R load on one rod, D rod diameter, r rod length inside the shelf, measured from the shelf's back edge and not counting any part inside the wall, M0 and M1 support moments at the end rod and the next one (negative when hogging).

Self-weight: volume (ft3) x specific gravity x 62.4 lb/ft3 x 1.12, for wood at 12% moisture, where the table's specific gravity is oven-dry weight over volume at 12%. Line load w = (user load + self-weight) / L, in lb/in. I = b t^3 / 12. Statics checks need at least 2 rods, otherwise they return `cannot_verify`.

| Check | Actual | Limit |
|---|---|---|
| matches_request | number of ways the design differs from the brief: slab length, slab depth (each within 0.01 in), and the hardware of every rod, counted rod by rod | 0 |
| slab_assembly | largest mismatch between the parts and the slab: one slab, or edge-glued strips of equal length and thickness whose widths add up to b. Grain must run along the length, because the formulas assume it. A glue-up needs clamps in the user's tools | 0.01 in |
| sag | 5 w S^4 / (384 E I), worst span, each treated as simply supported (conservative) | 0.02 in per ft of S |
| overhang_sag | the larger of \|w a^4 / (8 E I) + a (-M0 S / 3 - M1 S / 6 - w S^3 / 24) / (E I)\| and w a^3 (4S + 3a) / (24 E I), for the end that uses most of its limit. S is the neighboring span | 0.02 in per ft of 2a |
| wood_bending | 6 M / (b t^2), M is the largest of w S^2 / 8, w a^2 / 2 and the continuous-beam support moments | modulus of rupture / 4 |
| rod_fit | D | t / 2 |
| front_droop | R b^3 / (8 Es Is) on one steel rod, Is = pi D^4 / 64. Uses the worst R and ignores the wood's help | b / 180 |
| rod_tip_bending | 6 m / t^2, cross-grain, for wood past the rod tip: c = b - r, m = (w / b) c^2 / 2 per inch of length | tension perpendicular to grain / 4 |
| mount_load | worst R: the larger of the continuous-beam reaction (three-moment equation) and the tributary share | rating per rod |
| mount_moment | M = R b / 2 for the worst R | rated moment per rod or, only if no rated moment is given, rating per rod x rated depth / 2 |
| stud_alignment | worst distance from a rod to the nearest stud center | 0.25 in |
| stock_fit | number of parts that can't be cut from standard boards, using actual sizes and saw kerf | 0 |
| budget | total price of boards and hardware | the user's budget |

Rating per rod: `per_rod` as stated, `per_bracket` / rodsPerBracket, `per_pair` / (2 x rodsPerBracket), sharing equally (a stated assumption). A rated moment has its own basis and is converted the same way. If that basis is unknown, or the rods per bracket it needs are missing, mount_moment returns `cannot_verify` and doesn't fall back to the load rating. Any missing value needed by a check gives `cannot_verify`, and the result names it.

The first overhang_sag formula is the real movement of the shelf end, downward positive, with the load over the whole shelf. The second counts the load on the overhang alone. It is kept as a minimum, for a shelf loaded mostly at an end.

matches_request returns `cannot_verify` if the brief's hardware is unknown, unless the length or depth already differs, which fails.

Upward force: if the beam solution pushes any rod upward, beyond rounding error, mount_load and mount_moment return `cannot_verify` and name the rods, because a load rating may not cover upward force. More even rod spacing avoids it. A check that already fails on size stays a fail.

Ratings are never extrapolated. If the shelf is deeper than the rated depth, or the rated depth is unknown, both mount checks return `cannot_verify`, except that mount_moment may use a rated moment when there is one. This matters: one manufacturer rates the same bracket style at 600 lb for 12 in shelves and only 100 lb for 16 in.

The sag limit applies to the initial sag. Also show a long-term estimate of 2x, which is informational and not a check.

The /4 safety factors, b/180, t/2, 0.25 in and 0.01 in are project judgment calls, not published limits. Label them that way.

## Assumptions to show in the UI

- The load is spread evenly along the shelf and centered front to back.
- Rods are rigidly fixed at the wall.
- Wood is clear and straight-grained. Knots reduce real strength.
- Hardware is installed as its maker specifies, into solid studs.
- Results are estimates, not engineering certification.

## Worked example

Yellow-poplar slab 48 x 11.25 x 1.5, load 160 lb, rods at 8, 24 and 40 in:

- self-weight 13.759 lb, w = 3.6200 lb/in, I = 3.1641 in^4
- sag: 0.000618 in, limit 0.0267
- overhang_sag: 0.001359 in, limit 0.0267. The whole beam gives 0.000618 in, so the overhang's own load governs
- wood_bending: M = 115.84 lb-in, 27.46 psi, limit 2525
- continuous-beam reactions: 61.54, 50.68, 61.54 lb. Tributary share: 57.92 lb each. Worst R = 61.54
- rod_fit, limit 0.75 in: a 1/2 in rod and a 3/4 in rod both pass, the second exactly at the limit
- front_droop, limit 0.0625 in: 0.1231 in with a 1/2 in rod (fail), 0.0243 in with a 3/4 in rod (pass)
- mount_moment: 346.16 lb-in
- rod_tip_bending with 6 in of rod inside the shelf: 11.83 psi, limit 135

## Sourced values

**Wood.** USDA Forest Products Laboratory, Wood Handbook, FPL-GTR-282 (2021), chapter 5, Table 5-3b, 12% moisture rows. https://research.fs.usda.gov/download/treesearch/62244.pdf

| Species | Specific gravity | Modulus of rupture (psi) | Modulus of elasticity (10^6 psi) | Tension perpendicular to grain (psi) |
|---|---|---|---|---|
| Yellow-poplar | 0.42 | 10,100 | 1.58 | 540 |
| Oak, northern red | 0.63 | 14,300 | 1.82 | 800 |
| Oak, white | 0.68 | 15,200 | 1.78 | 800 |
| Maple, red | 0.54 | 13,400 | 1.64 | not given |
| Maple, sugar | 0.63 | 15,800 | 1.83 | not given |
| Walnut, black | 0.55 | 14,600 | 1.68 | 690 |
| Douglas-fir, coast | 0.48 | 12,400 | 1.95 | 340 |
| Pine, eastern white | 0.35 | 8,600 | 1.24 | 310 |
| Pine, loblolly | 0.51 | 12,800 | 1.79 | 470 |

"Not given" is stored as null, so rod_tip_bending returns `cannot_verify` for the maples. The same chapter, under "Creep and Relaxation", says added deformation from creep over several years may approximately equal the initial deformation.

**Lumber sizes, dry.** NIST Voluntary Product Standard PS 20-25, American Softwood Lumber Standard, Table 3. https://www.nist.gov/document/ps-20-25-final

- Board thickness: nominal 1 is 3/4, nominal 1-1/4 is 1. Dimension lumber: nominal 2 is 1-1/2.
- Width: nominal 4 is 3-1/2, 6 is 5-1/2, 8 is 7-1/4, 10 is 9-1/4, 12 is 11-1/4.
- These are softwood sizes. Applying them to hardwood boards sold surfaced on four sides is an assumption to state.

**Steel.** Modulus of elasticity 29,000 ksi, American Institute of Steel Construction, Specification for the Design, Fabrication, and Erection of Structural Steel for Buildings, symbol list (E). https://www.aisc.org/globalassets/aisc/manual/15th-ed-ref-list/specification-for-the-design-fabrication-and-erection-of-structural-steel-for-buildings.pdf

**Sag limit and reference load.** The Sagulator: target 0.02 in per foot or less; books weigh 20 to 40 lb per running foot. https://woodbin.com/calcs/sagulator/

**Defaults, editable and labeled as assumptions.** Saw kerf 1/8 in. Boards sold in 6, 8, 10 and 12 ft lengths. Only home-center boards, with glue-ups only if the user has clamps.

## Milestones

1. Scaffold, CI, schemas (done)
2. Checks and cut-list logic (done)
3. Agent loop, mocked in tests, then the real API (built and tested with stand-ins. The real API has not been tried)
4. UI: chat, 3D preview, check results, revision diff, approval (done)
5. Evals, README, polish (built. The real eval run and the demo GIF are still to do)
