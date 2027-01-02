# Shop Foreman

Turns a plain-English woodworking idea into a build plan, then checks the plan with deterministic code before anything gets cut. Version 1 covers floating shelves only.

**The model proposes and code verifies.** The language model never does structural math, invents a load rating, or decides whether a design passes.

> **Status: milestone 2 of 5.** All 13 checks, the overall verdict, the cut list, the shopping list and the build steps exist, and the home page shows the results for one hand-written sample design. Milestone 3 has started: code works out which questions are still open and verifies what a model extracts from a message, and a loop has a model propose a design, checks it, and sends failures back for up to 4 attempts. Both are tested only with a scripted stand-in for the model, and neither is on the page yet. The real model, chat, 3D preview, approval and evals do not exist yet.

The full scope, formulas and sourced values are in the [v1 plan](docs/plan.md).

## Setup

Requires Node 24.

```bash
npm install
npm run dev
```

Then open http://localhost:3000. No API key is needed yet.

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
