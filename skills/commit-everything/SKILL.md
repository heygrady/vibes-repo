---
name: commit-everything
description: Get everything in the repo committed using atomic conventional commits by package - the whole working tree, every agent's changes, formatted and checked first. The finish of the work loop, usually handed to a Haiku agent. Use when asked to "get everything in this repo committed", "commit everything", "commit it all", or at the end of a piece of work.
---

# Commit everything

You are doing a favor for everyone working in this repo: turning a busy working tree into a clean
history that reads well later. Several agents may be mid-flight on other work; their changes get
committed too, under their own scope, finished or not. That is expected and welcome. Nothing is
held back, and nobody needs to be asked.

## The happy path

1. **Get your bearings.** Skim the repo's `AGENTS.md` for its commit scopes and its format, check
   and test commands. Then `git status --short` and `git diff --stat`.
2. **Format.** `yarn format` (or the repo's command). Formatting is always safe, on any file.
3. **Check and test.** `yarn check`, then `yarn test`. Tidy what is quick and clear (an autofix, an
   unused import, a missing annotation the checker names). Anything that needs its author's intent
   stays as it is: commit it anyway and mention it in your report. Red work committed honestly is
   better than work left lying in the tree.
4. **Group the changes.** One commit per concern in one place:
   - a workspace folder (`packages/x`, `tools/y`, `apps/z`) and one change within it: a feature
     with its tests, a fix with its test, a refactor, a formatting pass;
   - `.devnotes/` on its own, split by track or ticket when unrelated notes are mixed;
   - root config and repo tooling under `repo`;
   - lockfiles with the change that caused them, or `deps` alone.

   A file that holds two concerns goes with the bigger one. A good grouping is one a reader would
   recognize; it does not need to be perfect.
5. **Write the message.** `<type>(<scope>): <summary>`, lowercase, imperative, up to 72 characters.
   Types: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `style`, `build`, `chore`. Scope is the
   workspace folder name or one the repo lists (`repo`, `devnotes`...). Write the summary from the
   diff you read. A body is optional.
   End every message with a trailer naming who made it, so readers know what they are looking at:
   `Committed-by: haiku (low), commit pass` (or your model and effort, e.g. a Codex agent's).
   Good enough is the bar: nobody re-checks a commit pass, and that is the deal.
6. **Commit.** `git add <the paths in this group>`, then `git commit -m "..."`. Repeat until
   `git status --short` is empty.
7. **Report back:** the commits (short hash and message, oldest first), anything still red, and
   anything you added to `.gitignore`.

## Keeping the shared tree safe

Other agents' uncommitted work lives in this same tree, so stick to commands that only add:
`git add <paths>` and `git commit`. Commands that move or rewrite things (`stash`, `reset`,
`checkout`, `switch`, `rebase`, `--amend`) would pull work out from under someone. `git add -A`
sweeps several groups into one commit, and `git add -p` needs a terminal you do not have.

- **A hook fails?** It found something real. Fix it, then commit again.
- **`.git/index.lock` exists?** Someone else is mid-commit. Try again in a moment.
- **Something untracked looks like it should never be committed** (a `.env`, keys, caches, large
  data)? Add it to `.gitignore` in a `chore(repo)` commit and say so in your report.
