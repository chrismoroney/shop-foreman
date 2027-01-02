# 11. Approval and the revision hash

Status: proposed, 2027-01-01

## Context

Nothing is final until the user approves one exact revision. There is no login and no database, so the browser holds the design, its results and its verdict, and all of them can be stale or edited by the time they reach the server.

## Decision

- **The checks protect the user. The hash doesn't.** `POST /api/plan` parses what it gets, runs every check again and goes by that run alone. The request has no field for a verdict, and one with a verdict in it is rejected.
- **The hash identifies the approved revision. It is not a security signature.** It has no secret, so anyone can work out a matching hash for any design. It catches a mix-up: the approval screen hashes what it shows, and the server refuses if what arrives is something else.
- **What is hashed:** an object with exactly three keys, `brief` (`ProjectBrief`), `hardware` (`Hardware` or null) and `design` (`Design`), after parsing with those schemas. The design includes its revision number and the model's own words.
- **How it is hashed:** the object is written as canonical JSON, encoded as UTF-8 and hashed with SHA-256. The result is 64 lowercase hexadecimal digits.
- **Canonical JSON follows RFC 8785:** no spaces, object keys sorted by UTF-16 code unit at every level, lists in their own order, numbers and strings as `JSON.stringify` writes them. So 48 and 48.0 are the same, and the order of keys doesn't matter. The order of a list does. A value that JSON can't hold is an error.
- **Any change cancels the approval.** One function compares the approved revision with the brief, hardware and design that are there now. It runs on every change and when a saved page is opened. Undoing a change doesn't bring the approval back.
- **The browser can't cite a source.** Hardware that isn't in the catalog may only have the user as its source, and hardware that is must match its entry exactly.
- **The server makes the plan, also for the demo.** The route needs no API key and calls no model. The page keeps the plan and marks a demo plan as made up, in print too.

## Alternatives

- **Send only the draft and the design, and work out the brief on the server.** Then the server couldn't tell whether its reading is the one on the approval screen.
- **A signature with a server secret (HMAC).** It could show that the server once saw this design pass. Running the checks again shows that it passes now, and needs no secret to manage.
- **Put the wood data, prices and limits in the hash.** The server always uses its own. If they change after approval, the checks run with the new ones.

## Consequences

- Someone who edits their own rating and approves it gets a plan for that rating. The app can't tell a wrong number from a right one, so the approval screen shows each number that was entered.
- A plan that is already on the page or on paper isn't checked again if the app's rules change later.
- Browsers only offer SHA-256 on https and localhost. On another address the page says so and offers no approval.
- Harmless changes, such as another tool, also cancel an approval.
