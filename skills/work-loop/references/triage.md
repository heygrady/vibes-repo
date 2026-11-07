# Triage: something is red

A check, test, build or warning fails, yours or not. The default is **just fix it**: assume it is
a normal goof (a long line, a test out of step with a new field) and make things nice. Then notice
whether that was the wrong call.

## The three answers

| What it is                                                               | Do                                                                                                                                         |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| A goof: lint, format, a long line, an unused import, a stale test        | **Fix it now**, whoever wrote it. One log line if it was someone else's.                                                                   |
| Hot: the files are in active use (a live job loads them, a track's Now has them in flight) and the fix can wait | **Ticket it and move on.** File it on, or point it at, the track that holds the files, in that track's Now, so its agent picks it up at its own board ceremony. |
| Broken for real: a regression, data at risk, a failure that blocks others | **Raise the alarm.** A ticket that says plainly what is broken, a note in the owning track's Now written as a message to whoever works it, and a line in your final report. |

Then report: fixed, ticketed (which ticket, which track), or what the owner should do.

## How to behave

- **You have it in context: use it.** A fix you can make now beats a ticket someone has to
  rediscover. If it is bigger than a quick fix but in reach, hand it to a delegate with the skill
  that fits (Sonnet usually, Opus when warranted) and get it done.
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

When the red is in tests for your own ticket, fix them, then run a short audit before you finish:

- **On policy**: one test file per module or behavior, next to the code's package, using shared
  fixtures rather than copies.
- **Up to date**: they assert today's behavior, and no expected value changed just to go green.
- **Worth keeping**: drop or merge tests that assert nothing new; mark or speed up slow ones (a
  test over a second or two needs a reason, such as a real model or a big fixture). Note the
  before and after test counts and timings in the ticket.
