---
repo: stock-vibes
skills: [work-loop, cross-repo, publish, toolchain, agents-doctor]
agent: claude-opus-5-5 (low), working agent
date: 2026-11-07
---

Adopting stock-vibes (first GitHub-mode, two-human customer) on a worktree branch.

## Friction

- `docs/adopting.md` 1a links the tools on `main`, but a GitHub-mode repo cannot (CI cannot
  resolve a portal) and vibes-repo's tools are unpublished (private, 0.0.0, no `publishConfig`).
  The adoption can only live on a branch until they publish. Now said in adopting.md; the
  publish itself is ticketed.
- Absolute links (`ln -s ~/projects/...`, `yarn link` without `-r`) only work under
  `/Users/heygrady`: a collaborator's machine cannot resolve them. Switched adopting.md to
  relative links.

## Wrong or out of date

- `vibes-hooks install` in a linked worktree wrote `core.hooksPath` to the shared `.git/config`,
  repointing the main checkout (someone else's branch) at hooks it does not have. Fixed
  (`--worktree`), with tests.
- code-rules `root-scripts` failed `release:destinations`, the script the publish skill and
  sharing.md prescribe. Fixed.
- `packages/publish/docs/release.md` had a corrupted sentence ("if we're integ## ...") and
  changesets/action v1 input names; v2.1.2 takes `version-script`, `publish-script`,
  `commit-message`, `pr-title`. Fixed.
- The catalog lists `disk-upkeep` as core but adopting.md's link loop left it out. Fixed.

## Suggested polish

- A repo that had other hooks (`vp config --hooks` in `postinstall`) silently takes
  `core.hooksPath` back on the next `yarn`; adopting.md now says to drop that script first. A
  pkg-doctor warning for a `core.hooksPath` other than `.githooks` would catch it.
- git-hooks has no commit-msg hook; stock-vibes keeps commitlint in a hand-written
  `.githooks/commit-msg`. Worth an optional built-in for GitHub-mode repos, where humans commit
  by hand and versions come from the messages.
