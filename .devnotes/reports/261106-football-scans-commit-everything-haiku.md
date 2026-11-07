# commit-everything pass (football-scans), 2026-11-06

- Helped: the happy path and the edges section were clear; the Committed-by trailer format was easy to follow.
- Friction: the skill says "group by file" but does not say how to stage per package without `git add -A` across
  packages. I staged two packages in one `git add`, and the first commit swept in the second package's files, so
  `801e7e9` (docs(corpus-units)) also carries keyed-sources test moves. The skill forbids reset/amend, so I did not
  fix it. Suggest: one `git add <paths>` and one `git commit` per package, checking `git diff --cached --stat` before each.
- Friction: rename detection changed between `git status` and the staged view, so pairs showed up differently; the
  skill could say to read the staged stat, not the status letters.
- Hooks: check and tests green (0 code-rules errors, 14 warnings; pkg-doctor 0 errors, 6 warnings).
- Not done: `git push origin main --follow-tags` was requested by the caller and is left to them.

## Addressed

- 2026-11-06: the mixed commit (801e7e9) stays as it is and was pushed. commit-everything's edges now say a wrongly grouped commit is reported and the pass carries on, push included.
