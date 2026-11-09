---
title: "Local secrets: the keychain registration ceremony for every env-var secret"
status: closed
track: standards
created: 2026-11-09
updated: 2026-11-09
---

Owner, 2026-11-09 (stock-vibes session): moving the Yarn tokens into the keychain "sounds right
and should be the key registration ceremony we use"; asked that it be filed here for vibes-repo
to take in rather than written into the standard from a customer session.

What exists: gh-repo's "The local registry token lives in the keychain" (PR #27) covers only the
GitHub Packages token. What was proven on heygrady's Mac the same day, beyond it:

- **Every secret a tool reads from an env var** gets the same treatment, not only the registry
  token: `RUNPOD_API_KEY` and `GHCR_READ_TOKEN` moved out of `~/.zshrc` (plain text, `644`).
- **Register or rotate:** `security add-generic-password -U -s vibes-local -a NAME -w` (prompts;
  never on a command line). Moving an existing literal: pipe the `add-generic-password` line into
  `security -i` and check the read-back before deleting the literal.
- **Export from `~/.zprofile`, not `~/.zshrc`:** agents run `zsh -lc` (login, non-interactive),
  which reads `.zprofile` and never `.zshrc`, so secrets exported in `.zshrc` were invisible to
  agent shells. `.zshenv` is too broad (every zsh, scripts included). One block:
  `_kc() { security find-generic-password -s vibes-local -a "$1" -w 2>/dev/null; }`, one
  `export NAME="$(_kc NAME)"` per secret, `unset -f _kc`.
- **npm without Yarn** reads the same items: `~/.npmrc` takes `${NAME}`
  (`//npm.pkg.github.com/:_authToken=${GITHUB_PACKAGES_TOKEN}`), so `~/.npmrc` and
  `~/.yarnrc.yml` hold no secrets and share one keychain item per token.
- **Out of scope (already right):** credentials a tool keeps itself (gh in the keychain, Docker
  Desktop's credsStore, `~/.cache/huggingface/token`, Codex and Claude auth files, all `600`), and
  a repo's own `.env`.
- **The keychain is per machine:** login-keychain items do not sync through iCloud. A new Mac gets
  them with Migration Assistant; otherwise re-register (regenerate, or copy from a password
  manager). `vibes-ci` items (repo secrets) cannot be recovered from GitHub.
- **Linux:** libsecret (`secret-tool store/lookup`) with a desktop keyring; headless (WSL,
  servers) keeps the literal in the rc file, `chmod 600`.

Seen alongside (owner's home setup, fixed there; candidates for a "home doctor" check if one is
ever wanted): a dead npmjs token in two places (both 401), dotfiles with secrets at `644`, a
custom ssh-agent block shadowing macOS's launchd agent, and `git@github.com` remotes that worked
only because that block preloaded a key not named `id_*` (fixed with a `Host github.com`
`IdentityFile` block).

## Done when

- [x] gh-repo's local-token section widens to "local secrets": the ceremony above, for any
      env-var secret, with the `.zprofile` reason and the `~/.npmrc` line.
- [x] `pkg-doctor gh` (or a doctor that fits better) warns on a literal token in `~/.yarnrc.yml`
      or `~/.npmrc`, or on a world-readable file holding one; or this ticket records why not.
- [x] Machine registry config in both clients from one source (folded in from
      261109-standards-machine-registry-config; owner: "duplicate our system-level yarn configs in
      npm anyway to sidestep footguns where a user types npm instead of yarn ... or a vendor uses
      npm"): the scope's registry, the token by `${NAME}` from the keychain item, and the age gate
      (`npmMinimalAgeGate` / `min-release-age`) with its exemption for our own scope, written to
      `~/.yarnrc.yml` and `~/.npmrc` by one idempotent command; a check warns when they disagree.
- [x] The `vibes-ci` / `vibes-local` split is named once (repo secrets the owner pushes vs. a
      person's own machine secrets), with the per-machine and migration note.

## Log

- 2026-11-09: filed from the stock-vibes session (heygrady's Mac migrated: GitHub Packages, npmjs,
  RunPod, GHCR tokens; `.zshrc` and `.zprofile` at `600`; ssh on the launchd agent).
- 2026-11-09 (vibes-repo session): diagnosis: missing policy (secrets and registry config are set per client and per rc file by hand). Folded in 261109-standards-machine-registry-config.
- 2026-11-09: boxes 1 and 4 on `feat/repo-doctor-commands`: gh-repo's section is now "Local secrets live in the keychain" (summary in SKILL.md, the ceremony in `references/local-secrets.md`: register/rotate, moving a literal via `security -i`, the `.zprofile` reason, both rc lines, out of scope, per machine), description widened so "rotate a token" or "a secret in a dotfile" matches. Decided: it stays in gh-repo, which already owns both keychain services (`vibes-local`, `vibes-ci`); a separate secrets skill only if a home doctor appears. Boxes 2-3 are code in `gh`, which moves to repo-doctor in this branch (pass 3); they follow it.
- 2026-11-09: boxes 2 and 3 on `feat/repo-doctor-rules`, in repo-doctor. Box 2: `repo-doctor gh` gains two machine rows: `home secrets` warns on a token held literally in `~/.yarnrc.yml` or `~/.npmrc` (by file, line and key, never the value), adding `world-readable (644)` and a `chmod 600` fix when others can read a file that holds one; `registry config` warns when the two files disagree (route, token source, age gate in days, exemption). Box 3: `repo-doctor registry [--apply]` (dry run by default; it writes the person's home) writes both files from one constant (`src/registry/policy.ts`): `@heygrady` on npm.pkg.github.com, the token as `${GITHUB_PACKAGES_TOKEN}`, `npmMinimalAgeGate: "7d"` / `min-release-age=7`, `npmPreapprovedPackages` / `min-release-age-exclude[]` for `@heygrady/*`; idempotent, other lines kept, a literal token kept and never printed. Docs: repo-doctor `docs/registry.md`, `docs/gh.md`. Framing notes: the npm side needs npm 11.10+ (`min-release-age`; this Mac has 11.6.2, which ignores it) and the exclude key is from npm's v11 config docs; Yarn before 4.10 refuses `npmMinimalAgeGate` in an rc file. No age gate was set anywhere in the standard before (Yarn's 1-day default applied here), so 7 days comes from the owner's stock-vibes setup. Not done: local-secrets.md still says `pkg-doctor gh secrets` and does not name `repo-doctor registry` (the gh-repo skill repoint is the split's pass 8); running `--apply` on the owner's Mac is the owner's call.
- 2026-11-09: Closed (completed).
