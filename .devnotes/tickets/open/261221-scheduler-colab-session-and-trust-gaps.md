---
title: "scheduler: four gaps on a reused Colab session (false build failure, stuck trust key, CPU session, dead link)"
status: open
track: standards
from: tecmo card-join session (2026-12-21, scoring fills on colab-l4)
labels: [scheduler, colab, trust]
created: 2026-12-21
updated: 2026-12-21
links:
  - 261214-scheduler-colab-backend.md
  - 261214-standards-scheduler-trust-spec-digest.md
---

## Why

One afternoon of card-join scoring on `colab-l4` lost about 40 minutes to these.

1. **A good build is reported as failed.** `environment.build_environment` runs the build over an
   agent-forwarded ssh, then `setup_current` over the ordinary link. Twice (15:05 and 15:21) the
   build ended 0 with `BUILD_DONE` and `SETUP_OK` in the run folder, `setup_current` failed and
   `tail build.log` came back empty: "the environment build failed (ssh 0)". Likely, not proven:
   the forwarded connection takes the session's single ssh link, so the next command has none.
2. **A rerun's trust goes to the old key.** After a spec change, `--mode smoke --rerun` of the same
   run name ran under the new key, but was credited to the key of the first submission ("was
   submitted under key ..."), so the full run refused twice. A new run name was the only way out.
3. **A CPU session can take the GPU host's name** (an ssh retry on a stopped session makes a
   default VM) and is then reused: check the session's hardware before reuse.
4. **A dead link costs the whole session.** "does not answer over ssh" while `colab exec` still
   works: re-open the link before giving up, since a new session needs the owner's Drive approval.
5. **A second session is retried for ten minutes.** The account runs one session at a time (owner,
   2026-12-21); a tecmo trial kept asking while football-scans' Paddle queue held it.

## Done when

- [ ] After a forwarded build the link is re-opened and `SETUP_OK` decides (retry, not one try).
- [x] `--rerun` records the run under the key it was submitted with this time.
- [x] A reused Colab session that is a CPU machine is refused for a GPU host.
- [ ] A dead link is re-opened on the live session first.
- [x] A second session is refused at once, naming the live one.

## Log

- 2026-12-21: filed; the consumer works around 1 by running the same command again.
- 2026-12-21: 3 and 5 built; proved with tests and against the live session list, not with a real second start.
- 2026-12-21: 2 built. Without Slurm a run has no job number, so its older entry matched first; the newest
  submission wins now. Open: 1 and 4, which need a live Colab session of our own to prove.
