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

## Done when

- [ ] After a forwarded build the link is re-opened and `SETUP_OK` decides (retry, not one try).
- [ ] `--rerun` records the run under the key it was submitted with this time.
- [ ] A reused Colab session is checked for the host's declared GPU.
- [ ] A dead link is re-opened on the live session first.

## Log

- 2026-12-21: filed; the consumer works around 1 by running the same command again.
