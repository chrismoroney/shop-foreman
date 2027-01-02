# Shop Foreman

Turns a plain-English woodworking idea into a build plan, then checks the plan with deterministic code before anything gets cut. Version 1 covers floating shelves only.

**The model proposes and code verifies.** The language model never does structural math, invents a load rating, or decides whether a design passes.

> **Status: milestone 5 of 5 in progress.** The home page has a chat next to an editable brief, and shows each design attempt with its check results, a 3D preview and what changed since another attempt. A design that passes can be approved, and the server then checks it again and writes the final plan. Code picks the questions, verifies what a model extracts, and checks every design. Everything that involves a model is tested only with stand-ins: **the real Claude API has not been tried yet**. There is a set of 30 eval requests, and no model has been run on them yet.

The full scope, formulas and sourced values are in the [v1 plan](docs/plan.md).

## Setup

Requires Node 24.

```bash
npm install
npm run dev
```

Then open http://localhost:3000. Without an API key you can fill in the brief, or choose **Try the demo**. The demo uses scripted model replies for one example shelf, which fails first and then passes. Its checks are real and its hardware is made up, so don't build from it.

The page keeps its state in the browser tab. A refresh brings it back, and closing the tab clears it. A design run that was going is marked as interrupted and isn't started again.

### Check results

Pick an attempt to see its verdict, each check, and the preview of that design. **How this was checked** opens the formula, every input with its unit and source, and the assumptions. A check that can't be verified says what is missing and where to enter it. Limits that are this project's own judgment calls are listed as such. The model's explanation is kept apart and marked as not verified.

**What changed between attempts** compares any two attempts. If no design passes, the page explains what couldn't be solved and which answers you could change.

### 3D preview

The preview draws the chosen design from its own data: the boards and their grain, the rods at their real positions and sizes, and the stud centers on the wall. Parts and rods in a failed check are red and labeled. A rod whose size is unknown is drawn as a broken line, and the page says so. You can turn and zoom it with the mouse, touch or the buttons. Without WebGL 2 the page describes the design in words instead.

### Approval and the final plan

A design that passes gets an approval screen below its results. It states the revision, size, hardware, load and assumptions. Nothing is approved until you press the button.

The server then runs every check again on exactly that revision, and refuses if anything differs or doesn't pass. Otherwise it writes the shopping list, a cut list with a diagram of each board, and the build steps. No model is involved, and no API key is needed. Changing the brief or running the design again cancels the approval. **Print this plan** prints only the plan.

### Claude API key

Only real model calls need a key, and they cost money.

1. Create a key in the [Claude Console](https://platform.claude.com/).
2. Copy `.env.example` to `.env.local`, which git ignores, and set `ANTHROPIC_API_KEY`.
3. Optionally set `SHOP_FOREMAN_MODEL`. The default is `claude-opus-5-6`, which [requires 30-day data retention](https://platform.claude.com/docs/en/models/opus-5-6/overview).

The key is read on the server only, and the build fails if browser code imports the module that reads it. The routes have no login or rate limit, so don't put the app on a public address with a key set.

## Try one real request

```bash
npm run try -- "A 4 ft shelf, 10 in deep, for 100 lb of books"
```

This prints the model, the calls it would make and the most they could cost, and sends nothing. Add `--yes` to make the paid calls. It reads your request first, and asks for a design only if nothing is missing.

Costs use the list prices in [src/data/model-prices.ts](src/data/model-prices.ts). For a model that isn't listed, the cost is unknown and the script won't run.

## API routes

All take JSON by `POST`. The first two reply with one JSON object per line as the work progresses.

| Route | Body | Result |
|---|---|---|
| `/api/brief` | `message`, `draft`, `asked` | the updated draft and the questions still open |
| `/api/design` | `draft` | each design attempt with its check results, then the outcome |
| `/api/plan` | `brief`, `hardware`, `design`, `hash` | the final plan, or why it was refused. Calls no model |

## Demo in the terminal

```bash
npm run demo
```

This prints the plan's worked example with its check results, shopping list and build steps, once with each of two rod diameters. The rod hardware in it is made up, so don't build from it.

## Prices

The project ships with no prices, so the budget check reports "can't verify" and names what is missing. To use it, edit [src/data/prices.ts](src/data/prices.ts) and give each price the date you checked it.

## Checks

```bash
npm run check
```

This runs lint, typecheck and unit tests, the same as CI. None of them call the Claude API.

## Evals

[evals](evals/README.md) has 30 shelf requests with expected outcomes, and defines the metrics for a real model. The tests prove each outcome without calling one. There are no results yet.

```bash
npm run eval             # what a full run would call and cost. Sends nothing
npm run eval -- --mock   # the whole run with a free stand-in for the model
```

Real runs cost money and need `--yes`. The options are in [evals](evals/README.md#running-them).

## Limitations

Results are estimates, not engineering certification.

## Design decisions

See [docs/decisions](docs/decisions).
