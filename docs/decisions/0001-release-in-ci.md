# 0001: Release in CI: a version PR on `main`, landed by `vibes-flow land`

- Status: decided (heygrady, 2026-11-09); the changesets half amended by
  [0003](0003-versions-from-git-history.md); the version PR superseded by
  [0004](0004-lean-ci-one-release-run.md) (the ceremony versions on its PR, one release run)
- Date: 2026-11-09
- Ticket: `261109-flow-ci-versioning`

The standard's record of a decision first written in a GitHub-mode data workbench as its ADR 0017 (which also
records its adoption of it).

## Context

The release ceremony versioned on the feature branch: `chore(version)` commits rode in the PR and
the ceremony tagged and pushed after the merge. None of the owner's other repos release that way;
they run the changesets pattern, a version PR that CI opens on `main`. Owner (2026-11-09): "can
versioning happen in CI like the others?", then the five steps (tone-studio's flow, in code):
normal PRs; `gh` merges a green PR; CI on `main` opens a version PR; `gh` merges it; finish on an
up-to-date `main`. "The exact same as a local agent babysitting the ceremony but all of it in
code instead."

## Decision

- **Nothing versions on the branch.** The release workflow (`release.yml`) runs
  `vibes-publish ci` on every push to `main`: pending bumps become one version PR,
  `chore/version-packages`; when it merges, the next run tags `<folder>@<version>` on the version
  commits, builds, publishes the TS libraries to GitHub Packages (Python is released by its tag,
  [0002](0002-cross-repo-link-and-pin.md)) and then pushes the tags.
- **The ceremony lands it in code.** `vibes-flow ceremony` pins links, checks and opens the PR;
  `vibes-flow land` waits for CI, merges (a merge commit), watches `release.yml`, merges the
  version PR with the owner's `gh`, watches the publish, and finishes on `main`.
- **GitHub settings:** "main by PR only" (no deletion, no force push, a PR with 0 approvals, no
  bypass actors), no required status check (the workflow's token opens the version PR, so its CI
  never runs), Actions may open PRs. Set by `repo-doctor gh protect`.

## Consequences

- Two PRs per release, the feature and its version PR; the bumps are their own reviewable diff.
- Tags are made on `main` after the merge, never on the version branch CI force-pushes.
- Publishing happens in the tagging job (a token's tag push starts no workflow); a failed
  publish leaves no tag and reruns cleanly.
- `main` has no server-side CI gate. Revisit with an App token
  (`261204-gh-app-token-ci-gate`, decided yes 2026-12-04), which will amend the settings line.
