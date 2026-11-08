# The vibes-package loop, first real run (2026-11-08)

Run by a Sonnet sub-agent: build `py-model-package`, record the owner's answers.

- **The loop fit.** loop.md step 1 assumed the template already existed in pkg-doctor and said to run `pkg-doctor new` and move code in; for building a template there is no step. Add "building a template: where it lives, how to prove it (a scratch `new-repo`, siblings of vibes-model)" to loop.md concern 1.
- **Proof needs a recipe.** The generated package's `rig-core` path source is relative to the repo, so the scratch repo needs `vibes-model` as a sibling (a symlink works). Worth a line in templates.md (added).
- **new-repo is red out of the box.** `pkg-doctor new-repo --keep ts|py` then `yarn check` fails the agents-md rule (AGENTS.md names `yarn check:workspaces`, `yarn dev:py`, `yarn dev`). Not caused by the template; filed in `261108-standards-py-model-package-template`.
- **Ruff vs templates.** `yarn fmt` autofixes (B010) a `setattr(x, "a", 1)` into an assignment, which ty then flags; a template's tests must pass both after `fmt`, so run the proof after `yarn fmt`, not before.
- **Whole-tree commits sweep other agents' files.** My uncommitted template files were committed by another agent's docs commit (7bd8add) before I committed. Harmless, but the changeset hook did not fire for a `docs` commit, so I wrote `.changeset/pkg-doctor.md` by hand (minor, no version number).
- **Release ceremony check worked.** `branch --show-current` plus the log showed an open ceremony; I built and tested without committing until its done line landed (about 5 minutes), then committed on `main` (no feature branch open).
- **The coordinator's mid-task message** (shape the archive tier to the weights guard) pointed at a ticket in `open/` that had moved to `closed/`; a path with a glob would have been safer.
