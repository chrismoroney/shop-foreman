# 8. The chat and the form share one brief

Status: proposed, 2027-01-01

## Context

The user can describe a shelf in a chat or fill in a form. Both change the same draft, and the page has to work without an API key, survive a refresh, and never hide where a number came from.

## Decision

- **The summary is the form.** Each answer is an input with its source below it, so there is no second copy to keep in step.
- **A form edit replaces an answer. A chat message doesn't.** In the form the user sees the value they change. A chat answer that differs is still a contradiction, as in record 5.
- **An edit clears what depended on the old answer, and the page says so.** A new length clears a confirmed reference load. Changing the hardware's name clears its ratings. Stud positions and stud spacing replace each other.
- **Text that can't be read leaves the field unanswered.** An old value must not stay in use behind what the user sees.
- **A blank field stays an open question until the user says they don't know.** One button does that for all blank hardware fields.
- **The brief is locked while the app works on it.** Otherwise a late reply could overwrite an edit.
- **The demo runs in the browser with a scripted model.** Everything else is the real code. It has its own brief, so trying it doesn't touch the user's.
- **State is kept in `sessionStorage`** and parsed with Zod when it is read back. An interrupted run is never restarted, because each attempt costs money.
- **One store holds all the logic.** Components only show it, so it is tested without a browser.

## Alternatives

- **`localStorage`.** It survives closing the tab, but two open tabs would overwrite each other.
- **A demo route on the server.** It would test the stream too, but adds a mode to routes that otherwise only make paid calls.
- **Keep the ratings when the hardware's name changes.** Kinder to someone fixing a typo, but it can put one product's rating on another.

## Consequences

- Fixing a typo in the hardware's name means entering its details again.
- The scripted designs don't react to edits. An edited demo brief can use up its attempts without a pass.
- Results kept in the browser can be edited there, so approval has to run the checks again on the server, as planned.
