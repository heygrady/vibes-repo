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
- **A published package names no tag for a third repo's package:** uv honours a git dependency's
  own `[tool.uv.sources]`, so a package published for other repos that pins, say, `match-core` at
  `rig-core@X` forces that tag on every consumer, and the consumer's own newer pin fails with
  "conflicting URLs" until the publisher releases again (`example-ml`'s `block-store` held `example-legacy`'s
  `example-models` pins back, 2026-12-10). Such a package declares the dependency without a source; the
  host repo pins it once in its root `pyproject.toml` `[tool.uv.sources]` (uv applies root sources
  to every member, and `repo-doctor` tracks them there). `example-ml`'s `documents-reader`,
  `block-store` and `embeddings` follow this.
- **The consumer decides the shared set, by override.** Removing a published package's own sources
  is not enough: a git package's `workspace = true` siblings resolve through the publishing repo's
  root, whose `[tool.uv.sources]` names its own tag for the third repo, so every bump of that third
  repo needs both repos in lockstep (`example-legacy`'s move to `rig-core@0.22.1` failed on `example-ml`'s
  root at `0.21.0`, 2026-12-10). The consumer names the set it runs in root `[tool.uv]`
  `override-dependencies` (`"match-core @ git+https://...example-models.git@rig-core%400.22.1#subdirectory=packages/match-core"`,
  one line per package, `@` in the tag written `%40`), like yarn `resolutions`; the pins and the
  overrides move together.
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
