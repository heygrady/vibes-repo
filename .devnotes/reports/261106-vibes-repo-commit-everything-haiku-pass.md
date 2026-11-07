# Commit pass (vibes-repo), Haiku 5.5, default effort, 2026-11-06

## What helped
- The happy path was clear: format, check, test, group by package, commit, look again. Green on the first run here.
- Hooks wrote their own `chore(<pkg>): update changeset` commits, which made the tree tidy with no extra work.

## What got in the way
- **Shared index leaks across commits.** `git add <pkg>` does not clear files another agent already staged
  (here the code-rules fix and a ticket rename). `git commit` then takes the whole index, so commit 08e826f
  is labeled `fix(publish)` but also holds the code-rules fix and the ticket move. Rewriting it would move
  other agents' work, which the skill forbids, so it stays as is.
- The skill says "git add <paths>, then git commit" but does not say to check what is already staged.

## Suggested skill change
- Before each commit run `git diff --cached --stat`. If it shows files outside the group, commit with
  path limits: `git commit -m ... -- <paths>`. That commits only the named paths and leaves other staged
  files for their own commit.
