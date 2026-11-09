---
title: Publish vibes-repo's own tools to GitHub Packages
status: closed
track: standards
created: 2026-11-07
updated: 2026-11-09
---

GitHub-mode customers (stock-vibes first) pin vibes-repo's tools from GitHub Packages on `main`; a portal link to `../vibes-repo` does not resolve on a CI runner or on a machine without the clone (cross-repo skill). So publish code-rules, pkg-doctor, git-hooks (vibes-hooks), publish (vibes-publish) and vibes-config to GitHub Packages, private. Today they are all private `0.0.0` with no `publishConfig`. This blocks the stock-vibes merge: [261106-adoption-stock-vibes](../open/261106-adoption-stock-vibes.md), and in stock-vibes `~/projects/stock-vibes.vibes-adoption/.devnotes/tickets/open/261107-repo-collaborator-access.md`.

Publishing is outward-facing, so it needs the owner's go-ahead, and the names need an answer.

Recommendation on names: keep the current `@heygrady/<name>` names (code-rules, pkg-doctor, vibes-hooks, vibes-publish, vibes-config). They are already account-scoped and every customer uses them; the `@heygrady/<repo>-<package>` rule would rename them all for no gain.

## Done when

- [x] Owner decides: go-ahead to publish ("go ahead"); names kept as `@heygrady/<name>`.
- [x] `publishConfig`, built `dist`, 0.1.0 and a `<folder>@0.1.0` tag per package; first publish by `.github/workflows/publish.yml` with `GITHUB_TOKEN`.
- [x] ~~Each package grants `heygrady/stock-vibes` Actions access~~: replaced by the consumer's `HEYGRADY_TOKEN` repo secret (gh-repo skill), set by the owner.
- [ ] stock-vibes pins the published versions (done on its branch, CI green on draft PR #77) and its branch merges (when the owner says it is ready).

## Log

- 2026-11-07: published 0.1.0 of all five from Actions (the owner's Mac token is read-only); stock-vibes pinned them and its CI went green.

## Log

- 2026-11-07: filed from the stock-vibes adoption. Owner to decide: the publish go-ahead and the package names (recommendation above).
- 2026-11-09: Closed (cancelled): published 0.1.0 of all five tools and stock-vibes pinned them; the one box left, the stock-vibes merge on the owner's word, is [261106-adoption-stock-vibes](../open/261106-adoption-stock-vibes.md)'s last box.
