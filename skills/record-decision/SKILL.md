---
name: record-decision
description: Write a decision record (ADR) in a vibes-style repo that keeps them - docs/decisions/NNNN-<slug>.md, decided when written with whose word decided it, superseded rather than edited, linked from its ticket and the index. Optional, opt-in (the repo's AGENTS.md says it keeps them); for repos where several humans or many tickets live under one choice (e.g. example-workbench). Use when a session makes a choice others must live with - a schema, an id, storage, timestamps, a data source, a model or metric, the workflow - or when the user says "record that decision" or "write an ADR".
---

# Record a decision

Most decisions live in the ticket log where they are made (`Owner (YYYY-MM-DD): "quote"` or
`Decided: ...`; work-loop `references/devnotes.md`). An ADR is for the few that many tickets,
or several people, live under, and that someone would otherwise re-argue. A repo that keeps them
has `docs/decisions/README.md` (the index and template) and says so in its `AGENTS.md`.

**Decided when written.** There is no proposed-then-accepted round: a human's word, however
soft, decides, and an agent's choice inside the work is approved by default (work-loop,
Approval). The status says whose word it was. `proposed` is only for a choice on the stop list
still waiting on a human; the ticket holds the question.

## Steps

1. **Check it is new.** Read the index. If an ADR already covers it, write the one that
   supersedes it; never edit an old decision into a new one, and never silently contradict one.
2. **Number it.** The next free `NNNN`; file `docs/decisions/NNNN-<slug>.md`. Numbers are never
   reused or renumbered.
3. **Write it short** (the repo's template, or this one):

   ```markdown
   # NNNN: Title

   - Status: decided (<whose word>, YYYY-MM-DD) | proposed | superseded by NNNN
   - Date: YYYY-MM-DD
   - Ticket: <ticket id> (#n if it has an issue)

   ## Context

   What forces the decision; what we know; the owner's words, quoted.

   ## Decision

   What we will do.

   ## Consequences

   What gets easier, what gets harder, what we give up. What would make us revisit it.
   ```

4. **Contracts.** If it defines or changes a shared interface, update the repo's contract doc
   in the same change, with its version bumped.
5. **Link it.** A row in the index; the ticket's log names it; a track whose policy it sets
   links it. The superseded ADR's status becomes `superseded by NNNN`.
6. **Make it visible.** In GitHub mode, name it in the PR's decisions so the other humans see
   it; in a local repo, today's log line does that.

Older records that say `accepted` read the same as `decided`.
