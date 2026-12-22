---
title: "Actions minutes are used up: gate and release from the Mac until the quota resets"
status: open
track: standards
from: owner (2026-12-21, option 2)
labels: [ci, release]
created: 2026-12-21
updated: 2026-12-21
links:
  - 261206-workflow-ci-minutes-retally.md
---

## Why

December used 3,161 of 3,000 minutes (1,985 on December 4 to 6), so GitHub starts no job in any private
repo. The owner chose local runs over a paid budget. **Temporary: stop when Actions runs again**
(expected January 1).

## The procedure (owner's yes for each repo and PR; proved on vibes-repo PR #297)

1. Bring `main` into the branch, run the ceremony up to its red CI, then push one more commit whose subject
   ends in `[skip ci]`: a failed `check-test` run on the head could block the merge beside a green status.
2. In a fresh worktree of that head, run every step of `ci.yml`: immutable installs, build, fmt:check, lint,
   check, and all the tests, not only the changed ones.
3. Only if all pass: `gh api repos/<repo>/statuses/<sha> -f state=success -f context=check-test -f
   description="Local run ..."`, and a PR comment that says it was a local run.
4. `gh pr merge <n> --merge --match-head-commit <sha>`. Never `--admin`, never a ruleset edit.
5. From a detached checkout of the merged `main`: `GITHUB_REF_NAME=main yarn vibes-publish ci --dry-run`, read
   it, then without `--dry-run`, with `GH_TOKEN` from gh.

**npm packages need a token with `write:packages`.** gh's own token is always refused (gh-repo skill, token
table), and the Mac's `GITHUB_PACKAGES_TOKEN` has `read:packages` only. Python packages need just the tag.
If the npm step fails, its tags stay local and nothing is published: fix the token, then rerun with
`GITHUB_EVENT_NAME=workflow_dispatch` (a run by hand publishes even when nothing is newly tagged).

## Left

- [x] scheduler 0.29.0: merged, tagged, GitHub Release.
- [ ] skills 0.23.2: on `main` and tagged, but **not on GitHub Packages** (a small change to the google-drive
  skill); its tag reached GitHub too, cause not found (every
  worktree shares local tags, so any session's `--follow-tags` push could have sent it). Do not pin it yet. Run `release.yml` by hand after the
  reset, or step 5 by hand with a publishing token.
- [ ] The linux-only check is skipped meanwhile: watch the first real CI run after the reset.
