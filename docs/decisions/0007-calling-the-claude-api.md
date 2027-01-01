# 7. Calling the Claude API

Status: proposed, 2027-01-01. Tested only against a fake network. The real API has not been tried.

## Context

The provider interface needs a real model behind it. Calls cost money, replies can stop for many reasons, and the key must never reach the browser. The API rules below were read on 2027-01-01 in the docs for [Claude Opus 5.6](https://platform.claude.com/docs/en/models/opus-5-6/migration-guide), [strict tool use](https://platform.claude.com/docs/en/agents-and-tools/tool-use/strict-tool-use) and [schema rules](https://platform.claude.com/docs/en/build-with-claude/structured-outputs/schema-rules).

## Decision

- **The model answers through one strict tool per job.** The tool's schema is generated from the Zod schema. Strict tools don't accept limits such as "greater than 0", so the SDK moves those into descriptions, and Zod still checks all of them on the reply.
- **The prompt asks for the tool call, because this model rejects a forced one.** A reply without the call is invalid output. In the design loop that uses up an attempt, and the next request says what was wrong.
- **A tool call counts only if the stop reason is `tool_use`.** After any other stop the call may be cut short, so it is ignored even if it looks complete.
- **Every request is a single user message.** Thinking blocks have to be sent back unchanged, and history may only be added to. With no history, neither rule can be broken. This is how the loop in record 6 already works.
- **The prompt leaves out wood strengths and hardware ratings.** The model gets IDs, board sizes, the brief and the failures. It has nothing to calculate strength with.
- **Effort is set to `medium`.** That is this model's default and the docs' starting point. Evals may change it.
- **The SDK does the retries**, twice, for busy or failed requests.
- **Cost comes from reported tokens and a dated price table.** An unknown model or missing usage gives an unknown cost.
- **Requests have a size limit and an output limit.** Together they give `npm run try` a cost ceiling. It counts one token per byte, which is far more than real text needs, and it turns retries off.
- **The browser sends the draft, not a finished brief.** The server works out the brief from it, so hardware numbers are always marked as coming from the user.
- **The browser gets a failure's reason in plain words.** The detail goes to the server's log.

## Alternatives

- **JSON output instead of a tool.** It would avoid the missing tool call, and uses the same schema rules. A named tool says more clearly what each reply is for, and the missing call has to be handled only once.
- **Keep one growing conversation.** The model could build on its earlier thinking, but each attempt would cost more and the history rules would apply.
- **Fall back to another model after a refusal.** The API offers this in beta. It is left out because it changes which model answers and what it costs.
- **Stream the model's own output.** Half a design can't be checked, so progress is reported per attempt.

## Consequences

- A cost can be too low if a request timed out and a retry worked, since only the last reply reports its tokens.
- A cost can be too high for a refusal, because some refusals report tokens that aren't billed.
- Prompt caching isn't used. If a reply ever reports cached tokens, its usage counts as unknown, because those are priced differently.
- Intake doesn't ask again by itself after an unusable reply. The user has to resend the message.
- The routes have no login or rate limit. Anyone who can reach the server can spend money with its key.
