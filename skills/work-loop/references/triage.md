# Triage: something is red

A check, test, build or warning fails, yours or not. The default is **just fix it**: assume it is
a normal goof (a long line, a test out of step with a new field) and make things nice. Then notice
whether that was the wrong call.

## The three answers

| What it is                                                               | Do                                                                                                                                         |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| A goof: lint, format, a long line, an unused import, a stale test        | **Fix it now**, whoever wrote it. One log line if it was someone else's.                                                                   |
| Hot: the files are in active use (a live job loads them, a track's Now has them in flight) and the fix can wait | **Ticket it and move on.** File it on, or point it at, the track that holds the files, in that track's Now, so its agent picks it up at its own board ceremony. Name the diagnosis ([devnotes.md](devnotes.md), Tickets). |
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
- **Be patient with active development.** Red in someone's in-flight work is usually their next
  step. Fix the obvious bits; leave the rest to them, noted under their track.
- **A red that keeps coming back** is a lingering issue, not a goof: fix the cause, or ticket it
  with who should.

## Your own tests

When the red is in tests for your own ticket, fix them. A test that fails because the spec changed
is not a goof: update the package's `docs/` with it. The finish runs the `test-doctor` skill over
the tests you changed.
