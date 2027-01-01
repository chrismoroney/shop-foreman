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

Units are inches and pounds. Symbols: L slab length, b slab depth front to back, t thickness, S span between neighboring rods, a overhang past an end rod, N number of rods, E wood modulus of elasticity, R load on one rod, D rod diameter, r rod length.

Self-weight: volume (ft3) x specific gravity x 62.4 lb/ft3 x 1.12, for wood at 12% moisture, where the table's specific gravity is oven-dry weight over volume at 12%. Line load w = (user load + self-weight) / L, in lb/in. I = b t^3 / 12. Statics checks need at least 2 rods, otherwise they return `cannot_verify`.

| Check | Actual | Limit |
|---|---|---|
| slab_assembly | largest mismatch between the parts and the slab: one slab, or edge-glued strips of equal length and thickness whose widths add up to b. Grain must run along the length, because the formulas assume it. A glue-up needs clamps in the user's tools | 0.01 in |
| sag | 5 w S^4 / (384 E I), worst span, each treated as simply supported (conservative) | 0.02 in per ft of S |
| overhang_sag | w a^3 (4S + 3a) / (24 E I), worst end, S is the neighboring span | 0.02 in per ft of 2a |
| wood_bending | 6 M / (b t^2), M is the largest of w S^2 / 8, w a^2 / 2 and the continuous-beam support moments | modulus of rupture / 4 |
| front_droop | R b^3 / (8 Es Is) on one steel rod, Is = pi D^4 / 64. Uses the worst R and ignores the wood's help | b / 180 |
| rod_tip_bending | 6 m / t^2, cross-grain, for wood past the rod tip: c = b - r, m = (w / b) c^2 / 2 per inch of length | tension perpendicular to grain / 4 |
| mount_load | worst R: the larger of the continuous-beam reaction (three-moment equation) and the tributary share | rating per rod |
| mount_moment | M = R b / 2 for the worst R | rated moment per rod, or rating per rod x rated depth / 2 |
| stud_alignment | worst distance from a rod to the nearest stud center | 0.25 in |
| stock_fit | number of parts that can't be cut from standard boards, using actual sizes and saw kerf | 0 |
| budget | total price of boards and hardware | the user's budget |

Rating per rod: `per_rod` as stated, `per_bracket` / rodsPerBracket, `per_pair` / (2 x rodsPerBracket), sharing equally (a stated assumption). Any missing value needed by a check gives `cannot_verify`, and the result names it.

Ratings are never extrapolated. If the shelf is deeper than the rated depth, or the rated depth is unknown, both mount checks return `cannot_verify`, except that mount_moment may use a rated moment when there is one. This matters: one manufacturer rates the same bracket style at 600 lb for 12 in shelves and only 100 lb for 16 in.

The sag limit applies to the initial sag. Also show a long-term estimate of 2x, which is informational and not a check.

The /4 safety factors, b/180, 0.25 in and 0.01 in are project judgment calls, not published limits. Label them that way.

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
- overhang_sag: 0.001359 in, limit 0.0267
- wood_bending: M = 115.84 lb-in, 27.46 psi, limit 2525
- continuous-beam reactions: 61.54, 50.68, 61.54 lb. Tributary share: 57.92 lb each. Worst R = 61.54
- front_droop, limit 0.0625 in: 0.1231 in with a 1/2 in rod (fail), 0.0243 in with a 3/4 in rod (pass)
- mount_moment: 346.16 lb-in
- rod_tip_bending with a 6 in rod: 11.83 psi, limit 135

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
2. Checks and cut-list logic
3. Agent loop, mocked in tests, then the real API
4. UI: chat, 3D preview, check results, revision diff, approval
5. Evals, README, polish
