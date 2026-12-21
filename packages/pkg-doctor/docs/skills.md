# Skills packages

A skills package holds agent skills: each top-level folder is one skill with a `SKILL.md`, and
the `README.md` is the catalog, with one table row per skill giving its tier (`core` or
`optional`). vibes-repo's is `@heygrady/vibes-repo-skills`, and its package root is `skills/`.
It is published to GitHub Packages like the tools and released in the same ceremony (tag
`skills@<version>`).

## The workspace

- **Found by name.** The root `package.json` `workspaces` names `skills` by plain path.
  repo-doctor's `findWorkspaceDirs` takes such an entry outside apps/, packages/ and tools/
  when it has a manifest. publish's `findPackages` uses it too, so `vibes-publish` versions
  the package from commits under `skills/`. Commit scopes stay one per skill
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

## `skills [--add <name>] [--drop <name>] [--package <name>] [--relay <worker>] [--dry-run]`

The command (`src/commands/skills.ts`) links a skills package's skills into `.agents/skills`
and renders the repo's worker relays from the templates in it (`--relay` adds one).
The linking itself, `linkSkills`, and the catalog reader are repo-doctor's (`src/skills/`, its
`docs/skills.md` says how the links are written and repaired), since `pin`, `link` and `links`
use them too. Tests: `tests/skills/command.test.ts` (the command), `tests/skills/check.test.ts`
(`skills-catalog`).
