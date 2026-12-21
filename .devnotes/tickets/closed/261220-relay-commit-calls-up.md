# Relay commits: the worker's reflex, a hanging plan, and stale relays

Track: skills (agent-workers). Opened 2026-12-20 from football-scans (Media Guide Models session).
Owner: "This is an issue in our rig. I think the instructions are for the agent to call up to commit
but that's not always what it does."

## What happened

A helium worker was briefed "no commits", but its work loop reached commit-everything, so it
ended with `commit: requested`. The relay then ran `yarn vibes-flow commit --plan --paths-from
<result>`, which produced no output for 25 minutes. The relay killed it and committed nothing, and
the edits waited for the lead's next pass.

## Three problems

1. **The commit decision belongs to the caller, not the worker's work loop.** The launcher sets
   `commit_requested` from the worker's reflex line, so "on request" (owner, 2026-12-04) behaves
   like "every turn whenever the work loop finishes". Fix: only the **brief** can ask for a commit
   (a `commit: yes` line the launcher reads). A worker's own `commit: requested` becomes
   `commit: left to caller`, with the changed paths, and the relay hands it up: it reports the paths
   and the caller commits them in its own pass. Template `relay-agent.claude.md` step 5 and the skill's
   "commit" paragraph change together.
2. **`vibes-flow commit --plan --paths-from` hung** (football-scans, about 25 min, no output: a
   big tree with an archive symlink, three sessions dirty). It needs a time budget and progress
   output, and should exit with an error naming the slow step. Reproduce it on football-scans with
   a result file naming two `.devnotes` paths.
3. **Stale relays in consumers.** football-scans' `terra.md` and `sol.md` (2026-12-01) still
   commit after every turn (owner, 2026-11-18), while `helium.md` follows the template. Relays
   should be rendered from the template by one command, and a consumer doctor check should flag
   drift.

## Done when

The brief alone decides commits; relays hand the paths up; the plan command finishes or fails
within a budget; football-scans' relays are re-rendered; agent-workers' docs say it.

## Closed 2026-12-21

1. The launcher reads `commit: yes` from the brief (rig-core `worker.changes`); a worker cannot ask.
2. Not a hang: the scoped plan runs the whole tree's check and tests, silently and with no limit
   (55 s on football-scans when idle). It now names each gate on stderr and stops one at 4 minutes
   (20 in a whole-tree plan), with everything it started.
3. `pkg-doctor skills` renders the relays a repo has from `agent-workers/templates`, so
   `vibes:upgrade` keeps them current; `repo-doctor links` counts a stale one. `qwen4` stays by hand.
