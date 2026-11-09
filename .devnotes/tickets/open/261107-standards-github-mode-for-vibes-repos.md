---
title: "Customers pin a version of vibes-repo's skills (mechanism open; needs research)"
status: open
track: standards
created: 2026-11-07
updated: 2026-11-09
---

**Diagnosis:** missing policy (a versioning and pinning model for the skills), **needs research**. The rest of this ticket's original question is decided and done: vibes-repo and vibes-model run GitHub mode (PRs to `main`, the shared hot PR branch, the release ceremony), and the tools are published and pinned from GitHub Packages. What is still open is the half the owner's trial notes named: "Customers still hotlink the main checkout, so the PR protects them only until it merges; pinning is the half that matters."

Question for the owner and for research (mechanism left open): how does a customer pin a version of the *skills* (the packages already publish): a tagged checkout or worktree of vibes-repo per version, a release of the `skills/` folder, or a submodule? What gets a version and when (the skills have none today), and what does a customer's `.agents/skills` link point at once they pin? The answer must apply to every customer without a per-repo workaround.

Original ask, kept (owner, 2026-11-07): vibes-repo and vibes-model "have private github remotes now. They probably need pr ceremony just because they have different, distributed customers and hotlinking all of them is not ideal."

## Done when

- [x] PR ceremony for vibes-repo and vibes-model (decided and running: PRs, shared hot PR branch, release ceremony).
- [x] The release job gates its own publish (`yarn check` and `yarn test` before publishing).
- [ ] Research: the options for pinning the skills, with what each costs a customer; the owner picks one (recorded in the owner's words in the log).
- [ ] The pin is documented in repo-create `references/adopting.md` and the cross-repo skill; customers get a pointer ticket (reach rule), not work in their trees.

## Log

- 2026-11-07: filed from the owner's direction. First trial of the ceremony: the disk-upkeep
  skill revision landed as a PR from a worktree (branch `docs/disk-upkeep-first-use`); notes
  below.
- 2026-11-07, trial PR notes (what was awkward):
  - The worktree needed `yarn` and `uv sync` before the commit hooks could run: `core.hooksPath`
    is the relative `.githooks`, so each worktree runs its own hooks against its own
    `node_modules`. `yarn vibes-hooks install` there was not needed.
  - Nothing gates the PR: vibes-repo has no CI on PRs (only `publish.yml`) and no PR template,
    and github-mode's "agents merge their own PRs once CI is green" conflicts with this trial's
    "the owner reviews". A review round is a choice github-mode says it does not make.
  - Devnotes on the branch are invisible to sessions on `main` until merge: the new ticket, the
    board row, the log line, and the deletion of the two folded diagnostics reports. Another
    session following "fold the reports that name the skill" would fold them again. Notes that
    only record (tickets, log) may belong straight on `main`, as github-mode allows.
  - Today's log and the board are append-hot on `main`; a branch that edits them risks merge
    conflicts if the PR sits (none at push time).
  - Customers still hotlink the main checkout, so the PR protects them only until it merges;
    pinning is the half that matters.
  - The worktree is removed after the push, so review fixes need it re-created
    (`git worktree add ../vibes-repo.disk-upkeep docs/disk-upkeep-first-use`).
- 2026-11-07 (owner, on the version PR and `GITHUB_TOKEN`): "work that final per merge step into
  the release ceremony as that's intended by changesets to be a reviewer in the loop. Fully
  automating the ceremony is nice if it's not bending over backwards for a hack." Decision: the
  "version packages" PR stays the review step, and merging it stays the release. A PR the action opens with `GITHUB_TOKEN` starts no CI (GitHub's rule), so the
  release job runs `yarn check` and `yarn test` itself before publishing: the gate that matters,
  with no extra secret. Optional, if CI on the version PR itself is wanted: the release job runs
  `gh workflow run ci.yml --ref changeset-release/main` (`workflow_dispatch` is the documented
  exception; `ci.yml` gains that trigger). A GitHub App token is the fix only if a family of
  repos needs it. Secrets today: vibes-repo none (publishes with `GITHUB_TOKEN`, pkg-doctor@0.2.0
  green), stock-vibes `HEYGRADY_TOKEN` (installs only), vibes-model none and no workflows.
- 2026-11-07 (owner, correction): "let the agent do it when it's time. They do the final
  versioning pr merge as part of the process. It's the agents job and uses local keys for that."
  The publish agent merges the version PR in the release ceremony with the local `gh` login; no
  CI secret and no human click. The publish skill's "agents merge the version PR only when a human
  says to release" holds: the owner calls the release, the agent runs it to the merge. The agent's
  merge step checks the release job's gate (`yarn check`, `yarn test`) or runs them locally first.
- 2026-11-09: reworked per the rubric review: retitled to the one open half (customers pinning the skills); mechanism left open for the owner; the PR-ceremony boxes are done.
- 2026-11-09, owner on Opus's comparison (B, a published skills package, recommended): "Yes. I think so. This is needed. The current skill linking probably isn't scalable. stock-vibes has external collaborators so they may not want to have to download all of these repos to get their machine set up properly. Probably decide if skills are individual packages or one overloaded package with all skills. Not sure how claude and codex recommend distributable skills be bundled and shipped." Next: research how Claude Code and Codex distribute skills (plugins, marketplaces, the skills CLI), then decide the bundling. The absolute-path skill links fix folds into this (the new link command repairs them), so no customer pointers for it now.
- 2026-11-09: owner approved ("go ahead"): one package for all of vibes-repo's skills (`@heygrady/vibes-repo-skills`, `skills/` as the package root), published to GitHub Packages (private, the same `@heygrady` registry as the tools; installed with Yarn like any `@heygrady` package), released by the same ceremony as the tools; `pin` writes relative `.agents/skills/*` links into `node_modules` (repairing the absolute-link drift), `pin --latest` / `links` behind / `link` as for tools. A Claude Code / Codex plugin from the same package comes later (its installer uses the npm client, so plugin users would need an `~/.npmrc` token for GitHub Packages; Yarn users need nothing new). vibes-model and vibes-package follow the same pattern. Research: Sonnet, scratchpad skill-distribution.md (Agent Skills spec, Claude Code plugins and marketplaces, Codex plugins, the skills CLI). Build queued after repo-doctor passes 0-2 (both touch pkg-doctor pin/link).
