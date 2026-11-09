# Skills packages (`src/skills/`)

A skills package holds agent skills: each top-level folder is one skill with a `SKILL.md`, and
the `README.md` is the catalog, with one table row per skill giving its tier (`core` or
`optional`). vibes-repo's is `@heygrady/vibes-repo-skills`, and its package root is `skills/`.
It is published to GitHub Packages like the tools and released in the same ceremony (tag
`skills@<version>`).

## The workspace

- **Found by name.** The root `package.json` `workspaces` names `skills` by plain path.
  repo-doctor's `findWorkspaceDirs` takes such an entry outside apps/, packages/ and tools/
  when it has a manifest. publish's `findPackages` uses it too, so the post-commit hook keeps a
  changeset from commits under `skills/`. Commit scopes stay one per skill
  (`docs(work-loop): ...`); the package's own files take `skills`.
- **Its kind is in the manifest:** `"vibes": { "kind": "skills" }`. It is content, not code, so
  `check` runs `checkSkills` in place of the TS rules: no src/, tests/, docs/, ESM, exports or
  build. It needs a name and the README.
- **`skills-catalog` warns** about a skill folder the catalog does not list, a row with no folder,
  or a folder with no `SKILL.md`.
- **Why a workspace in place.** Moving the skills to `packages/skills` would break every link to
  `skills/<name>` (customers, AGENTS.md files, the skills' own cross-links) to save one rule.
  Leaving it outside Yarn would need a second publish path. The kind is the honest part: it says
  what the folder is, and it is the field the package-kind ticket
  (261109-standards-package-kind-in-manifest) proposes for every workspace.

## `skills [--add <name>] [--drop <name>] [--package <name>] [--dry-run]` (`link.ts`)

This writes `.agents/skills/<name>` as a relative link for each core skill. It keeps the optional
skills the repo already links, adds those given with `--add`, and drops those given with `--drop`.

- **Where the links point.** In the repo that owns the package, they point at its own folder
  (`../../skills/<name>`). Anywhere else they point into the package in `node_modules`
  (`../../node_modules/@heygrady/vibes-repo-skills/<name>`). That path is the same whether the
  package is pinned from the registry or linked to a checkout (a `portal:`), so `pin` and `link`
  never have to rewrite the links.
- **Repairs.** A link of ours made the old way is rewritten: an absolute path, or a relative path
  into a `vibes-repo/skills/` checkout. A link to a skill the package no longer has is removed.
- **Left alone:** the repo's own skills (real folders) and links into other packages.
- **Refuses** (exit 1, nothing changed) when the package is not installed, or when a name given
  is not in its catalog.
- **After `pin`, `link` and `pin --latest`.** When a skills package was among them, the same
  step runs after the install. With `--no-sync` it says to run `yarn`, then `pkg-doctor skills`.
- **`links` reports the work left.** It says how many links `skills` would write or repair. When
  the package is not installed but links still go into a checkout, it names the package to pin.

The links are committed. They dangle until `yarn` installs the package, which the bootstrap
already runs.

**In a customer repo, the first time.**
1. `yarn add -D @heygrady/vibes-repo-skills`. `pin` changes only a package something already
   declares, so the first time it is `yarn add`.
2. `yarn pkg-doctor skills`. It also repairs the old absolute links.
3. Commit `.agents/skills` and the manifests.

After that, use `pkg-doctor pin --latest` to bump, and `pkg-doctor link ~/projects/vibes-repo/skills`
to co-develop.

