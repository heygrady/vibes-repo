---
name: repo-create
description: Start a brand-new vibes-style repo from the text-geometry template - one command (repo-doctor new-repo) copies it with git archive, renames the root and the @scope, keeps the example workspaces you choose, resets the devnotes, changesets and versions and runs git init; then the judgment steps - make the kept examples real, fill AGENTS.md, install, hooks, check, the first commit, the Customers row. Use when the owner wants a new repo, "bootstrap a fresh vibes-repo based repo", "start a repo from the template". An existing repo adopts the standard instead ([references/adopting.md](references/adopting.md), steps 1-4).
---

# Create a repo

New repos start from **text-geometry** (`~/projects/_fun/text-geometry`), the template
vibes-repo owns: skill links, `AGENTS.md`/`CLAUDE.md`, the shared packages linked, hooks,
changesets, test tiers, devnotes, and six example workspaces, one of each kind. A repo that
already exists does not start over: it adopts the standard
([references/adopting.md](references/adopting.md), steps 1-4).

## The command

From vibes-repo (or any repo that has repo-doctor; in one that has only pkg-doctor,
`yarn pkg-doctor new-repo` runs the same command until it adds `@heygrady/repo-doctor`):

```sh
yarn repo-doctor new-repo ~/projects/<new> --name <new> --keep ts,py [--remote <url>] [--dry-run]
```

- `--keep` takes the examples to keep: `ts`, `py` (libraries), `astro`, `api` (apps), `cli-ts`,
  `cli-py` (tools), or `none`; default all. A kept app or tool keeps the library it uses.
- `--remote` adds `origin` and writes the backup line in `AGENTS.md`; leave it out for none.
- `--dry-run` builds the repo in a temp folder, prints the report, and writes nothing.

It copies the template's tracked files at HEAD (`git archive`, so links stay links) and renames
`text-geometry` and the `@text-geometry/` scope. It deletes the dropped examples along with their
root registrations (uv members, dependencies and sources, root devDependencies, the scripts that
ran them, their ownership-map and commands rows). It empties the devnotes history, resets the
board and the repo track's Now, deletes changesets and CHANGELOGs, sets versions to `0.0.0`, and
runs `git init`. It refuses a folder that is not empty and never writes to the template. It
installs nothing.

The report lists the lines that still name a dropped example or a removed script
(`AGENTS.md:75, README.md:36`). Those are yours to fix.

## Then, in the new repo

1. **Install.** `yarn && uv sync && yarn vibes-hooks install`.
2. **Make the kept examples real.** Rename each to its domain (`git mv packages/example-ts
   packages/<domain>`, then the manifest name, imports, uv registration), replace the code,
   docs and tests, and rewrite its ownership-map row. Need a kind you dropped? Use
   `yarn pkg-doctor new` (the `package-create` skill), not a copy.
3. **AGENTS.md** (the `agents-doctor` skill has the policy):
   - fill the **To fill** lines: what the repo is (also README's first paragraph), its own rules
     and stop-list additions;
   - check the backup line (a remote to push to, or none);
   - fix the listed lines: commands rows, the focused-test examples, the Toolchain notes for
     dropped apps;
   - name the tracks in `.devnotes/` for the repo's own work;
   - point the humans at the operator's primer: the template's "Humans running a session" line
     (agents-doctor `references/template.md`), by its GitHub URL, which works on any machine with
     access to vibes-repo. What is true only here (extra stop items, shared data, the other
     humans) goes in a short `docs/operating.md`, linked from that line; nothing more.
   - **`vibes.json`**: set `kind` (it starts as `library`), `visibility` (private unless the
     owner says public), `publish`, and the environments the repo supports (toolchain
     `references/vibes-config.md`).
4. **Green.** `yarn fmt && yarn check && yarn test`. The fmt is expected: renames shift markdown
   table widths.
5. **First commit**, the whole tree: `chore(repo): start from text-geometry`. It cannot be atomic
   by package (nothing is committed yet), so it is the one exception. A fresh repo has no tags; the
   first publish makes `0.1.0`.
6. **Secrets.** A repo with CI finishes with `yarn repo-doctor gh secrets` (dry run) then `--apply`
   once the repo is on GitHub: the Keychain secrets bin, the standard. Never paste secrets in the
   GitHub UI (`gh-repo` skill).
6a. **Protect `main`.** On GitHub, `yarn repo-doctor gh protect` (dry run) then `--apply`: the "main by
   PR only" ruleset, standard for every GitHub repo. The repo works on a feature-branch hot branch
   from the first commit on (`vibes-flow branch`), even if local-only; `main` moves only by merge
   (the pre-push guard refuses a push to it).
7. **Register it:** a row in vibes-repo's Customers list (repo, mode, date), committed in
   vibes-repo.

## Good to know

- The template moves on; repos started from it do not follow it. Pull a later change in by hand
  when it is worth it.
- The examples table (kind to folder) is in repo-doctor's `src/new-repo/examples.ts`. A new example
  in the template needs a row there.
- `--template <repo>` points at another template (tests use a fixture).
- A domain leaving an existing repo for a new one starts here too; the signals and the handover:
  `code-organization` [references/domains-to-repos.md](../code-organization/references/domains-to-repos.md).

## Diagnostics

If the repo's `AGENTS.md` says `Diagnostics: on`, end with the diagnostic turn
([work-loop/references/diagnostics.md](../work-loop/references/diagnostics.md)).
