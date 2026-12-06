---
title: "Ceremony: push an unpushed head before waiting on CI"
status: open
track: workflow
created: 2026-12-06
updated: 2026-12-06
---

In a repo with `publish.push: false`, commit passes do not push. A resumed ceremony then waited on
(and re-read) the old red CI run until someone pushed by hand. The ceremony's wait step should
check for an unpushed head and push it (to the shared hot branch) before it waits, so the run it
watches is the one for the head it is landing.

## Done when

- [ ] `yarn vibes-flow ceremony` pushes an unpushed head before the CI wait, with a test.
- [ ] Documented in the work-loop `references/github-mode.md`.

From the report `.devnotes/reports/261206-vibes-repo-work-loop-ci-day-wrapup.md`.
