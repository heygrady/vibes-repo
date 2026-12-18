# Triage: something is red

A check, test, build, format or warning fails, yours or not. The default is **fix what you hold**:
fix it yourself, or hand it to a subagent to repair, without interrupting another session for it.
Then notice whether that was the wrong call.

## Formatting is a repo contract

`yarn fmt` (and the repo's other formatters) is always safe to run at any time, on any file.
Committing format changes — including in files other agents touched — is fine. Formatting is never
a blocker.

## The three answers

| What it is | Do |
| --- | --- |
| A red test, check, lint, format or stale test (yours or another session's) | **Fix it now**, or hand it to a subagent to repair. Do not interrupt the other session for it. One log line if it was someone else's. |
| Hot file: another agent is actively editing those exact lines right now (check with Rex if in doubt, [hot-branch.md](hot-branch.md)), or a live job loads them, and the fix can wait | **Ticket it and move on.** File it on, or point it at, the track that holds the files, in that track's Now, so its agent picks it up at its own board ceremony. Name the diagnosis ([devnotes.md](devnotes.md), Tickets). |
| Broken for real: a regression, data at risk, a failure that blocks others | **Raise the alarm: stop and tell the operator** (the person running your session). File the ticket first, then hand them a message to pass on (below). |

Then report: fixed, ticketed (which ticket, which track), or what the owner should do.

## Raising the alarm

Stop, file the ticket on the owning track, and tell the operator in one short message they can
forward as is:

```text
Please pass this message to whoever is working the <track> track in <repo>:

> For the <track> track, <ticket link> explains an issue that needs attention: <a brief
> explanation of what is broken>. <A broad description of the ticketed solution.>
```

Then wait for the operator, or carry on with work the breakage does not touch. The operator
routes it: they know which session holds which tracks (it may be one session holding them all).
A handoff to another repo works the same way: group the items by track, and address the message
to that repo's active session, not to one agent per track (`cross-repo` skill, Messages between
sessions).

## How to behave

- **You have it in context: use it.** A fix you can make now beats a ticket someone has to
  rediscover. If it is bigger than a quick fix but in reach, hand it to a delegate with the skill
  that fits (a mid-low agent usually, a high-low agent when warranted) and get it done.
- **Check the board if you are worried**, then trust it. The other agents are busy with their own
  tracks; small files and track ownership keep collisions rare.
- **Set it and forget it.** Over the line (hot, or another track's job)? File the ticket where its
  owner will see it and move on. No watchers, polling or monitors waiting for the moment it frees
  up, unless your own task genuinely needs that timing.
- **Do not interrupt another session for a red test or check.** Fix it yourself or hand it to a
  subagent to repair. Defer only on a hot file another agent is editing right now (inspect
  read-only with `rex capture` when in Rex, [hot-branch.md](hot-branch.md)).
- **A red that keeps coming back** is a lingering issue, not a goof: fix the cause, or ticket it
  with who should.

## Your own tests

When the red is in tests for your own ticket, fix them. A test that fails because the spec changed
is not a goof: update the package's `docs/` with it. The finish runs the `test-doctor` skill over
the tests you changed.
