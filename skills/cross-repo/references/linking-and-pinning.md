# Linking and pinning mechanics

This reference owns the mechanics, collaborator setup, pinning traps, and standing exceptions for
consuming packages across vibes-style repos. It exists to keep day-to-day linking and pinning
traps out of the main workflow. Read [../SKILL.md](../SKILL.md) for the main cross-repo workflow,
and [../../toolchain/references/sharing.md](../../toolchain/references/sharing.md) for config files
and auth rules.

## Mechanics and collaborator setup

- **uv has no link command:** The editable path source is its `yarn link` (`repo-doctor link` writes
  it), and nothing local-only exists. A Python package never gets a `package.json` to ride on
  Yarn's links.
- **Link a package with what it depends on in its repo:** In TypeScript, link workspace
  dependencies too to avoid Yarn's `Workspace not found` trap. `uv` resolves a member's own
  workspace siblings for you.
- **The GitHub Packages path for a collaborating repo:** The owner publishes (private, from its own
  workflow with `GITHUB_TOKEN`); the consumer's CI installs with a `read:packages` repo secret
  ([gh-repo](../../gh-repo/SKILL.md)); each collaborator has read on the owner repo (packages inherit
  it) and a classic `read:packages` token in `~/.yarnrc.yml`. The consumer's docs list these
  ([work-loop/references/github-mode.md](../../work-loop/references/github-mode.md), Access for
  collaborators).
- **Never `yarn unlink --all`:** It also drops the standing links to `vibes-repo`'s tools. Use
  `repo-doctor pin <name>` instead.

## Pinning traps

Each of these failed a first pin:

- **The consumer's `.yarnrc.yml` block:** Preapproval included; see
  [../../toolchain/references/sharing.md](../../toolchain/references/sharing.md) (rules
  `yarn-github-scope`, `age-gate`).
- **Python `workspace = true` siblings:** A pinned Python package's `workspace = true` sibling
  (e.g. `rig-core`'s `match-core`) cannot be resolved by a consumer, so pin both together:
  `repo-doctor pin <each> --no-sync`, then run one install. Pinning one at a time fails with
  "conflicting URLs" (`uv`) or "Workspace not found" (Yarn, tools still on a `portal:`).
- **0.x carets and behind pins:** A caret on a 0.x version (`^0.1.0`) never reaches the next minor,
  and the lock holds whatever was installed: nothing moves until a bump. `repo-doctor links` marks a
  pin `behind:` its host checkout's newest tag, and `repo-doctor pin --latest` bumps every one that
  is.

## Standing exception: `vibes-repo` tools

`vibes-repo`'s own tools (`code-rules`, `pkg-doctor`, `repo-doctor`, `git-hooks`, `publish`,
`vibes-config`) are linked into every hot-branch customer
([repo-create/references/adopting.md](../../repo-create/references/adopting.md), 1a) and are not
listed by `repo-doctor links`. A GitHub-mode customer pins them from GitHub Packages on `main` and
links them only on a branch; `links` lists a pinned one when it is `behind:`.
