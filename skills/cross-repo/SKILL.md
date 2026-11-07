---
name: cross-repo
description: Work that spans vibes-style repos - using one repo's package in another, linking while you develop (yarn link; a uv editable path source), publishing for other repos (TS to GitHub Packages, private by default; Python as a git source pinned to the <folder>@<version> tag), the consumer bump, which repo holds the ticket, each repo's own commit pass, board and log, and handoff messages to another repo's active session. Use when code in one repo needs a package from another, "link X into Y", "use rig-core from data-labelling-skill", a cross-repo-link warning, releasing a package another repo uses, bumping one another repo published, filing work in another repo, or handing something to another repo's session.
---

# Cross-repo

Repos use each other's packages all the time. Each package lives in the repo that owns it, and
other repos (its consumers) take it in one of two ways: **linked** while you develop, or
**published** and pinned once it is stable. The direction (owner, 2026-11-07): link freely now,
then move to unlinked, portable connections with GitHub as the bridge. **Repos must never be
paired so that they have to sit side by side long term**: that is the antipattern the registry
exists to end.

| | TypeScript | Python |
| --- | --- | --- |
| Linked (developing) | `yarn link <owner repo>/packages/<x>`: a `portal:` in the root `resolutions` | an editable path source in the root `[tool.uv.sources]` |
| Published (portable) | `@heygrady/<x>` on GitHub Packages, a `^` range | a git source pinned to the `<x>@<version>` tag |
| Bump | `yarn up @heygrady/<x>` | change the `tag`, `uv lock --upgrade-package <x>` |

The commands, the config files and their traps: toolchain skill,
[references/sharing.md](../toolchain/references/sharing.md). This skill is the policy and the
workflow around them.

## Linking while you develop

- **Link freely** during development and bootstrapping: no ticket, no ceremony. uv has no link
  command: the editable path source is its `yarn link`, and nothing local-only exists
  (sharing.md, Python).
- **A committed link is fine on a hot branch.** football-scans, tecmo, data-labelling-skill and
  the other hot-branch repos may keep links on `main`. code-rules lists each one as a
  `cross-repo-link` warning (never an error), so the plan to unlink stays in view.
- **In a repo that collaborates or runs GitHub workflows** (stock-vibes, neat-js, blog), `main`
  never depends on a link: other people and CI cannot resolve it. Needing a link there is the
  signal to cut a branch (work-loop, GitHub mode); the branch merges when the linked packages
  are published and the link is swapped for the published version.
- **Link a package with what it depends on in its repo** (TS: Yarn's `Workspace not found`
  trap). uv resolves a member's own workspace siblings for you.
- **Unlinking** is `yarn unlink <name>`, by name: `yarn unlink --all` also drops the standing
  links to vibes-repo's tools.

## Publishing for other repos

- **The burden is on the owner repo.** Once a package has a consumer in another repo, the owner
  publishes it (the `publish` skill), and each consumer's ticket records its link and the
  publish-and-unlink step for later. Nobody is forced to unlink now.
- **TS libraries go to the GitHub Packages registry**, scope `@heygrady` (an org's repos use the
  org's scope, as neat-js does `@neat-evolution`). Yarn is set up for it in every repo: the
  `npmScopes` block in `.yarnrc.yml`, from the template.
- **Private by default.** A package is private unless its repo is public by an explicit
  repo-level decision, one line in that repo's `AGENTS.md` (blog and neat-js are public that
  way). GitHub sets visibility from the repo the package links to; unlinked, it is private.
- **Python packages are a git source pinned to the version tag** (`<folder>@<version>`, which
  `vibes-publish version` already writes). The release is the push of the tag; no index, no
  wheels. Why this over an index or release wheels: sharing.md, Python.
- **The token** is the owner's, at user level (`~/.yarnrc.yml` `npmRegistries`, or
  `YARN_NPM_AUTH_TOKEN` in CI), never in a repo. Python's git source uses the machine's git (ssh).

**A change that spans repos lands in the owner first:** commit it there, publish it, then the
consumer bumps in its own commit. While both are moving fast, link instead and publish when it
settles.

## Repos with no remote

vibes-repo, text-geometry, tecmo and data-labelling-skill have no remote, so nothing in them can
be fetched from another machine.

- **TS** can still publish: GitHub Packages needs a token, not a remote, and a package with no
  linked repo is private. Leave `repository` out until the repo has a remote.
- **Python** has no portable form yet. Link (path source), or pin a git source at the local
  checkout (`git = "file:///Users/heygrady/projects/<repo>"`, `tag = ...`): pinned and
  reproducible, but bound to this machine. It becomes the ssh URL, one line, once the repo has a
  remote.
- A no-remote repo with cross-repo consumers is a reason to give it a private GitHub remote:
  that is the bridge. Adding a remote is the owner's call (stop list: outward-facing), so it
  goes in the repo's ticket as a question.

vibes-repo's own tools (code-rules, pkg-doctor, git-hooks, publish) are the standing exception:
linked into every customer (`docs/adopting.md`), not listed by code-rules.

## Tickets: one home per fact

- **The owner repo holds the work ticket**: the code, the done-when, the log. The consumer holds
  a pointer: a ticket or a line in its own ticket saying what it waits on, the other ticket's
  id and path (`~/projects/<repo>/.devnotes/tickets/open/<id>.md`; grep the id if it moved), and
  what it does when that lands (bump, unlink). It does not copy the spec.
- **Working in the other repo** is allowed when your task needs it, on its terms: read its
  `AGENTS.md` and its tracks' Now, add your line to its log, file or extend its ticket, and leave
  in-flight work alone. A repo whose `AGENTS.md` restricts who writes there (tecmo's files are
  tecmo's) gets a message instead (below).

## Ceremonies across repos

Each repo keeps its own; nothing is shared but the skills.

| Ceremony | Across repos |
| --- | --- |
| Commits | One commit pass per repo touched, from that repo's root: `cd` into it, then the usual Haiku brief. Push only where that repo's `AGENTS.md` says it pushes. |
| Board upkeep | Per repo: the brief names the repo, and each repo's board, track Now and log get only their own facts, with the other repo's ticket linked. |
| Publish and bump | The owner runs `publish`; then the consumer bumps in its own commit and closes or updates its pointer ticket. |
| Diagnostics | Always in vibes-repo's `.devnotes/reports/`, `repo:` naming where it happened. |
| Messages | To the other repo's active session, through the operator (below). |

## Messages between sessions

A track is an area of work, not an agent, so a handoff goes to the other repo's **active
session**, and the operator routes it. File the ticket first (in that repo, or in yours when you
cannot write there), group the items by track, and hand the operator one message:

```text
Please pass this to the active session in <repo>:

> From <your repo> (<your ticket id>). For the <track> track: <ticket path or id>, <one line on
> what is needed and why>. <What we do on our side when it lands: "we bump to rig-core@0.3.0
> and unlink".>
```

Then carry on with what does not wait on it. No watchers or polling: the other session picks it
up at its board ceremony.

## Diagnostics

If the repo's `AGENTS.md` says `Diagnostics: on`, end with the diagnostic turn
([work-loop/references/diagnostics.md](../work-loop/references/diagnostics.md)).
