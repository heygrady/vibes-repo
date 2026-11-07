---
title: Publish vibes-repo's own tools to GitHub Packages
status: open
track: standards
created: 2026-11-07
updated: 2026-11-07
---

GitHub-mode customers (stock-vibes first) pin vibes-repo's tools from GitHub Packages on `main`; a portal link to `../vibes-repo` does not resolve on a CI runner or on a machine without the clone (cross-repo skill). So publish code-rules, pkg-doctor, git-hooks (vibes-hooks), publish (vibes-publish) and vibes-config to GitHub Packages, private. Today they are all private `0.0.0` with no `publishConfig`. This blocks the stock-vibes merge: [261106-adoption-stock-vibes](261106-adoption-stock-vibes.md), and in stock-vibes `~/projects/stock-vibes.vibes-adoption/.devnotes/tickets/open/261107-repo-collaborator-access.md`.

Publishing is outward-facing, so it needs the owner's go-ahead, and the names need an answer.

Recommendation on names: keep the current `@heygrady/<name>` names (code-rules, pkg-doctor, vibes-hooks, vibes-publish, vibes-config). They are already account-scoped and every customer uses them; the `@heygrady/<repo>-<package>` rule would rename them all for no gain.

## Done when

- [ ] Owner decides: go-ahead to publish, and the names (keep `@heygrady/<name>` or follow `@heygrady/<repo>-<package>`).
- [ ] `publishConfig`, real versions and a changeset per package; first publish through `vibes-publish release`.
- [ ] Each package grants `heygrady/stock-vibes` Actions access (Read).
- [ ] stock-vibes pins the published versions (`pkg-doctor pin`) and its branch merges.

## Log

- 2026-11-07: filed from the stock-vibes adoption. Owner to decide: the publish go-ahead and the package names (recommendation above).
