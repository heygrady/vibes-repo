# Kept changesets and the changeset pass (`src/hook.ts`, `src/pending.ts`, `src/history.ts`, `src/changesets.ts`)

Owner (2026-11-06): "automatically maintains the changesets file ... so that the fix, feat,
breaking commits are reflected in the changesets file as they are made and the file summarizes
the commits per package since the last version bump."

## The kept changeset

One file per package, rewritten from git each time, never appended to:

- node package: `.changeset/<folder>.md`, a plain changeset (`changeset version`, `changeset
  status` and the changesets action read it);
- uv member: `.changeset/python/<folder>.md`, the same format. Changesets reads only the top
  level of `.changeset/`, so it never sees these and never fails on a name that has no
  `package.json`; our version step reads both.

```markdown
---
"block-store": minor
---

Commits to packages/block-store since block-store@0.1.0, kept by vibes-publish:

- fix(block-store): read replacement year from source.json (d440cda)
- feat(block-store): take whole-issue PDF kind and title from source.json (4a0b07e)
```

The frontmatter bump is the policy's (`docs/policy.md`), already adjusted for 0.x. Lines are the
bumping commits that touched the package folder since its last version, newest first. A
package with none has no file (an old one is removed).

## The last version (lerna's way)

1. the tag `<folder>@<version>` for the manifest's current version, when it exists;
2. else the last commit that changed the manifest's version (its value, not just its line: a
   key sort moves the line without changing anything);
3. else the start: every commit to the folder counts (the manifest's creation set the version).

## The trigger: a post-commit follow-up commit

`vibes-hooks post-commit` (git-hooks) calls `changesetPass(root, sha)` for the commit just made,
after its format commits, in repos that have `.changeset/config.json`:

1. Not a bumping commit (by its message): return. One `git log`, a few milliseconds.
2. For each package folder the commit touched: rewrite its kept changeset; if it changed, commit
   only that file, `git commit --only --no-verify`, as

   ```text
   chore(block-store): update changeset

   block-store minor from 3 commit(s) since the start; for 4a0b07e.

   Committed-by: vibes-publish (post-commit), changeset pass
   ```
3. `VIBES_PUBLISH_COMMIT` (set on its own commits) keeps it from running on itself; a `chore`
   commit would not bump anyway.

Why this trigger:

- **It sees the message.** pre-commit runs before the message exists; commit-msg runs after git
  has read the index, so a file staged there misses the commit, and `--no-verify` skips it.
- **No amend, no rewrite.** The hot branch never rewrites history; a follow-up commit is the
  only way to keep the file in git right after the commit, and the format pass already works so.
- **Atomic by package.** Its own commit per package, scoped by folder, beside the package's
  commit. Folding it into `style(<scope>): format` would mislabel it and would only happen when
  something was formatted.
- **Safe with many agents.** `--only` commits just that file and leaves everyone else's staged
  work alone; the file is derived from commits, so two agents writing it write the same thing.
  If the commit fails (a lock), the file stays written and the next commit pass takes it.
- **Catches up.** Nothing depends on the hook having run: `vibes-publish changeset` rewrites
  every kept file, and the version step recomputes from git anyway.

Hand-written changesets (any other `.md` in `.changeset/`) are never touched by the pass.
