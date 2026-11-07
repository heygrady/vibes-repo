---
name: commit-everything
description: Commit the whole working tree as atomic conventional commits scoped by package, including other agents' in-flight work, after formatting and fixing obvious lint. Mechanical, written as a checklist for a light agent (Haiku). Use at the finish of the work loop, or when the user says "commit everything", "commit it all" or "get everything committed".
---

# Commit everything

Goal: `git status` is clean, each commit is one concern in one package, and every message says
honestly what changed. Other agents share this tree: their work gets committed too, under its own
scope, whether or not it looks finished. Nothing is held out.

## Steps

1. **Read the rules.** The repo's `AGENTS.md`: commit scopes, format/check/test commands.
2. **Look.** `git status --short` and `git diff --stat`. Note untracked files.
3. **Format.** `yarn format` (or the repo's command). Always safe, on every file. Never undo it.
4. **Check and test.** `yarn check`, then `yarn test`.
   - Fix what is obvious and local: lint autofixes, an unused import, a missing type annotation
     the checker names.
   - Do not redesign code or change behavior to get green. If a failure needs the author's intent,
     leave it and list it in the report.
   - Commit either way. Red work is committed honestly, not held back.
5. **Group.** Each group becomes one commit:
   - one workspace folder (`packages/x`, `tools/y`, `apps/z`) and one concern within it: a feature
     with its tests, a fix with its test, a refactor, a formatting-only pass;
   - `.devnotes/` changes as their own commits, grouped by track or ticket when several are mixed;
   - root config and repo tooling: scope `repo`;
   - lockfile changes go with the package change that caused them, or `deps` on their own.
   One file holding two concerns: commit it with the concern that dominates and say so in the body.
6. **Message.** `<type>(<scope>): <summary>`: lowercase, imperative, at most 72 characters.
   - types: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `style`, `build`, `chore`;
   - scope: the workspace folder name, or one the repo's `AGENTS.md` lists (`repo`, `devnotes`...);
   - body (optional): why, and anything a reader should know ("tests still fail: ...").
   - Describe what the change does. Never claim it was tested or works if you did not see that.
7. **Commit each group.** `git add <paths>` then `git commit -m "..."`. Repeat until
   `git status --short` is empty.

## Never

- `git add -A` or `git add .` for a group (it sweeps in other groups); `git add -p` (interactive).
- `git stash`, `git reset`, `git checkout`, `git switch`, `git rebase`, `git commit --amend`: they
  rewrite or move other agents' work.
- `--no-verify`. A hook that fails is telling you something: fix it and commit again.
- Committing secrets or caches (`.env`, keys, `node_modules`, large data). If one is untracked and
  not ignored, add it to `.gitignore` in a `chore(repo)` commit instead, and report it.

If `.git/index.lock` exists, another agent is mid-commit: retry the command after a moment. Never
delete the lock.

## Report

The commits made (short hash and message, in order), anything still red and why, and any file
added to `.gitignore`.
