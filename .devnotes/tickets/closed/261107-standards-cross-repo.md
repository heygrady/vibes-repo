---
title: Cross-repo policy and skill (linking, publishing, tickets, ceremonies)
status: closed
track: standards
created: 2026-11-07
updated: 2026-11-07
---

Agents from football-scans and tecmo work in data-labelling-skill, which will own rig-core;
repos using each other's packages is common. Owner (2026-11-07): "while working across repos,
use `yarn link`" and uv's equivalent; TS libraries used across repos go to GitHub Packages,
private by default, public only as a repo-level decision (blog, neat-js); Yarn set up for the
private scope the way neat-js, blog and hexagonoids do; decide the Python policy; establish
cross-repo tickets and ceremonies. Refined the same day: local linking is fine short term and a
committed link is fine ("don't be overly strict, be nice"), no code-rules error; the registry is
the portable surface long term, and repos must never be paired to co-exist long term; in repos
that collaborate or run GitHub workflows a link means a branch, merged when the packages are
published; "the burden is on the host repo to publish" once it has cross-repo customers.

## Done when

- [x] `skills/cross-repo/SKILL.md`, core (every customer links vibes-repo's tools and hands off
      to other sessions; the `cross-repo-link` warning points at it).
- [x] toolchain `references/sharing.md` (registry block, scope, auth, published package, link and
      unlink, the Python git tag source and path link), `commands.md` (CI and links), publish
      (registry push, Python release is the tag), work-loop (cross-repo tickets, per-repo commit
      pass, push), agents-doctor template (visibility line, skills row), catalog, adopting.md.
- [x] code-rules `cross-repo-link` warning (`src/rules/links.ts`, 5 tests, `docs/rules.md`).
- [x] text-geometry: `.yarnrc.yml` `npmScopes` block, `cross-repo` linked, AGENTS.md rows.
- [x] Tickets: football-scans `261107-repo-cross-repo-policy`, tecmo `261107-cross-repo-policy`,
      data-labelling-skill `261107-skills-cross-repo-policy`.

## Findings (verified 2026-11-07)

- Yarn 4 `yarn link <path>` writes `portal:<absolute path>` into root `resolutions` and keeps
  the range; `yarn unlink <name>` takes it out; `yarn unlink --all` would also drop the standing
  vibes-repo links. `-r` writes relative paths.
- The user-level `~/.yarnrc.yml` already holds a GitHub Packages token under `npmRegistries`;
  `yarn npm whoami --scope heygrady` answers `heygrady` from text-geometry with the new block,
  and `yarn install` is unchanged by it.
- GitHub docs: first publish is private; a package linked by `repository` inherits the repo's
  access; classic tokens only; a token is needed even for public packages. Whether `access` in
  `publishConfig` changes anything is not documented (hexagonoids, a public repo, marks most
  packages `restricted`).
- uv 0.13.7 has no link command; `uv.toml` refuses `[sources]`; `uv pip install -e` is undone by
  the next `uv run`. The editable path source is the link. A git source with `tag =
  "pkg@0.1.0"` and `subdirectory` locks to the tag's commit and pulls `workspace = true`
  siblings from the same commit; the PEP 508 URL form fails on the second `@`; `uv add` has no
  subdirectory flag; a bare path in `git =` is refused, `file:///...` works; `ssh://git@github.com/...`
  is accepted.

## Log

- 2026-11-07: done. The guard started as a code-rules error; on the owner's refinement it is a
  warning that lists links. Closed (completed).
