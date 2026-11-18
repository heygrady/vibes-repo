# A whole-tree reformat

A formatter switch (deno fmt to vp fmt, a new `printWidth`) or a first format of a legacy tree
touches most files at once. It is a repo job (work-loop skill, The hot branch), and it differs
from a normal commit pass in four ways: no formatter runs in the hooks, the reformat is one
commit of its own, `git blame` is told to skip it, and the size baselines are re-recorded in the
same job. A commit pass briefed for a reformat follows this page instead of its happy path.

1. **Green first.** On a quiet tree, `yarn check` (and `code-rules`, `pkg-doctor` where the repo
   runs them by path) must pass before you start. Then nothing but the reformat can move the
   baselines, and step 5 records only what the formatter did.
2. **Commit everything else first** (a normal commit pass), so the reformat commit holds nothing
   but formatting.
3. **Reformat**: the formatter alone (`yarn vp fmt`, `uv run ruff format`), not `yarn fmt`,
   which also applies lint fixes. Read the diff stat for files that should not be there (data
   JSON, the linked skills, fixtures): fix the ignore patterns (`references/formatter-scope.md`, What vp
   fmt and vp lint reach), `git restore` those paths (on a quiet tree only the reformat touched
   them), and run it again. Lint fixes change code, not layout: they go in their own
   `refactor(<scope>)` commits per package after this one, never in the `style` commit.
4. **One commit**, hooks off so they neither reformat nor split it by scope:
   `VIBES_HOOKS=off git commit -am "style(repo): reformat with <formatter>"`. A `-am` is right
   here only because step 2 left the tree clean apart from the reformat.
5. **Rebaseline in the same job.** Wrapping grows files past their recorded `lines` and pushes
   some over 300 or 500; that is the formatter's doing, not new debt, and step 1 proved nothing
   else crept in. `code-rules baseline --init --force --ticket <the job's ticket>` (and
   `pkg-doctor baseline --init --force` if pkg-doctor counts anything the reformat moved), then
   `yarn check` green, then `chore(repo): rebaseline after the reformat`. Size baselines count
   lines on purpose (the number an editor shows); they are re-recorded once per reformat rather
   than counted in a format-stable unit.
6. **Tell blame**: add the reformat's full hash to `.git-blame-ignore-revs` at the root,

   ```text
   # Whole-tree reformats: git blame skips these (git config blame.ignoreRevsFile .git-blame-ignore-revs).

   # deno fmt -> vp fmt (oxfmt), 2026-11-07
   e4208a13f1e4da1845914232ee379433cfdf63d9
   ```

   run `git config blame.ignoreRevsFile .git-blame-ignore-revs` in the clone (GitHub reads the
   file on its own), and commit it as `chore(repo): ignore the reformat in blame`.
7. Log the job done with the commit hashes and the baseline numbers before and after.
