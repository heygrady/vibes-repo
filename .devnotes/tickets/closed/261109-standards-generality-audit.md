---
title: "Generality audit: every skill rule is default, opt-in or kept out; customer specifics elevated or removed"
status: closed
track: standards
created: 2026-11-09
updated: 2026-11-09
---

Owner, 2026-11-09, on the football-scans catalogue path that landed in disk-upkeep's
asset-record: "This vibes-repo needs to apply to any repo that adopts these policies. Things that
are opt-in should be clear and declared. Things that are opt-out are clear and declared. Things
that are specific to a repo are made generic or kept out as the discretion of the repo." The
principle is now in `docs/principles.md` (General here, declared there).

The standard grew quickly from customer lessons (football-scans, tecmo, stock-vibes), which is
wanted, so some skills carry repo-shaped rules. Count on 2026-11-09 (`grep -ro <name> skills`):
tecmo 21 hits in 6 files, rig-core 29 in 5, stock-vibes 16 in 8, football-scans 12 in 8,
text-geometry 12 in 7, vibes-model 11 in 3. Many are fine (text-geometry is the template; a
named example teaches), so this is a judgement pass, not a grep-and-delete.

## Done when

- [x] Every skill read end to end; each customer mention is kept as an example (marked "e.g."
      or "for example", the rule stated generally first), made generic, or removed to that
      repo's own `AGENTS.md` via a pointer ticket there (cross-repo reach rule).
- [x] Each opt-in and opt-out rule says so and names where a repo declares it (`vibes.json`,
      code-rules `off`, `AGENTS.md`); a list of them in one place (skills/README.md or a
      reference) so an adopting repo sees its choices.
- [x] disk-upkeep `references/asset-record.md` step 2: the catalogue path is generic.
- [x] Findings that are not wording (a rule only one repo needs) listed in the report for the
      owner.

## Log

- 2026-11-09: filed from the owner's note; principle written to docs/principles.md.
- 2026-11-09: pass done (Opus). Customer names kept only as marked examples after the general
  rule, or removed where they were a repo's own status (the app-host inventory in publish's
  contract, "blog and neat-js still run corepack enable"). The 5090 is now a generic sync host
  (opt-in, a `worker` environment); the storage catalogue's path and tier names are generic in
  asset-record steps 2-3 (the tier skills point there, one home). The list of defaults and
  opt-ins is `skills/work-loop/references/choices.md`, linked from work-loop, the catalog and
  agents-doctor (template line "Declared here"). Also: work-loop and agy-jobs back under 200
  lines (agy's state moved to `references/state.md`); the AGENTS.md template's "hot branch is
  `main`" fixed and the core storage and gh skills added to its table; commit-everything passes
  `--no-push` unless the repo pushes.
- Owner to decide (not wording):
  - `vibes-flow commit --apply` pushes by default, while pushing is opt-in (AGENTS.md backup
    line); the tool should read `vibes.json` `publish.push` or default to no push.
  - Skills lean on `docs/adopting.md` (12 references; the `vp-lint.baseline.json` pattern lives
    only there), against "a skill may not depend on docs/": move the lint-baseline pattern into
    `toolchain`.
  - `pkg-doctor new py-model-package` is a vibes-model kind (rig-core, the `model-package` skill
    there) inside a general tool: keep as an opt-in kind or move to vibes-model.
  - The `hf-cli` skill was named but exists nowhere; the archive skill now says the `hf` CLI.
    Write the skill, or leave it.
  - No default disk floor: a repo without one declared only gets the warning.
  - Owner-level, not repo-level, and kept: the `@heygrady` scope, `HEYGRADY_TOKEN`,
    `~/projects/...` paths, the Keychain service. They become configuration only if repos
    outside the owner's account adopt the standard.
- Customer-only items for their repos (not done here; pointer tickets if the owner wants them):
  blog and neat-js can drop `corepack enable` (they commit `yarnPath`); the per-repo app-host
  facts dropped from publish's contract (blog's domain and trigger, neat-js's beachball, no
  version PR) belong in those repos' docs.
- 2026-11-09: all done-when boxes ticked. Closed; board row removed.
