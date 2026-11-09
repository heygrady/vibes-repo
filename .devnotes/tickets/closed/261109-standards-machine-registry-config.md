---
title: "Machine registry config covers Yarn and npm alike: one setup writes both, a check finds drift"
status: closed
track: standards
created: 2026-11-09
updated: 2026-11-09
---

Diagnosis: missing policy. The `@heygrady` scope, the GitHub Packages token and supply-chain
settings (the 7-day age gate) are configured for Yarn (`~/.yarnrc.yml`, repo `.yarnrc.yml`) but
not for npm (`~/.npmrc`), so anything that runs the npm client misses them: a person typing `npm`
instead of `yarn`, or a vendor tool built on npm (Claude Code's plugin installer fetches an
npm-sourced plugin with the npm client). stock-vibes hit this (its 261105-repo-dependency-age-gates:
`~/.npmrc` has `min-release-age=7`, which Yarn does not read, and the reverse for Yarn's gate).

Owner, 2026-11-09: "we need to duplicate our system-level yarn configs in npm anyway to sidestep
footguns where a user types npm instead of yarn. Or ... a vendor uses npm in this way, which would
work fine for us and just require us to make our system configuration policy more robust in this
area."

## Done when

- [ ] One policy home (toolchain `references/sharing.md` or gh-repo, pick one) names the
      machine-level registry settings and their equivalents in both clients: the scope's registry,
      the token (from the Keychain, never in a file in a repo), the age gate
      (`npmMinimalAgeGate` / `min-release-age`) and its exemption for our own scope.
- [ ] One command writes both from that one source (pkg-doctor, likely beside `gh secrets` and the
      Keychain helper), idempotent; `pkg-doctor check` (or repo-doctor) warns when the two disagree.
- [ ] stock-vibes gets a pointer (cross-repo reach rule).

## Log

- 2026-11-09: filed from the owner's note while settling the skills package (261107-standards-github-mode-for-vibes-repos).
- 2026-11-09: Closed (superseded by [261109-standards-local-secrets-ceremony](../closed/261109-standards-local-secrets-ceremony.md)).
