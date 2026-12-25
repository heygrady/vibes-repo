---
title: "scheduler: four gaps on a reused Colab session (false build failure, stuck trust key, CPU session, dead link)"
status: open
track: standards
from: tecmo card-join session (2026-12-21, scoring fills on colab-l4)
labels: [scheduler, colab, trust]
created: 2026-12-21
updated: 2026-12-25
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
6. **`stop JOB` ends the whole machine.** On a `colab` host it releases the VM, with its disk and its
   Drive approval; `stop --help` says "cancel a queued or running job". football-scans used it on
   2026-12-23 to restart one job and lost 24 minutes of vectors and an L4 that had taken all night to
   get. `run` has `--keep-session`; `stop` has no such choice.
7. **A session opened in the browser cannot be taken over.** On 2026-12-22 and 23 the tool's L4 requests
   were refused more than 200 times (HTTP 503) while the browser got one within minutes, twice.
   football-scans records such a session under the host's name with a short script.

## Done when

- [ ] After a forwarded build the link is re-opened and `SETUP_OK` decides (retry, not one try).
- [x] `--rerun` records the run under the key it was submitted with this time.
- [x] A reused Colab session that is a CPU machine is refused for a GPU host.
- [ ] A dead link is re-opened on the live session first.
- [x] A second session is refused at once, naming the live one.
- [x] `stop` on a Colab host ends the job and keeps the machine; releasing it is asked for by name, and
      the help says which happens.
- [ ] A command records the account's one unnamed live session under a host's name.

## Log

- 2026-12-21: filed; the consumer works around 1 by running the same command again.
- 2026-12-21: 3 and 5 built; proved with tests and against the live session list, not with a real second start.
- 2026-12-21: 2 built. Without Slurm a run has no job number, so its older entry matched first; the newest
  submission wins now. Open: 1 and 4, which need a live Colab session of our own to prove.
- 2026-12-23: 6 and 7 added from football-scans' guide vector run.
- 2026-12-25: 7 still holds. By the Colab tool's own log, no GPU request (L4, A100 or G4) has been granted since 21:00 on 12-22, about 285 refusals (HTTP 503 after 30 s each); a CPU machine was granted on 12-23. While `colab new` retries, the scheduler prints nothing of this for minutes: pass its warnings on.
- 2026-12-25: 6 built: `stop` ends the job and keeps the session, `stop --release` ends both. Tests with a fake
  only; no live session was touched.
