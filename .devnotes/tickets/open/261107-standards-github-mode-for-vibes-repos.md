---
title: GitHub mode for vibes-repo and vibes-model
status: open
track: standards
created: 2026-11-07
updated: 2026-11-07
---

Owner (2026-11-07): vibes-repo and vibes-model "have private github remotes now. They probably
need pr ceremony just because they have different, distributed customers and hotlinking all of
them is not ideal."

Today both run the hot branch on `main` and push it as a backup (vibes-repo `AGENTS.md`: "Pushed
to GitHub as a private backup (no PRs or issues)"; vibes-model the same). Every customer
hotlinks the skills through `../vibes-repo` and `../vibes-model`, so a change on `main` reaches
every customer at once, mid-task.

Subject: move both repos to GitHub mode (`skills/work-loop/references/github-mode.md`): changes
reach `main` through PRs, and customers pin a version (a tag or a published package) instead of
hotlinking `main`. Questions this ticket decides:

- How a customer pins the skills, not only the packages: a tagged checkout or worktree of
  vibes-repo per version, a release of the skills folder, or a submodule. The packages already
  publish to GitHub Packages (`.github/workflows/publish.yml`).
- What gets a version and when (the `publish` skill's changesets per package; the skills have
  none today).
- CI on PRs (vibes-repo has only `publish.yml`; vibes-model none), the PR template, and the
  `main` ruleset (a human's step, gh-repo skill, Settings by mode).
- The `AGENTS.md` line and `vibes.json` `publish.prs: true` in each repo. Not changed yet: this
  ticket decides it.

Prior art: stock-vibes runs GitHub mode, and its worktree `~/projects/stock-vibes.vibes-adoption`
(branch `chore/vibes-adoption`) demonstrates the publishing workflow (pinned tools from GitHub
Packages, CI green on its draft PR). Full publishing will probably need token steps from the
owner (a classic token with `write:packages` was missing in the first publish; see
[261107-standards-publish-tools](261107-standards-publish-tools.md)).

## Done when

- [ ] A decision, in the owner's words, on PR ceremony and pinning for vibes-repo and vibes-model.
- [ ] Each repo's `AGENTS.md` and `vibes.json` say its mode (agents-doctor pass).
- [ ] Customers pin a version of the skills and tools, or the ticket records why they still link.

## Log

- 2026-11-07: filed from the owner's direction. First trial of the ceremony: the disk-upkeep
  skill revision landed as a PR from a worktree (branch `docs/disk-upkeep-first-use`); notes
  below.
