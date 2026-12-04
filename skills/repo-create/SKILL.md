---
name: repo-create
description: Start a brand-new vibes-style repo from the vibes-repo-example template (heygrady/vibes-repo-example on GitHub) - one command (repo-doctor new-repo) clones it and copies it with git archive, renames the root and the @scope, keeps the example workspaces you choose, resets the devnotes, overrides and versions and runs git init; then the judgment steps - make the kept examples real, fill AGENTS.md, install, hooks, check, the first commit, the Customers row. Use when the owner wants a new repo, "bootstrap a fresh vibes-repo based repo", "start a repo from the template". An existing repo adopts the standard instead ([references/adopting.md](references/adopting.md), steps 1-4).
---

# Create a repo

New repos start from **vibes-repo-example** ([heygrady/vibes-repo-example](https://github.com/heygrady/vibes-repo-example),
private), the template vibes-repo owns: skill links, `AGENTS.md`/`CLAUDE.md`, the shared packages linked, hooks,
versioning from git history, test tiers, devnotes, and six example workspaces, one of each kind. A repo that
already exists does not start over: it adopts the standard
([references/adopting.md](references/adopting.md), steps 1-4).

## The command

From any repo on the standard (each has `@heygrady/repo-doctor` from GitHub Packages; in one that
has only pkg-doctor, `yarn pkg-doctor new-repo` runs the same command until it adds repo-doctor).
No checkout of vibes-repo or the template is needed:

```sh
yarn repo-doctor new-repo ~/projects/<new> --name <new> --keep ts,py [--remote <url>] [--dry-run]
```

### With no repo yet (a fresh machine)

`yarn dlx` runs repo-doctor without a host repo. It reads only the user-level `~/.yarnrc.yml`, so
that file needs the `@heygrady` scope once (tested 2026-12-03):

1. GitHub: `gh auth login`, then `gh auth setup-git` (the template clone uses gh's credentials),
   and access to `heygrady/vibes-repo-example` and the `@heygrady` packages (an invite, accepted).
2. A classic token with `read:packages` in `GITHUB_PACKAGES_TOKEN` (fine-grained tokens do not
   work; the keychain recipe is in the `gh-repo` skill).
3. `~/.yarnrc.yml`:

   ```yaml
   npmRegistries:
     "https://npm.pkg.github.com/":
       npmAuthToken: "${GITHUB_PACKAGES_TOKEN:-}"
   npmScopes:
     heygrady:
       npmAlwaysAuth: true
       npmRegistryServer: "https://npm.pkg.github.com"
   # Yarn 4.19+ holds back versions under a day old (npmMinimalAgeGate 1440): without this,
   # dlx runs yesterday's repo-doctor (ADR 0012 exempts our own packages the same way).
   npmPreapprovedPackages:
     - "@heygrady/*"
   ```

4. `yarn dlx @heygrady/repo-doctor new-repo ~/projects/<new> --name <new> --keep ts,py`, with
   the flags below.

### Flags

- `--keep` takes the examples to keep: `ts`, `py` (libraries), `astro`, `api` (apps), `cli-ts`,
  `cli-py` (tools), or `none`; default all. A kept app or tool keeps the library it uses.
- `--remote` adds `origin` and writes the backup line in `AGENTS.md`; leave it out for none.
- `--dry-run` builds the repo in a temp folder, prints the report, and writes nothing.
- `--template` is where the template comes from: `owner/repo` on GitHub or a git URL (cloned
  shallow into a temp folder), or a local checkout (read as it is). The default is
  `heygrady/vibes-repo-example`, so no checkout of it is needed; cloning it takes access to the
  repo and `gh auth setup-git`. Pass a local checkout only to try a template change before it is
  pushed.

It copies the template's tracked files at HEAD (`git archive`, so links stay links) and renames
`vibes-repo-example` and the `@vibes-repo-example/` scope. It deletes the dropped examples along with their
root registrations (uv members, dependencies and sources, root devDependencies, the scripts that
ran them, their ownership-map and commands rows). It empties the devnotes history, resets the
board and the repo track's Now, deletes pending overrides and CHANGELOGs, sets versions to `0.0.0`, and
runs `git init`. It refuses a folder that is not empty and never writes to the template. It
installs nothing.

The report lists the lines that still name a dropped example or a removed script
(`AGENTS.md:75, README.md:36`). Those are yours to fix.

## Then, in the new repo

1. **Install.** `yarn up '@heygrady/*' && uv sync && yarn vibes-hooks install`. `yarn up`
   installs and brings the standard's tools to their latest releases: the template's lockfile can
   lag a release.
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
5. **First commit**, the whole tree: `chore(repo): start from vibes-repo-example`. It cannot be atomic
   by package (nothing is committed yet), so it is the one exception. A fresh repo has no tags; the
   first publish makes `0.1.0`.
6. **Secrets.** A repo with CI finishes with `yarn repo-doctor gh secrets` (dry run) then `--apply`
   once the repo is on GitHub: the Keychain secrets bin, the standard. Never paste secrets in the
   GitHub UI (`gh-repo` skill).
6a. **Put it on GitHub** (when it has a remote): `gh repo create <owner>/<name> --private --source .
   --remote origin --push` (or `git push -u origin main` to a repo made empty). That first push
   creates `main` there, the one push to it the pre-push guard allows, since a remote with no `main`
   has no PR route. An HTTP 400 on it is git's 1 MB chunked post: `git config http.postBuffer
   157286400` and push again.
   **Protect `main`** straight after. On GitHub, `yarn repo-doctor gh protect` (dry run) then `--apply`: the "main by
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
