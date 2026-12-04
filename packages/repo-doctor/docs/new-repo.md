# new-repo: a new repo from the template

`createRepo(options)` (`src/new-repo/create.ts`) makes a new repo from a local checkout of the
template; `repo-doctor new-repo` is the command ([run.md](run.md);
`pkg-doctor new-repo` is its alias for one release). The
`repo-create` skill covers the steps that need judgment afterwards.

The command first gets the template (`src/new-repo/source.ts`): `--template` is a local
checkout (read as it is), a git URL, or `owner/repo` on GitHub; the default is
`heygrady/vibes-repo-example`. A URL or `owner/repo` is cloned shallow into a temp folder, removed
when the command ends, so a new machine needs access to the repo (`gh auth setup-git`) and no
checkout of it. A failed clone says so and names `--template <local checkout>`. A path that
exists wins over `owner/repo`.

In order:

1. **Refuse** a name that is not kebab-case, a template that is not a git repo, a target that is
   not empty, and a target inside the template (links resolved, so `/var` and `/private/var`
   count as one).
2. **Copy** (`copy.ts`): `git archive HEAD` of the template, extracted with `tar`. That means
   tracked files only, links kept as links, and the template is only read.
3. **Drop** (`prune.ts`) the examples not kept (`examples.ts` maps each kind to its folder). A
   kept app or tool keeps the library it uses. `--keep none` keeps no example: a repo whose
   workspaces come later, its emptied root arrays written `[]` and its test scripts passing
   with no tests. For each dropped example it removes:
   - its folder;
   - its uv member, root dependency and source;
   - its root devDependency;
   - the root scripts that name it (`dev:py`);
   - the scripts no kept workspace can run (`build`, `dev:ts`, `check:workspaces`, `test:e2e`,
     whose fan-out would recurse with no declarer), with `dev`
     reduced to the one left and `concurrently` dropped once unused;
   - its `.yarnrc.yml` extension and Python dev dependency;
   - its rows in the AGENTS.md ownership map, its rows in the commands table (for removed
     scripts), and its lines in the README tree;
   - the AGENTS.md prose about a removed script: the bullet or clause naming it, a bold-led
     paragraph naming it whole (the operator's dev-server paragraph once no app has a dev
     server), and words that outlive it ("the app's check" once `check:workspaces` is gone).
4. **Rename** (`rename.ts`) the template's root name (from its `package.json`) in every text
   file, the `@<name>/` scope and the snake_case form included. Links and `.yarn/` are skipped.
5. **Reset** (`reset.ts`):
   - make sure the operator's drop folder is there: `.operator/README.md` (written when the
     template has none) and `/.operator/*`, `!/.operator/README.md` in `.gitignore`;
   - delete `.devnotes/` tickets, log and projects, the pending overrides in `.changeset/` (all but its README), and the workspace
     CHANGELOGs;
   - set every workspace's version to `0.0.0`;
   - reset the board's Now, Running and table rows, and the repo track's Now ("started from
     <template> @ <sha> on <date>");
   - replace AGENTS.md's intro and Rules with **To fill** lines and the backup line;
   - replace README's intro with a **To fill** line;
   - make `vibes.json` the new repo's: `kind` `library` (the template's is `template`),
     `publish.push` true only with `--remote`, `apps` only for kept apps (none left: no `app`
     environment either).
6. **Link sets**: a TS link the template carries whose same-checkout `workspace:` deps lack a
   portal (pkg-doctor linked without repo-doctor) is linked again through `link`, which adds the
   rest of the set ([links.md](links.md)); the report lists each `linked:` line.
7. **`git init -b main`**, plus `origin` given `--remote`. No commit, no installs.

The report gives the kept, added and dropped kinds, the count of renamed files, and the
`file:line` of each line that still names a dropped example (its folder, or what prose calls
it: `Astro` and `Playwright` for the app, `FastAPI` for the API, so a kept `yarn dev` row
describing the dropped Astro server is listed) or a removed `yarn <script>`.
`--dry-run` builds the repo in a temp folder, reports, and deletes it.

Tests: `tests/new-repo/create.test.ts`, on a fixture template (`tests/new-repo/template.ts`, a
miniature vibes-repo-example committed to a temp git repo, with the real one's app prose: the
`yarn check` and `yarn dev` rows, the operator's dev-server paragraph); `--keep none` through
the command in `tests/new-repo/command.test.ts`, which also clones the fixture from a `file://` URL;
the template source (owner/repo, URL, local path; a clone released; a failed clone naming access)
in `tests/new-repo/source.test.ts`. They never touch the real template.
