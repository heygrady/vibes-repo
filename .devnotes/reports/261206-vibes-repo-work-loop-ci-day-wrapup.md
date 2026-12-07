---
repo: vibes-repo (and the customers it landed in)
skills: [work-loop, delegate, gh-repo, commit-everything, repo-doctor]
agent: sonnet (low), housekeeping agent for the lean CI day
date: 2026-12-06
---

Friction collected from the lean CI upgrade round across the customer repos.

## Friction

- **Delegate cwd resets.** A background subagent's working folder resets between Bash calls, so
  "set cwd, then run bare `yarn vibes-flow ceremony`" ran in the wrong repo (once, in
  vibes-repo-example). Delegates must prefix `cd <repo> && `, which the owner's allow rule for the
  bare ceremony command does not match. Now: a line in the `delegate` skill's brief section. Still
  open: the bare-command memory and allow rule should accept the `cd <repo> && ` form (owner).
- **Classifier refused `cd <repo> && yarn vibes:upgrade`** twice ("Destructive or Unwanted
  Actions") though the same command ran bare in other repos; the owner ran it by hand. Not a skill
  gap; add an allow rule for the `cd <repo> && yarn vibes:upgrade` form (owner).
- **`! gh secret set NAME -R repo` saves an EMPTY secret** (the `!` prefix gives no stdin), and CI
  then fails "Invalid username or token". Now: the `gh-repo` skill's token table says to pipe from
  the keychain (service `vibes-ci`) or run `yarn repo-doctor gh secrets`.
- **commit-everything wrote `--plan > /tmp/...`**, against the scratchpad rule. Fixed: it now says
  a scratchpad path. The reported `--check` positional-plan example is not in the current text; its
  `--check` examples already use `--apply <plan> --check`.
- **A repo with `publish.push: false` never pushes in commit passes**, so a resumed ceremony
  re-read the old red CI run until a manual push. Fixed (fix/ceremony-red-ci-resume): the CI wait
  pushes an unpushed head once first; ticket closed,
  `.devnotes/tickets/closed/261206-workflow-ceremony-push-before-wait.md`.
- **`data-labelling-skill` is a symlink to vibes-model**, so repo lists show it twice. Repo lists
  (repo-doctor, board, cross-repo scans) should dedupe by realpath. Not yet fixed or ticketed.

## Suggested polish

Dedupe repo lists by realpath in repo-doctor; the allow-rule note above.
