# Skill links (`src/skills/`)

`linkSkills` (`link.ts`) writes the links pkg-doctor's `skills` command asks for; `readCatalog`
(`catalog.ts`) reads a skills package's README table (each skill and its tier). `pin`, `link`
and `pin --latest` run `skillsAfterPin` after a skills package; `links` prints `skillsStatus`.

## What `skills [--add <name>] [--drop <name>] [--package <name>] [--relay <worker>] [--dry-run]` does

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
- **Worker relays.** The standard package also carries the relay templates (`agent-workers/templates`);
  `renderRelays` (`relays.ts`) writes the `helium`, `terra` and `sol` relays the repo has
  (`.claude/agents/*.md`, `.codex/agents/*.toml`) from them, and adds one with `--relay <worker>`. A
  relay the templates do not know is left alone. `links` counts a stale relay as work left.
- **After `pin`, `link` and `pin --latest`.** When a skills package was among them, the same
  step runs after the install. With `--no-sync` it says to run `yarn`, then `pkg-doctor skills`.
- **`links` reports the work left.** It says how many links `skills` would write or repair. When
  the package is not installed but links still go into a checkout, it names the package to pin.

**The check.** `check` (and so `pkg-doctor`) reports rule `skill-link`, a warning, once per
`.agents/skills/<name>` link that is an absolute path or points at nothing, with the fix on the
line. It never fails: a legacy repo keeps its links until it adopts. A repo's own skill folders
are not looked at. Test: `tests/rules/skill-links.test.ts`.

The links are committed. They dangle until `yarn` installs the package, which the bootstrap
already runs.

**In a customer repo, the first time.**
1. `yarn add -D @heygrady/vibes-repo-skills`. `pin` changes only a package something already
   declares, so the first time it is `yarn add`.
2. `yarn pkg-doctor skills`. It also repairs the old absolute links.
3. Commit `.agents/skills` and the manifests.

After that, use `repo-doctor pin --latest` to bump, and `repo-doctor link ~/projects/vibes-repo/skills`
to co-develop.

Tests: `tests/skills/link.test.ts` (the catalog, the links, the after-pin step and the status
line); the command's own test is pkg-doctor's.
