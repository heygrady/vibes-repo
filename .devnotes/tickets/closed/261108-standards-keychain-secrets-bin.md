---
title: "Keychain secrets bin for new repos (`pkg-doctor gh secrets`)"
status: closed
track: standards
created: 2026-11-08
updated: 2026-11-09
---

Approved by the owner, 2026-11-08: "Let's do that for the keychain going forward. This is smart and should be standard." Built as `pkg-doctor gh secrets [<owner/repo>] [--apply]` in `packages/pkg-doctor/src/gh/keychain.ts` (moves with `gh` in the split's pass 4); live test passed 2026-11-08: the owner ran `--apply` on heygrady/vibes-package (HEYGRADY_TOKEN set 22:09:37Z) and its main CI reran green at 22:10:12Z. Part of the approved repo-doctor split (`261108-standards-repo-doctor-split.md`).

Owner's ask: "a secrets bin here locally ... in my user folder, on this machine, controlled by me ... a single approved command rather than me having to do multiple fiddly steps online for each new repo".

## Proposal

- The owner stores each CI token once in the macOS login Keychain: `security add-generic-password -U -s vibes-ci -a <NAME> -w` (prompts for the value; nothing on the command line or in history).
- `repo-doctor gh secrets --apply <owner/repo>` (or `--all`) reads the secrets the repo needs (from its workflows or `vibes.json`), reads each from the Keychain (`security find-generic-password -s vibes-ci -a <NAME> -w`) and pipes it into `gh secret set <NAME> -R <owner/repo>` on stdin. The value is never printed, logged or put in argv. Without `--apply` it lists what it would set and which are missing from the Keychain.
- `repo-doctor new-repo` runs it as its last step.
- Secrets are Actions secrets: repo machinery, on the stop list, so the first use of `--apply` per repo is the owner's go-ahead (the command is the single approved step).

## Done when

- [x] Owner yes; built with tests that fake `security` and `gh`.
- [x] Live test with the owner (a real `--apply` on one repo); then close.
- 2026-11-08: live test passed on vibes-package (owner ran --apply; CI reran green). football-scans and vibes-model wait on VIBES_REPO_GIT_TOKEN in the Keychain.
- 2026-11-09: Closed (completed). Built, and the live test passed on vibes-package (owner ran `--apply`, CI green); football-scans and vibes-model need only their token in the Keychain. The command moves with `gh` in the repo-doctor split.
