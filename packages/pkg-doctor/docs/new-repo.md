# new-repo: a new repo from the template

`createRepo(options)` (`src/repo/create.ts`) makes a new repo from the template
(text-geometry by default); `pkg-doctor new-repo` is the command ([run.md](run.md)). The
`repo-create` skill covers the steps that need judgment afterwards.

In order:

1. **Refuse** a name that is not kebab-case, a template that is not a git repo, a target that is
   not empty, and a target inside the template (links resolved, so `/var` and `/private/var`
   count as one).
2. **Copy** (`copy.ts`): `git archive HEAD` of the template, extracted with `tar`. That means
   tracked files only, links kept as links, and the template is only read.
3. **Drop** (`prune.ts`) the examples not kept (`examples.ts` maps each kind to its folder). A
   kept app or tool keeps the library it uses. For each dropped example it removes:
   - its folder;
   - its uv member, root dependency and source;
   - its root devDependency;
   - the root scripts that name it (`dev:py`);
   - the scripts no kept workspace can run (`build`, `dev:ts`, `check:workspaces`, `test:e2e`,
     whose fan-out would recurse with no declarer), with `dev`
     reduced to the one left and `concurrently` dropped once unused;
   - its `.yarnrc.yml` extension and Python dev dependency;
   - its rows in the AGENTS.md ownership map, its rows in the commands table (for removed
     scripts), and its lines in the README tree.
4. **Rename** (`rename.ts`) the template's root name (from its `package.json`) in every text
   file, the `@<name>/` scope and the snake_case form included. Links and `.yarn/` are skipped.
5. **Reset** (`reset.ts`):
   - make sure the operator's drop folder is there: `.operator/README.md` (written when the
     template has none) and `/.operator/*`, `!/.operator/README.md` in `.gitignore`;
   - delete `.devnotes/` tickets, log and projects, the pending changesets, and the workspace
     CHANGELOGs;
   - set every workspace's version to `0.0.0`;
   - reset the board's Now, Running and table rows, and the repo track's Now ("started from
     <template> @ <sha> on <date>");
   - replace AGENTS.md's intro and Rules with **To fill** lines and the backup line;
   - replace README's intro with a **To fill** line;
   - make `vibes.json` the new repo's: `kind` `library` (the template's is `template`),
     `publish.push` true only with `--remote`, `apps` only for kept apps (none left: no `app`
     environment either).
6. **`git init -b main`**, plus `origin` given `--remote`. No commit, no installs.

The report gives the kept, added and dropped kinds, the count of renamed files, and the
`file:line` of each line that still names a dropped example or a removed `yarn <script>`.
`--dry-run` builds the repo in a temp folder, reports, and deletes it.

Tests: `tests/repo/create.test.ts`, on a fixture template (`tests/repo/template.ts`, a miniature
text-geometry committed to a temp git repo). They never touch the real template.
