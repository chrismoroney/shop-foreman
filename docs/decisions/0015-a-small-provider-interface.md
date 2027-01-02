# 15. A small provider interface

Status: proposed, 2027-01-01

## Context

The app needs a model for two jobs: finding answers in a message and proposing a design. Tests, the demo and the eval mock need the same flow without one.

## Decision

- **The interface has one method for each job**, `extractBrief` and `proposeDesign`, and not a general "send these messages".
- **It names no vendor.** A lint rule stops `src/agent/provider.ts` from importing the SDK. Prompts, tool schemas and stop reasons stay in `src/agent/claude`.
- **Output is typed `unknown`.** The code that calls a provider parses it with Zod, so an adapter can't skip that step and doesn't have to be trusted.
- **Failures are returned, not thrown**, from a fixed list of reasons. The loop has to handle them, and the evals can tell a bad answer from a busy service.
- **Each call reports its model, time and tokens.** Unknown tokens are null, never an estimate.

## Alternatives

- **Call the SDK directly.** Less code, but the loop, the demo and every test would depend on one vendor's message format.
- **A general chat interface.** More reusable, but each caller would need its own prompts and parsing, and a stand-in would have to imitate a conversation.
- **A framework that supports many vendors.** It brings much more than two calls need, and hides the stop reasons that decide whether a reply can be used.

## Consequences

- The demo, the tests and the eval mock run the real loop and the real checks.
- Another model family needs a new adapter with its own prompts, and a third job needs a new method.
- There is only one real adapter, so whether the interface suits another vendor hasn't been shown.
