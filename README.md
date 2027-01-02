# Shop Foreman

Turns a plain-English request for a shelf into a build plan, and checks the plan with deterministic code before anything gets cut. Version 1 covers floating shelves on hidden steel rods.

**The model proposes and code verifies.** The language model never does structural math, invents a load rating, or decides whether a design passes.

> **Status: version 1 is built, but it hasn't been tried with the real Claude API.** Everything that involves a model has been tested only with stand-ins, and there are no eval results yet. The demo needs no key.

<!-- DEMO GIF PLACEHOLDER. Record it, save it as docs/demo.gif, then replace this comment and the block below with:
![A shelf design fails its checks, is revised, passes and is approved](docs/demo.gif)

What to record, in about 30 seconds:
1. Run `npm run dev` WITHOUT an API key. The demo button only shows without one. Use a window about 1280 px wide, with no bookmarks or other tabs in view.
2. Press "Try the demo". Keep the banner that says the replies are scripted and the hardware is made up in the shot.
3. Press "Send this example message" until the brief is complete. Cut the waiting.
4. Press "Design my shelf". Pause on attempt 1, which fails, with the failed rods in red in the 3D preview.
5. Show attempt 2 passing, then "What changed between attempts".
6. Open "How this was checked" on one check, to show the formula and sources.
7. Approve the revision and scroll to the cut list.
-->

> 📷 **Demo GIF goes here.** It isn't recorded yet. The notes on what to record are in a comment in this file.

## The problem

A language model can write a convincing shelf plan, including load figures. A wrong figure reads exactly like a right one, and the cost of being wrong is a loaded shelf coming off the wall.

The math for a shelf is short and well known. It doesn't need a model. Turning "a shelf for my heavy books" into a specific design does.

## What makes it different

- **The rules are in the types, not in the prompt.** A design names its hardware by ID and has no field for a rating or a verdict. Unknown fields are rejected.
- **"Can't verify" is a real answer.** If a rating is missing, the result is `cannot_verify` and names what is missing. It never becomes a pass.
- **Numbers from the chat are traced to the user's words.** The model has to quote them. Code finds the quote in the message and reads the number itself.
- **Failures go back as data.** A failed check sends its actual value, limit and a suggestion to the model, for at most 4 attempts. Then the app says what it couldn't solve.
- **Approval is checked again on the server.** It trusts no verdict from the browser, and reruns every check on the exact revision that was approved.
- **Every physical constant has a source**, and limits that are this project's own judgment are labeled that way.

## Architecture

```mermaid
flowchart TD
    user([User])

    subgraph model["Model: proposes, never decides"]
        extract["Find answers in the message"]
        propose["Propose or revise a design"]
    end

    subgraph code["Code: verifies and decides"]
        quotes["Verify each quote and number"]
        brief["Pick the questions, finish the brief"]
        schema["Parse the design with Zod"]
        checks["Run 13 checks"]
        verdict{"Verdict"}
        recheck["Server reruns every check"]
        plan["Cut list, shopping list, build steps"]
    end

    user -->|chat message| extract
    extract -->|claims with quotes| quotes
    user -->|form edit| brief
    quotes --> brief
    brief -->|open question| user
    brief -->|complete brief| propose
    propose -->|untrusted JSON| schema
    schema --> checks
    schema -->|schema errors| propose
    checks --> verdict
    verdict -->|"problems a new design can fix, up to 4 attempts in total"| propose
    verdict -->|missing data or no solution| user
    verdict -->|pass| approve([User approves one revision])
    approve --> recheck
    recheck --> plan
```

| Folder | Contents |
|---|---|
| `src/domain` | Checks, verdict, cut list and brief. Pure functions: lint rules block model, UI and framework imports |
| `src/data` | Wood, lumber and steel values with their sources |
| `src/agent` | The provider interface, the Claude adapter, quote verification and the revision loop |
| `src/server`, `src/app/api` | The routes. One module reads the API key |
| `src/approval` | The revision hash and the shape of the final plan |
| `src/app`, `src/workspace`, `src/preview`, `src/review` | The page, its state, the 3D scene and the explanations |

It is built with Next.js, TypeScript, Zod, three.js and Vitest. There is no login and no database. State stays in the browser tab, and a refresh brings it back. The scope, formulas, worked example and sources are in the [v1 plan](docs/plan.md).

## Setup

Requires Node 24.

```bash
npm install
npm run dev
```

Then open http://localhost:3000.

### Demo without a key

Press **Try the demo**. The button shows only when no API key is set. The model's replies are scripted for one example shelf, which fails first and then passes. Everything else is the real code: reading the quotes, the checks, the approval and the final plan. The hardware is made up, so don't build from it.

For the plan's worked example in the terminal:

```bash
npm run demo
```

### Claude API key

Only real model calls need a key, and they cost money.

1. Create a key in the [Claude Console](https://platform.claude.com/).
2. Copy `.env.example` to `.env.local`, which git ignores, and set `ANTHROPIC_API_KEY`.
3. Optionally set `SHOP_FOREMAN_MODEL`. The default is `claude-opus-5-6`, which [requires 30-day data retention](https://platform.claude.com/docs/en/models/opus-5-6/overview).

The key is read on the server only, and the build fails if browser code imports the module that reads it. **The routes have no login or rate limit.** Anyone who can reach the server can spend money with the key, and that includes your local network.

To try one real request from the terminal:

```bash
npm run try -- "A 4 ft shelf, 10 in deep, for 100 lb of books"
```

This prints the model, the calls and the most they could cost, and sends nothing. Add `--yes` to make the paid calls. It asks for a design only if the request leaves nothing open.

### Prices

The project ships with no prices, so the budget check reports "can't verify", which doesn't block approval. To use it, edit [src/data/prices.ts](src/data/prices.ts) and give each price the date you checked it.

### API routes

All take JSON by `POST`. The first two reply with one JSON object per line as the work progresses.

| Route | Body | Result |
|---|---|---|
| `/api/brief` | `message`, `draft`, `asked` | The updated draft and the questions still open |
| `/api/design` | `draft` | Each design attempt with its check results, then the outcome |
| `/api/plan` | `brief`, `hardware`, `design`, `hash` | The final plan, or why it was refused. Calls no model |

## Tests

```bash
npm run check
```

This runs lint, typecheck and unit tests. CI runs the same and a production build, without an API key. In the tests, any use of the network is an error.

- Checks are compared with hand-worked examples, with the math in a comment.
- Beam results are also compared with a separately written solver on random layouts.
- The model is replaced by scripted replies, including ones that claim a pass, invent a rating or don't match the schema.

## Evals

[30 shelf requests](evals/README.md) with expected outcomes: buildable, incomplete, contradictory, impossible, and with missing hardware data. Tests prove each expected outcome without calling a model.

```bash
npm run eval                   # prints what a full run would call and cost. Sends nothing
npm run eval -- --mock         # the whole run with a free stand-in for the model
npm run eval -- --pilot --yes  # PAID: one case for each expected outcome
npm run eval -- --yes          # PAID: all 30 cases
```

### Results

**Not run yet.** Results will come from `npm run eval -- --yes`, and this section gets the table that `npm run --silent eval:table -- evals/results/<date>.json` prints. The metrics are defined in [evals/README.md](evals/README.md#metrics).

## Limitations

**Results are estimates, not engineering certification.**

- **Scope.** Only a solid wood slab on hidden steel rods, with an even load. A load at one end or at the front edge is not covered.
- **Simplified formulas.** They assume clear, straight-grained wood and rods rigidly fixed in solid studs. Splitting around a rod, glue joints, fasteners and the wall itself are not checked.
- **Rod spacing isn't checked.** Rods that overlap each other, or stick out past the end of the slab, can still pass. Look at the preview.
- **Some limits are judgment calls**, such as the safety factor of 4. The app labels them.
- **The hardware catalog is empty.** No manufacturer spec has been added, so you enter the ratings yourself. The app can't tell a wrong number from a right one.
- **A number can land in the wrong field.** Code proves that you wrote it, not that the model understood it. Read the brief before you start the design.
- **Inches and pounds only.** Metric amounts are turned down, and the app asks again.
- **Not ready to host publicly**, because of the open routes described above.

## Design decisions

The reasons behind the main choices are in short records:

- [Why the model doesn't do the math](docs/decisions/0001-why-the-model-does-not-do-the-math.md)
- [Missing data blocks approval](docs/decisions/0014-missing-data-blocks-approval.md)
- [Verifying what the model extracts](docs/decisions/0005-verifying-what-the-model-extracts.md)
- [A capped revision loop](docs/decisions/0006-capped-revision-loop.md)
- [A small provider interface](docs/decisions/0015-a-small-provider-interface.md)
- [Approval and the revision hash](docs/decisions/0011-approval-and-the-revision-hash.md)
- [Evals with proven answers](docs/decisions/0012-evals-with-proven-answers.md)

The rest are in [docs/decisions](docs/decisions).
