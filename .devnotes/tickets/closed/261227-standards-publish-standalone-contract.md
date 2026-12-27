---
title: Decouple @heygrady/publish standalone contract from @heygrady/flow hot-branch ceremony
status: closed
track: standards
created: 2026-12-27
updated: 2026-12-27
---

**Diagnosis:** Hidden domain — generic publishing & release orchestration was swallowed by
`@heygrady/flow`'s multi-agent hot-branch ceremony
([project 11](../../projects/11-publish-alignment/README.md)).

Because `vibes-repo` and `stock-vibes` were the first customers, the `publish` skill and
`@heygrady/publish` messages/docs frequently assume `@heygrady/flow`, a shared hot PR branch,
`.devnotes/log/` ceremony lines (`BRANCH OPEN`, `RELEASE CEREMONY`, `HOLD`), and full `vibes.json`
environment/storage declarations. Standalone repos (`hexagonoids`, `neat-js`, future public OSS
repos) should be able to adopt `@heygrady/publish` (and optionally `@heygrady/git-hooks` for
commit-msg validation) with standard feature branches and PRs—zero `vibes-flow` required.

Owner (2026-12-27): "Right. This was the first customer but it's not the only customer. This is
another domain review issue. These are what I call hidden domains because that one usecase
swallowed those part of the domain contract that shold be generic and reusable for other purposes
as well."

## Done when

- [ ] Audit `@heygrady/publish` code, CLI help, error messages, and `packages/publish/docs/` to
  remove hard assumptions about `vibes-flow`, `.devnotes/` log lines, or shared hot branches.
- [ ] Verify `@heygrady/publish` works cleanly in a repo with a minimal `vibes.json` (or `publish`
  config) and no `@heygrady/flow` installed: `status`, `version`, `verify`, `release`, `ci`.
- [ ] Verify `@heygrady/publish`'s Conventional Commits validator (`messageProblems`) can be wired
  into a standard `.vite-hooks/commit-msg` (or standalone CLI subcommand like `vibes-publish
  check-commit` / `vibes-hooks commit-msg`) without pulling in the rest of `vibes-flow`.
- [ ] Split/clarify the `publish` skill so the standalone path (standard branch -> PR -> merge ->
  `vibes-publish ci`) is first-class, and multi-agent ceremony (`vibes-flow ceremony` / `land`) is
  clearly documented as an optional layer on top.
- [ ] Add a concise "Adopting `vibes-publish` standalone" guide (tested against a minimal fixture
  repo with no `vibes-flow`).

## Log

- 2026-12-27: Filed from [project 11](../../projects/11-publish-alignment/README.md).
- 2026-12-27: Added `vibes-publish check-commit <file>` (`commands/check-commit.ts`) so standalone
  repos can wire `.vite-hooks/commit-msg` directly to `@heygrady/publish` without `@heygrady/flow`,
  `@heygrady/git-hooks`, or `@commitlint/*`. Wrote `packages/publish/docs/standalone.md` and updated
  `skills/publish/SKILL.md` so standalone `ciMode: "auto"` is first-class. Closed (completed).
