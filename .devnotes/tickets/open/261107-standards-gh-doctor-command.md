---
title: A real gh doctor command
status: open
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

- [ ] Owner picks the home (pkg-doctor subcommand or its own tool).
- [ ] The command, read-only, with `--json`; tests drive it against recorded `gh api` responses.
- [ ] The gh-repo skill points at it in place of the hand list; stock-vibes' `yarn doctor` can call it.

## Log

- 2026-11-07: filed from the stock-vibes adoption.
