# 0003: Versions from git history; vibes-publish, not changesets

- Status: decided (heygrady, 2026-12-04); amends [0001](0001-release-in-ci.md) (kept changesets
  no longer ride the feature PR)
- Date: 2026-12-04
- Ticket: `261204-publish-history-only-versioning`; follow-up `261204-publish-language-adapters`

## Context

`vibes-publish` versions every package from conventional commits since its
`<folder>@<version>` tag (policy: `packages/publish/docs/policy.md`), Node and uv alike, and was
built to stay compatible with changesets: a post-commit hook commits one kept changeset per
package (`chore(<folder>): update changeset`), uv members' files sit in `.changeset/python/` so
`changeset version` would not fail on them, and `.changeset/config.json` is the opt-in. The git
practices review (`.devnotes/projects/08-git-practices`) found that no repo installs
`@changesets/cli` or `changesets/action`, every release workflow runs `vibes-publish ci`, and
`planVersions` recomputes each bump from git, so the kept files are never read. The kept-file
commits are ~30-50% of feature-branch commits in vibes-package and a model-hosting repo and re-run the
pre-commit gate during a commit pass; changesets' `fixed`, `linked`, `ignore` and pre mode are
silently ignored.

The owner asked whether to stop using changesets for a custom tool that borrows its workflow, and
to leave room for other workspaces ("Rust workspaces would integrate seamlessly with this
yarn/uv rigging"). Owner (2026-12-04): "Sure, file those tickets", and plan item 5 decided yes.

## Decision

- **vibes-publish is the release engine.** Git history is the only input for a bump: no kept
  changeset files, no post-commit changeset commits. The version-PR workflow (0001) stays.
- **Hand-written overrides stay, in the changesets file format** (frontmatter bump and summary),
  in one flat `.changeset/` folder for every language: going to 1.0.0, forcing a bump, release
  notes. The folder belongs to vibes-publish, not the changesets CLI.
- **The opt-in moves to `vibes.json` `publish`.** A leftover changesets config with fields we do
  not support warns.
- **The pending plan shows on the PR** (`vibes-publish status` in its body or the CI summary), in
  place of the kept files in the diff.
- **One tag per package, `<folder>@<version>`**, the same for every language.
- **Languages are adapters** (follow-up ticket): node and uv first, a Cargo spike to prove the
  seam. Not a fork of changesets.

## Consequences

- One commit per commit; the gate runs once per commit pass.
- Every input to a version is a commit, so the commit parser must be strict and shared (one
  Conventional Commits parser, the commit-msg hook on): a misparsed commit silently loses its
  bump.
- The changesets CLI and `changesets/action` no longer work on these repos; nothing uses them.
- Prerelease versions stay unsupported until a package needs them.
- Revisit if a repo needs per-PR hand-curated release notes as the norm rather than the
  exception.
