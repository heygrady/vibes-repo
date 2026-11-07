---
repo: football-scans
skills: [commit-everything]
agent: claude-haiku-5-5 (default effort), commit pass
date: 2026-11-06
---

Commit the whole football-scans tree after the publish adoption, then push with tags.

## Helped

- The happy path was enough: format, check, test, group by package, commit, look once more. Tree ended clean in one pass.
- The "Committed-by" trailer template made the attribution line trivial to write.

## Friction

- The skill says to group by workspace, but the changesets live under `.changeset/python/<package>.md` while the root `corpus.md`, `config.json` and `README.md` sit beside them. I had to decide the scope for each file by hand (per-package `chore(<pkg>)`, root under `chore(repo)`). A line saying where changeset files scope would save that.
- The hooks printed the check and test summary on every commit, so the tree needed no extra `yarn check` between commits; the skill's "run check, then commit" order is fine but the hook output made the first full check look redundant. Not a real problem.
- `yarn check` exits 0 with 14 code-rules and 9 pkg-doctor warnings. The skill's "red work gets committed" rule covered this, but it is unclear whether warnings count as "red". I treated them as not red.

## Wrong or out of date

- `commit-everything` step 5 lists the commit types but not `chore` scopes for changesets; the post-commit hook's `chore(<folder>): update changeset` convention is not mentioned in the skill. The task brief said it is expected, so I did not add any extra changeset commits.
- Nothing else found in the skill text that disagreed with the repo.

## Suggested polish

- In step 4, add: "Changeset files under `.changeset/python/<package>.md` take that package's scope; root `.changeset/*.md` take `repo`."
- In step 3, state whether pkg-doctor and code-rules warnings count as red.

## Addressed

- 2026-11-06: commit-everything step 4 names the scope for kept changesets: `chore(<folder>)`.
