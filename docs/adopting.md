# Adopting vibes-repo

How a repo becomes a customer. vibes-repo lives at `~/projects/vibes-repo`. A new repo starts
from the template (next section) and is on the standard from its first commit; an existing repo
follows steps 1-4.

## Start a new repo

New repos start from **text-geometry** (`~/projects/_fun/text-geometry`), the repo template
vibes-repo owns (owner, 2026-11-06: "You own text-geometry as your repo template"). It is
already on the standard: skill links, `AGENTS.md`/`CLAUDE.md`, the four shared packages linked,
hooks, changesets, test tiers, `Diagnostics: on`, devnotes, and four example workspaces (a TS
library, a Python library, an Astro app, a FastAPI app) that show a filled-in package of each kind.

```sh
mkdir ~/projects/<new> && cd ~/projects/<new>
git -C ~/projects/_fun/text-geometry archive HEAD | tar -x   # tracked files only, links kept
git init && yarn && uv sync && yarn vibes-hooks install
```

Then rename and reset, in one first commit (`chore(repo): start from text-geometry`):

- **Names:** `text-geometry` in the root `package.json` and `pyproject.toml` names, the
  `@text-geometry/` scope (workspace `package.json` and `deno.json` names, the app's dependency
  and imports), the first lines of `AGENTS.md` and `README.md`.
- **Examples:** keep the kinds you need and make them real (`git mv` to the domain's name, replace
  the code, docs and tests, update the ownership map and the root registrations: `deno.json`
  workspace, uv members, dependencies and sources), delete the rest. New packages come from
  `yarn pkg-doctor new` (`--dry-run` to preview).
- **History:** empty `.devnotes/tickets/*`, `log/` and `projects/`; reset `board.md` and the
  `repo` track's Now. Delete workspace `CHANGELOG.md` files and set versions to `0.0.0`; the
  first publish makes `0.1.0`. A fresh `git init` has no tags.
- **AGENTS.md:** say what the repo is, its backup (a remote to push to, or none), and any
  stop-list additions (step 2 below).
- `yarn check && yarn test`, then add a Customers row (step 4).

The template changes over time; repos started from it do not follow it. Pull a later change in
by hand when it is worth it.

## 1. Link the skills

From the repo root:

```sh
mkdir -p .agents/skills
for s in work-loop commit-everything board-upkeep code-organization split-file toolchain \
  package-doctor package-create test-doctor test-tiers publish cli-feature; do
  ln -s ~/projects/vibes-repo/skills/$s .agents/skills/$s
done
[ -e .claude/skills ] || { mkdir -p .claude && ln -s ../.agents/skills .claude/skills; }
```

`AGENTS.md` and `.agents/skills/` are the shared conventions most coding agents read; `CLAUDE.md`
(`@AGENTS.md`) and `.claude/skills` point Claude Code at the same files. Claude Code is the
mainline; other agents (Codex, agy) use these files as they are, with no adapters.
Repo-only skills sit next to the links as real folders. Commit the links: worktrees and other
clones get them, and on a machine without vibes-repo they dangle harmlessly. A change to a skill
in vibes-repo reaches every customer at once (this is the skills version of `yarn link`).

## 1a. Link the packages

```sh
for p in code-rules pkg-doctor git-hooks publish; do
  yarn link --private ~/projects/vibes-repo/packages/$p   # then "@heygrady/<p>": "*" in devDependencies
done
yarn vibes-hooks install
```

Link every package you use **and the ones it depends on**: `git-hooks` depends on `publish`, so
linking `git-hooks` alone fails with `Workspace not found (@heygrady/publish@workspace:*)`. The
linked package's own `workspace:*` dependency resolves through your `resolutions` entry for the
other package, so each needs both its `portal:` resolution (`yarn link` writes it) and a `"*"`
devDependency. `code-rules` and `pkg-doctor` stand alone; `git-hooks` needs `publish`. Python
packages, when one is shared, use a uv path source (toolchain skill, Sharing across repos).

Versions (opt in): copy `.changeset/config.json` and `.changeset/README.md` from vibes-repo,
then `yarn vibes-publish changeset` once to write the changesets for the commits so far. From
then on post-commit keeps them (toolchain skill, Versions; `publish` skill).

## 2. Shape AGENTS.md

`CLAUDE.md` is one line, `@AGENTS.md`. `AGENTS.md` is an index plus what is specific to this repo,
not a copy of the skills:

- **What the repo is**, in two lines.
- **Start here:** the `work-loop` skill, `.devnotes/board.md`, anything the repo must read first.
- **How we work here:** mode (the hot branch, `main` by default; GitHub mode if opted in), backup (`git push` after
  committing, or none), commit scopes beyond workspace folders, stop-list additions (a shared GPU
  protocol, read-only data, cost limits).
- **Packages:** the ownership map (code-organization skill), or a link to `docs/code-organization.md`.
- **Layout and toolchain:** only where the repo differs from the toolchain skill.
- **Commands** and **Rules** that are this repo's own.

## 3. Devnotes

`.devnotes/` per `skills/work-loop/references/devnotes.md`. An existing system can stay as it is;
its `README.md` wins where it differs.

## 4. Register

Add a row below and a log line in vibes-repo.

## Customers

| Repo                                | Since      | Mode                             | Notes                                       |
| ----------------------------------- | ---------- | -------------------------------- | ------------------------------------------- |
| `~/projects/_fun/football-scans`    | 2026-11-06 | hot branch `main`, many agents; push backup | first customer                              |
| `~/projects/_fun/text-geometry`    | 2026-11-06 | hot branch `main`; no remote     | the repo template; first practice publish   |
| `~/projects/stock-vibes`            | —          | GitHub mode (two humans)         | its docs seeded the standard; rebase later  |
