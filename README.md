# Shop Foreman

Turns a plain-English woodworking idea into a build plan, then checks the plan with deterministic code before anything gets cut. Version 1 covers floating shelves only.

**The model proposes and code verifies.** The language model never does structural math, invents a load rating, or decides whether a design passes.

> **Status: milestone 2 of 5.** All 13 checks, the overall verdict, the cut list, the shopping list and the build steps exist, and the home page shows the results for one hand-written sample design. Milestone 3 is in progress: code works out which questions are still open and verifies what a model extracts from a message, and a loop has a model propose a design, checks it, and sends failures back for up to 4 attempts. Claude can now sit behind both, through two server routes. All of it is tested only with stand-ins: **the real Claude API has not been tried yet**, and none of this is on the page. Chat, 3D preview, approval and evals do not exist yet.

The full scope, formulas and sourced values are in the [v1 plan](docs/plan.md).

## Setup

Requires Node 24.

```bash
npm install
npm run dev
```

Then open http://localhost:3000. The page, the demo and the tests need no API key.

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

Both take JSON by `POST` and reply with one JSON object per line as the work progresses.

| Route | Body | Result |
|---|---|---|
| `/api/brief` | `message`, `draft`, `asked` | the updated draft and the questions still open |
| `/api/design` | `draft` | each design attempt with its check results, then the outcome |

## Demo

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

## Limitations

Results are estimates, not engineering certification.

## Design decisions

See [docs/decisions](docs/decisions).
