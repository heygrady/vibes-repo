---
title: "An operator's primer: what a session looks like from the human's side"
status: open
track: standards
created: 2026-11-09
updated: 2026-11-09
---

Owner, 2026-11-09 (stock-vibes session), asking for a primer a new collaborator can read "to get
a feeling for what a vibes-repo work session looks like from the operator perspective ... how
does caomania start a claude session so that he's playing the role properly and knows what to
expect from his session and how best to communicate what he wants done"; then "do this".

Gap: everything in the standard is written for the agent (`AGENTS.md`, the skills, `work-loop`).
`docs/principles.md` says why; nothing tells the human how to drive a session.

First version, written for stock-vibes and proven against how the owner runs sessions:
`~/projects/stock-vibes/docs/operating.md` (on `chore/vibes-adoption` until it merges). Its
sections: start (one line, no setup prompt; the agent bootstraps from `AGENTS.md`), the
operator's role (soft words are decisions, approved by default, the stop list, outcomes not
steps), what to expect (delegated bookkeeping, reports lead with red, it merges its own green
work, the dev server is the operator's, `!` commands for the operator-only steps), steering
phrases, two humans and many agents, end of session.

## Done when

- [ ] A general operator primer in vibes-repo (where the standard's human-facing docs live:
      `docs/`, beside `principles.md`), from the stock-vibes page minus its specifics.
- [ ] repo-create and the adoption steps give a new repo a pointer to it (or a short local page
      for repo-specific stop items), and agents-doctor's template names it for humans.
- [ ] stock-vibes' `docs/operating.md` shrinks to its specifics plus a pointer, or the ticket
      records why it stays whole.

## Log

- 2026-11-09: filed from the stock-vibes session; stock-vibes' page written the same day.
