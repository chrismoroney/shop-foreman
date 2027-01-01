# Shop Foreman

Turns a plain-English woodworking idea into a build plan, then checks the plan with deterministic code before anything gets cut. Version 1 covers floating shelves only.

**The model proposes and code verifies.** The language model never does structural math, invents a load rating, or decides whether a design passes.

> **Status: milestone 1 of 5.** The scaffold, data schemas, and wood and lumber data exist. So do the first three structural checks: sag, overhang sag and wood bending. The other checks, agent loop, full UI and evals do not yet.

The full scope, formulas and sourced values are in the [v1 plan](docs/plan.md).

## Setup

Requires Node 24.

```bash
npm install
npm run dev
```

Then open http://localhost:3000. No API key is needed yet.

## Checks

```bash
npm run check
```

This runs lint, typecheck and unit tests, the same as CI. None of them call the Claude API.

## Limitations

Results are estimates, not engineering certification.

## Design decisions

See [docs/decisions](docs/decisions).
