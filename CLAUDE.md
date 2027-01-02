# Shop Foreman

## Core principle

The model proposes and code verifies. The LLM never does structural math, invents a load rating, or decides whether a design passes. If a change would blur that line, stop and ask.

In practice:

- `src/domain` is pure and deterministic. It must not import the agent, UI or framework code (ESLint enforces this).
- Hardware ratings come from the user or a cited manufacturer spec. Missing data gives `cannot_verify`, never `pass`.
- Every physical constant in `src/data` needs a source.
- Model output is untrusted input: parse it with the Zod schemas before using it.

The approved scope, check formulas, worked example and sourced values are in [docs/plan.md](docs/plan.md).

Status: version 1 is built. Still to do, and each needs the user: a first real API request, a pilot and a full eval run, and the demo GIF. Until then, never write that the app works with the real API.

## Commands

- `npm run dev`: app at http://localhost:3000
- `npm run check`: lint, typecheck and unit tests (run before every commit)
- `npm run build`: production build. CI runs it too, because it fails if browser code can reach the API key
- `npm run demo`: the plan's worked example in the terminal
- `npm run try -- "<request>"`: one request. Prints the cost, and only `--yes` makes paid calls
- `npm run test:watch`: tests while editing
- `npm run eval -- --mock`: the eval runner with a free stand-in. Without `--mock` it prints the cost, and only `--yes` makes paid calls

## Conventions

- Inches and pounds throughout. Put the unit in the field name (`lengthIn`, `totalLb`).
- Positions along the shelf are measured from its left end.
- `null` means "unknown", and is always written out rather than omitted.
- Every check passes when `actual <= limit`.
- Use `z.strictObject` so unexpected model fields are rejected.
- A test without an assertion fails. Stand-ins for the model used only by tests are in `tests/support`.
- Tests for checks compare against a hand-worked example with the math in a comment.

## Rules

- Never commit secrets. The API key lives in `.env.local` and is only read on the server.
- Tests and CI never call the paid API. Ask before any full eval run, with an estimated cost.
- Never put a number in the README that did not come from a real run.
- TypeScript stays on 6.0 and ESLint on 9 until `eslint-config-next` and its plugins support newer versions.
- Tradeoffs worth explaining get a short record in `docs/decisions`.
