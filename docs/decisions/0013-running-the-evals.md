# 13. Running the evals

Status: proposed, 2027-01-01. Tested only with stand-ins. No paid run has been made.

## Context

A full eval makes over 100 paid calls. It must be hard to start by accident, its cost should be known beforehand, and a test run must never end up in the README as a result.

## Decision

- **Without `--yes` nothing is sent.** The command prints an estimate and a worst case instead. It refuses to run in CI at all, even with the mock.
- **The estimate says what it doesn't know.** Request sizes can be measured offline by playing the cases with the mock. No source says how much this model thinks on these requests, so thinking is left out and the output says so. Once a real run exists, its measured cost is used.
- **Measured costs are scaled up by expected outcome.** A case that can't be solved uses every attempt, so a plain average over cases would depend on the mix. The pilot runs one case for each outcome for the same reason.
- **The worst case counts retries.** The runner keeps the app's 2 retries, because latency is defined with them and a busy moment shouldn't cost a case. So it allows for every call being billed 3 times.
- **The cap counts unknown costs as the worst case.** Otherwise a run whose calls don't report usage would never reach it.
- **The mock is always right.** It gives the answers from the proofs, so any case that doesn't end as expected is a bug in the runner.
- **A mock run is marked in several ways:** a field, the file name, an ignored folder and the model's name. Anything other than the real connection sets the field. The table command refuses on the field or the model's name, and works the metrics out again from the cases.
- **Summaries hold no text from the model or the provider.** They are meant to be public. The transcripts stay in an ignored folder.

## Alternatives

- **Guess a number of thinking tokens.** The estimate would look complete, but the number would have no source.
- **Turn retries off, as `npm run try` does.** The worst case would be a third, but more runs would go unscored.
- **Stop running cases when the cap is reached.** It would hold the cap more closely, but pay for cases that then can't be scored.

## Consequences

- The first estimate is too low. Run `--pilot` before a full run.
- The worst case is far above any likely cost. It is a limit, not a forecast.
- The cap can be passed by the cost of the cases that are running. A lower `--concurrency` limits that.
- If a request timed out and a retry worked, only the last reply's tokens are known (record 7), so reported spending can be too low.
- Editing a summary by hand, with its metrics, can still fool the table command. Git history is the guard against that.
