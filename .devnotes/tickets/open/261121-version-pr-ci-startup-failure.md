# Version PR's CI run fails at startup ("workflow file issue")

Track: repo (GitHub mode). Filed 2026-11-21 by the football-scans lead.

The CI run that `pull_request` triggers on the bot's version PR (`chore/version-packages`) fails in
about 20 s with no jobs: "This run likely failed because of a workflow file issue". Seen on #71 and
#73 (run 44940512798). It blocks nothing: CI is not a required check, `land` waits only on the
feature PR, and main's CI and Release runs pass. But it leaves a red X on every version PR, and
ci.yml's own comment says the version PR "never runs it", which is no longer true.

Plan: read the run's annotations (`gh api repos/heygrady/vibes-repo/actions/runs/<id>`). Then
either make CI skip the bot's branch (`if: github.head_ref != 'chore/version-packages'`) or fix
the cause, and correct the ci.yml comment.

Done when version PRs show no failed CI run.
