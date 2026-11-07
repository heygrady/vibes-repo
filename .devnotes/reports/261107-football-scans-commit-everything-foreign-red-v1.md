# commit-everything: no rule for red owned by another session (football-scans, 2026-11-07)

**Skill:** commit-everything (Haiku, low), with work-loop step 3 triage.

**What happened.** On a documents-track commit pass in football-scans, the hooks' check was red
in block-store `swap.py` and its test (ty), which another session had in flight (`ingest-v9`
plus a swap pilot). The Haiku agent asked in its report what to do: the skill says to fix easy
red, but it has nothing about red in files another live session is editing. It committed around
them and left the red alone, which was right here. Later the owning session fixed it; the bug
was real (a loop variable shadowed `extra()`).

**Suggestion.** Add one line to commit-everything: red in files another session has in flight
(their track's Now, or files changed in the last few minutes that this pass did not touch) is
committed as is, with a log line naming it. Don't fix it or hold it back, and do name it in
the report. That matches work-loop triage ("hot or not yours to finish: ticket it on that
track's Now").

**Second note (work-loop / long jobs).** Two background jobs in one repo wrote to one SQLite
store: our baseline run and the other session's `block-store units` rebuild. Our run died on
`database is locked` after a 30 s busy timeout. A repo-level norm would help: heavy local jobs
on a shared store log a `BUSY store` line, like the GPU lines, and writers use a long busy
timeout.
