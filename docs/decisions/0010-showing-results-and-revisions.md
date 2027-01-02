# 10. Showing results, revisions and dead ends

Status: proposed, 2027-01-01

## Context

The user has to see why a design passed, failed or couldn't be verified, where each number came from, and what a revision changed. All of that has to come from code. The model's explanation reads just as convincingly, so it must not be mistaken for a result.

## Decision

- **Each check input carries its source.** The check attaches it where it reads the value. The UI doesn't look it up by name, because that could show the wrong source. A number without one belongs to the design or was calculated, and a test lists those.
- **Judgment calls are marked in the same place.** The list of assumptions is built from the results, so a new judgment call appears in it without a change to the UI.
- **The diff is a pure function that matches by ID.** Another order isn't a change. Design numbers are shown in full, and check numbers get more digits until two different ones look different.
- **One choice of attempt drives the preview, the results and the "to" side of the comparison.** They can't show different designs.
- **Code explains a run without a solution.** It uses the results of the last checked design and counts how often each check failed. Each check has advice about the brief, because the suggestions in the results are about the design. The advice gives directions and never a number that would pass.
- **Help for missing values goes by the start of the check's own words.** Record 9 avoids reading text like this. Here it keeps `missing` a plain list, and a test covers each kind of missing value and fails if one has no help.
- **The model's reason and assumptions are in their own box, labeled as not verified.**

## Alternatives

- **Make each missing value an object with its help.** Safer than matching text, but it changes every check and what is sent to the model.
- **Work out a load or depth that would pass.** Useful, but a promise the app could only keep for one fixed design.

## Consequences

- A reworded missing value can lose its help. The user then sees what is missing, without how to provide it.
- A renamed part or rod shows as one removed and one added.
- Replies that weren't a design can't be compared, because there is nothing to compare.
- State saved by an older version of the page is ignored, because its results have no sources.
