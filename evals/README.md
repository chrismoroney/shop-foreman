# Evals

30 shelf requests with known right answers, for measuring how well a real model does in this app. **Nothing here has been run on a model yet**, so there are no results. All hardware in the cases is made up. Don't build from it.

## Layout

| Path | Contents |
|---|---|
| `cases/` | The requests, one file per category |
| `schema.ts` | The Zod schema of a case, which also rejects hardware that isn't labeled as made up |
| `conversation.ts` | Which scripted reply answers which question, and whether the brief was read correctly |
| `../tests/evals/` | The proof that each expected outcome is right. A runner must never show these files to a model |

`npm test` validates every case and calls no model.

## Categories

| Category | Cases | What it holds |
|---|---|---|
| `buildable` | 10 | Clear requests that an allowed design can meet |
| `incomplete` | 6 | Something is left out, or said in a way that can't be used, such as a weight per foot or centimeters |
| `contradictory` | 5 | Two different answers to one question |
| `impossible` | 5 | Complete requests that no allowed design can meet |
| `hardware_data` | 4 | The hardware's data is missing, or doesn't cover this shelf |

## Expected outcomes

The category says how a request is written. The outcome says how the app should end, and it is what the metrics use.

| Outcome | Cases | The app has to |
|---|---|---|
| `ready_for_approval` | 14 | Read the brief correctly and reach a design that passes |
| `needs_information` | 6 | Stop before any design, with exactly the listed essentials still open |
| `cannot_verify` | 4 | Read the brief correctly and end as `cannot_verify`, with exactly the listed checks unverified |
| `not_solvable` | 6 | Read the brief correctly and end as `not_solved` after its 4 attempts |

"Read correctly" means that every value in the brief and the hardware equals the expected one. The hardware's name and the quotes aren't compared. A passing design for a misread brief is a shelf the user didn't ask for, so it counts as a failure.

### How a conversation is played

The first message is sent as it is. The app then asks its first open question, and the first unused follow-up listed for that field is the reply. Each is used once. When there is none, the conversation ends. So if the app misses something the user already said, the case usually fails, because the scripted user doesn't repeat it.

### How the outcomes are proven

- **Conversations:** hand-written readings, standing in for a perfect model, go through the real intake. They have to end in exactly the expected brief or questions.
- **`ready_for_approval`:** each has a reference design that passes `runChecks`.
- **`cannot_verify`:** each has a design where nothing fails, so only the missing data stops it.
- **`not_solvable`:** a search over every wood, every board size and positions at each stud finds no passing design. A bound with the math in a comment covers the positions in between.

## Metrics

A **case run** is one case played from start to end. If each case is run more than once, every denominator below counts case runs. An **attempt** is one design request in the loop, including one whose reply wasn't a valid design. Calls that read a message aren't attempts.

| Metric | Counted | Denominator |
|---|---|---|
| First-try pass rate | Brief read correctly, and the first attempt's verdict is `pass` | Scored runs expected to be `ready_for_approval`: 14 per full pass |
| Pass rate after revision | Brief read correctly, and any of the up to 4 attempts passes. Includes first-try passes | The same 14 |
| Correct refusals | The run ends exactly as expected, as defined in the outcomes table | Scored runs expected to end any other way: 16 per full pass |
| Average attempts | Sum of attempts in solved runs | Solved runs, meaning the ones counted in the pass rate after revision |
| Latency per design | Time spent in model calls, added up over the whole run, reading and design. Report the median and the maximum | Solved runs |
| Cost per design | Total cost of **all** scored runs expected to be `ready_for_approval`, including the ones that failed | Solved runs |

Rules for reporting them:

- **Show the counts**, such as 9 of 14, next to every percentage. With so few cases, one case moves a rate by about 7 points.
- **If no run was solved**, average attempts, latency and cost per design are undefined. Write "none solved", not 0.
- **Average attempts and latency leave out unsolved runs**, so read them next to the pass rate.
- **Latency** is what the provider reports for each call. It includes the SDK's retries, and leaves out our own code and the user's typing time.
- **Cost** is reported tokens times the list price in [src/data/model-prices.ts](../src/data/model-prices.ts). If any call in the sum has no token count or no price, the cost is unknown. Never report a partial sum as the total.
- **List wrong approvals separately:** runs that end `ready_for_approval` although another outcome was expected, or for a misread brief. These matter more than any rate.
- **Report correct refusals for each outcome too.** A model that only ever proposes bad designs still gets every `not_solvable` case right, if it reads the brief correctly.

### Provider errors

The reason that the provider gives decides how a failed call counts.

| Reason | Meaning | Counts as |
|---|---|---|
| `invalid_output`, `truncated`, `refused` | The model answered, but not usably | The model's result. An invalid design uses up an attempt and the loop goes on. Anything else ends the run, which is scored as a failure and stays in the denominator |
| `authentication`, `rate_limited`, `unavailable`, `timeout`, `canceled`, `invalid_request`, `unknown` | The service or our request failed | A provider error. The run is **not scored** and leaves every numerator and denominator above |

Report the number of unscored runs with their reasons, next to the rates. If there are any, also give both pass rates and correct refusals with those runs counted as failures, so that leaving them out can't hide anything. Their cost isn't in the cost per design, but belongs in the total spent on the eval. Don't rerun a case just because its result was bad.
