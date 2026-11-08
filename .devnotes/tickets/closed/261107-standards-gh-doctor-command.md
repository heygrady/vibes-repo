---
title: A real gh doctor command
status: closed
track: standards
created: 2026-11-07
updated: 2026-11-07
---

The gh-repo skill's doctor is a list of read-only `gh api` calls an agent runs and reads by hand
(`skills/gh-repo/SKILL.md`, The gh doctor). Make it a command that prints the table itself: auth
and token scopes (gh's and the registry token's, via `x-oauth-scopes`, never printing a token),
repo settings, the `main` ruleset, Actions workflow permissions, secret names, collaborators,
packages, each line ok or the proposed change, checked against the settings the repo's mode wants
(`vibes.json` `publish.prs`). Owner on the idea: "Could be good".

Open: which package owns it. Likely a `doctor gh` command in pkg-doctor (it already reads
`vibes.json` and owns repo-level checks), or its own tool if it grows.

## Done when

- [x] Owner picks the home: a `pkg-doctor gh` subcommand.
- [x] The command, read-only, with `--json`; tests drive it against recorded `gh api` responses.
- [x] The gh-repo skill points at it (raw commands kept as the fallback).
- [x] ~~stock-vibes' `yarn doctor` calls it~~: decided against. `yarn doctor` checks the machine; `pkg-doctor gh` checks the repo's GitHub side and needs admin for some reads. stock-vibes' doctor README points at it instead.

## Log

- 2026-11-07: filed from the stock-vibes adoption.
- 2026-11-07: built `pkg-doctor gh` (`src/gh/`, docs/gh.md): auth and scopes, registry token, settings, main rulesets (required status check flagged off policy; PR rule expected in GitHub mode), classic protection, Actions permissions, referenced secrets missing from the Actions and Dependabot stores, collaborators, packages. `--json`, exit 0/1/2. Real run against heygrady/stock-vibes: all ok. Unreleased.
- 2026-11-08: released in pkg-doctor 0.2.0 (published by publish.yml); stock-vibes pins it and its run is all ok. The head-count warning on collaborators was dropped (one human with CI is a fine GitHub-mode repo). Closed.
