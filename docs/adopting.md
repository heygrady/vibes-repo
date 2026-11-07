# Adopting vibes-repo

How a repo becomes a customer. vibes-repo lives at `~/projects/vibes-repo`.

## 1. Link the skills

From the repo root:

```sh
mkdir -p .agents/skills
for s in work-loop commit-everything board-upkeep code-organization split-file toolchain \
  package-doctor package-create test-doctor test-tiers publish; do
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
| `~/projects/stock-vibes`            | —          | GitHub mode (two humans)         | its docs seeded the standard; rebase later  |
