---
repo: football-scans
skills: [work-loop, code-organization, package-create, toolchain, test-doctor]
agent: claude-opus-5-5 (low), working agent
date: 2026-11-06
---

Built `packages/publish` (vibes-publish: kept changesets from conventional commits, version and
release steps), the `publish` skill, adopted in vibes-repo and football-scans.

## Helped

- `pkg-doctor new ts` gave a correct skeleton in one call; `yarn check` caught the missing
  ownership-map row right away.
- git-hooks' existing `commitOnly` + env-guard pattern made the follow-up commit design obvious.
- toolchain's Tests/Docs mirroring made it clear where tests and docs go.

## Friction

- pkg-doctor's `node-internal-dep` rule (internal deps must be `workspace:*`) conflicts with
  packages that are portal-linked into customers, where `workspace:*` cannot resolve. I avoided
  depending on pkg-doctor (own small manifest reader) and made git-hooks -> publish an optional
  peer with a dynamic import. The standard says nothing about deps between shared packages.
- `git commit --only` refuses untracked paths; needed `git add --intent-to-add` first. git-hooks
  never hits this (it only commits staged files), but a future follow-up pass will.
- The owner's vocabulary (version / release / publish) arrived mid-build; I renamed the package
  from `release` to `publish`.

## Wrong or out of date

- package-create step 5: "Declare the workspaces it imports as dependencies (... or
  `"workspace:*"`)" does not say what to do for packages shared by `yarn link --private`.

## Suggested polish

- code-organization or toolchain (Sharing across repos): "A shared package used through
  `yarn link` depends on other shared packages only as optional peers, or not at all; portal
  links cannot resolve `workspace:*`." And let pkg-doctor accept `peerDependencies` for that case.

## Addressed

- 2026-11-06: ticketed as [261106-standards-shared-package-deps](../tickets/open/261106-standards-shared-package-deps.md); the optional-peer workaround stays until it is decided.
