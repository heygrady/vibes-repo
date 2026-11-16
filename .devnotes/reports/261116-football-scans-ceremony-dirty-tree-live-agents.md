# Ceremony's dirty-tree refusal against live agents on a shared branch

From football-scans, 2026-11-16 (work-loop step 8; skill: `work-loop`, `references/github-mode.md`;
tool: `vibes-flow ceremony`).

## What happened

- Two sessions shared the hot branch. One ran `yarn vibes-flow ceremony`; the other was mid-work,
  writing files (a retrain's outputs and job files).
- The ceremony's first check refuses on a dirty tree. It refused three times in a row: each
  commit pass cleared the tree, and the other session had written again before the ceremony
  re-ran.
- It landed only after the lead asked the other session for a two-minute write pause over a
  cross-session message.
- The lead had also assumed the ceremony carries a dirty tree (it does not), and committed
  another session's half-done job files to get through, which is the wrong reflex.

## Why it matters

The work loop says files move under you and nobody waits; the ceremony needs a still tree. With
two or more live agents those two rules meet at every release, and the working fix (ask everyone
to stop writing) is not written anywhere.

## Suggestions

1. **Say it in `github-mode.md`**: the `RELEASE CEREMONY` log line is also a write hold on tracked
   files, not only a merge hold; agents finish the edit in hand and wait for the done line. Today
   the line reads as "hold merges".
2. **Make the ceremony do the asking**: `vibes-flow ceremony` writes the hold line first, then
   waits (bounded, say two minutes) for the tree to be still before its dirty check, and names the
   files and their last-modified times when it gives up, so the lead knows which session to ask.
3. **Or relax the check**: refuse only on changes to files the branch's commits touch, or commit
   what is there by the commit pass as its first step. The second is closer to "commit everything,
   everyone's changes", but puts half-written files on `main`.

The lead's preference is 1 with 2: a declared hold that the tool announces and waits on.

## Smaller notes from the same day

- A fast-tier test that trained a model hung the commit hooks for every session on the branch
  until its owner fixed it. The hooks could name the slow test and its package when a gate passes
  its time budget, so the blocked session knows whom to tell.
- A delegate handed "pull and score later" after submitting queued jobs stops with nothing
  waiting on the queue. The `delegate` skill could say: a brief that submits queued jobs names who
  reads the result (the delegate with a watcher, or the lead).
