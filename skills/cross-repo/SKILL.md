---
name: cross-repo
description: Work that spans vibes-style repos - using one repo's package in another, pinned to its published version by default and linked by choice for active development (yarn link; a uv editable path source), publishing for other repos (TS to GitHub Packages as @heygrady/<repo>-<package>, private; Python as a git source pinned to the <folder>@<version> tag), the rename on a package's first cross-repo customer (repo-doctor rename), the one verb set for both languages (repo-doctor link, pin or unlink, links), the consumer bump, which repo holds the ticket, each repo's own commit pass, board and log, and handoff messages to another repo's active session. Use when code in one repo needs a package from another, "link X into Y", "pin it", "unlink it", "use rig-core from a labeling repo", a cross-repo-link warning, releasing a package another repo uses, bumping one another repo published, filing work in another repo, or handing something to another repo's session.
---

# Cross-repo

This skill owns the policy and workflow for work that spans vibes-style repos: consuming another
repo's package, publishing packages for other repos, and coordinating tickets, ceremonies, and
session messages across repos. It exists so repos can share packages and coordinate changes
without pairing checkouts side by side.

Each package lives in the repo that owns it, and other repos (its consumers) take it in one of two
ways: **pinned** to its published version (the default), or **linked** to the owner's local checkout
(by choice for active development). **Repos must never be paired so that they have to sit side by
side long term**: that is the antipattern the registry exists to end. GitHub is the bridge: a repo
with cross-repo customers gets a private remote.

- Read [references/linking-and-pinning.md](references/linking-and-pinning.md) when setting up
  collaborator access, hitting a pinning or `workspace = true` trap, or checking `vibes-repo`
  tools.
- Read [references/publishing.md](references/publishing.md) when publishing for other repos,
  configuring registries/tokens, or working with a repo that has no remote.
- Command internals and refusal rules: `repo-doctor` `docs/links.md`.
- Config files, auth, and traps behind linking/pinning:
  [toolchain/references/sharing.md](../toolchain/references/sharing.md).
- Which manifest a dependency or source belongs in (the member, not the root), the Yarn-to-uv
  table, and the lock rule:
  [toolchain/references/dependencies.md](../toolchain/references/dependencies.md).
- GitHub-mode branching and diagnostic turns: [work-loop](../work-loop/SKILL.md).
- `read:packages` secrets and tokens: [gh-repo](../gh-repo/SKILL.md).

## Commands

One verb set covers both languages, from the consumer's root (`rename` from the owner's):
`repo-doctor`'s (`skills` is `pkg-doctor`'s). Each runs the install after; `--no-sync` prints it
instead. Until the repo adds `@heygrady/repo-doctor`, `yarn pkg-doctor <verb>` runs the same
command after a `moved:` line.

| Command | TypeScript | Python |
| --- | --- | --- |
| `yarn repo-doctor link <path to the package> [--to <workspace>]` | a `portal:` in the root `resolutions`, as `yarn link` writes | an editable path source in the `[tool.uv.sources]` of the member that declares it (`--to` names it when none does yet) |
| `yarn repo-doctor pin <name>` (or `unlink`) | the portal dropped; `^<version>` from GitHub Packages | a git source at the host's newest `<folder>@<version>` tag whose `requires-python` admits this repo's Python (it names any newer one skipped). The first pin of a package never linked here is this one command too: the host is found by name in `~/projects`, and nothing declaring it, the root's dev group takes it as tooling (a member's library: `link --to <member>`, then `pin`) |
| `yarn repo-doctor pin <name> --tag <folder>@<version>` | that version | that tag: the bump |
| `yarn repo-doctor links` | linked and pinned packages from other repos, both languages | |
| `yarn pkg-doctor skills [--add <name>]` | `.agents/skills/<name>` linked relatively into `@heygrady/vibes-repo-skills` (pinned like a tool): the core skills, plus `--add` optional ones; repairs absolute links | — |
| `yarn repo-doctor rename <folder>` (owner repo) | `@<owner>/<repo>-<folder>` everywhere in the repo | — (names stay) |

## Consuming a package: pinned by default, linked by choice

- **Pin** (`repo-doctor pin <name>`) is the default on local as everywhere: you get the published
  tag, and the owner's branch can move without moving you. Bump with `--tag` when you want the new
  version. Because GitHub is the registry for both languages (GitHub Packages for TS, git tags for
  Python; all private), a fresh clone or worktree resolves to pinned published versions by default.
- **Link** (`repo-doctor link <path>`) is an opt-in for active development while both sides are
  moving. No ticket or ceremony is needed to opt in, and there is no hard guard; `yarn pkg-doctor`
  lists each link as a `cross-repo-link` warning so the way back to the pin stays in view. Pin
  again when the hot part is over.
- **Before the owner has published**, there is nothing to pin, so a link is the only way in; `pin`
  refuses and keeps it. Publishing it is the way out.
- **Branch rules:** A committed link is allowed on a hot branch in a repo with no collaborators or
  CI (e.g. `example-ml`, `example-legacy`) while the integration is hot. In a repo that collaborates or
  runs GitHub workflows (e.g. `example-workbench`), `main` never depends on a link: cut a branch
  (`work-loop`, GitHub mode) and merge it only after the linked packages are published and swapped
  for published versions.
- **Unlinking is pinning:** `repo-doctor pin <name>` puts the published form in the link's place,
  and refuses, leaving the link, when there is none yet (no tag, no remote, not set up to
  publish). Never run `yarn unlink --all`: it also drops the standing links to `vibes-repo`'s tools.
- **A change that spans repos lands in the owner first:** commit it there, publish it, then the
  consumer bumps in its own commit. While both are moving fast, link instead and publish when it
  settles.
- **The consumer bump is a ceremony, not a migration:** run `yarn vibes:upgrade` (`repo-doctor up
  '@heygrady/*'`, `repo-doctor pin --latest`, `pkg-doctor skills`; it prints what moved). Never a
  bare `yarn up '@heygrady/*'`: it also matches the repo's own `workspace:*` packages (YN0027);
  `repo-doctor up` passes `yarn up` only the registry ones (`--list` shows them). Consumers copy
  the script, so the first run after the change is `yarn up @heygrady/repo-doctor` by hand. After it, run the
  gates it names (`yarn repo-doctor check && yarn check && yarn test`) and fix what comes up. Bump
  one package alone with `repo-doctor pin <name> --tag <new tag>`.
- **vibes-repo-example goes first:** after vibes-repo publishes, bump the example repo before
  any other (owner, 2026-12-04). It has no domain code, so what breaks there is the tools' fault:
  fix it in vibes-repo and publish, then bump the rest.

## Publishing for other repos

- **The burden is on the owner repo.** Once a package has a consumer in another repo, the owner
  publishes it ([publish](../publish/SKILL.md)) so the consumer can pin; until then, the consumer's
  ticket records its link and the pin step for later. Nobody is forced to unlink now.
- **Rename on the first cross-repo customer:** Inside its repo, a TS workspace keeps its
  repo-scoped name (e.g. `@example-ml/corpus-units`). On its first external customer, run
  `yarn repo-doctor rename <folder>` from the owner's root to rename it to
  `@<owner>/<repo>-<folder>` (`--to` for another), then follow the post-rename steps in
  [references/publishing.md](references/publishing.md). Python packages keep their names.
- **Repos with no remote:** A repo with no remote, or one that opts out, treats the remote and
  registry stages of publishing as no-ops: its versions and tags are local, and nothing in it can
  be pinned from another machine. A customer in another repo is the reason to add a private GitHub
  remote (owner's call, stop list: outward-facing; put it in the repo's ticket as a question).

See [references/publishing.md](references/publishing.md) for registry details, Python git sources,
future private PyPI index config, tokens, and `file:///` local git sources.

## Tickets: one home per fact

- **The owner repo holds the work ticket**: the code, the done-when, the log. The consumer holds a
  pointer: a ticket or a line in its own ticket saying what it waits on, the other ticket's id and
  path (`~/projects/<repo>/.devnotes/tickets/open/<id>.md`; grep the id if it moved), and what it
  does when that lands (bump, unlink). It does not copy the spec.
- **Our reach into a consumer repo is two things:** (a) a pointer ticket, or a line on one of its
  existing tickets, plus a log line; (b) the integration work for a feature we just launched (the
  bump, the link, the wiring it needs). A consumer that is off spec under a changed skill fixes it
  itself: file it, do not do it, and do not triage for it. Read its `AGENTS.md` and its tracks'
  Now, and leave in-flight work alone. A repo whose `AGENTS.md` restricts who writes there, or a
  rule in yours that keeps you out of it, gets a message instead.

## Ceremonies across repos

Each repo keeps its own; nothing is shared but the skills.

| Ceremony | Across repos |
| --- | --- |
| Commits | One commit pass per repo touched, from that repo's root: `cd` into it, then the usual low-low brief. Push only where that repo's `AGENTS.md` says it pushes. |
| Board upkeep | Per repo: the brief names the repo, and each repo's board, track Now and log get only their own facts, with the other repo's ticket linked. |
| Publish and bump | The owner runs `publish`; then the consumer bumps in its own commit and closes or updates its pointer ticket. |
| Remove or rename a skill | A customer that links the checkout loses the skill at once, not at its next pin: file its pointer in the same round (the new name, or what replaced it), until it pins the skills package. |
| Diagnostics | Always in `vibes-repo`'s `.devnotes/reports/`, `repo:` naming where it happened. |
| Messages | To the other repo's active session, through the operator (below). |

## Messages between sessions

A track is an area of work, not an agent, so a handoff goes to the other repo's **active session**,
and the operator routes it. File the ticket first (in that repo, or in yours when you cannot write
there), group the items by track, and hand the operator one message:

```text
Please pass this to the active session in <repo>:

> From <your repo> (<your ticket id>). For the <track> track: <ticket path or id>, <one line on
> what is needed and why>. <What we do on our side when it lands: "we bump to rig-core@0.3.0
> and unlink".>
```

Then carry on with what does not wait on it. No watchers or polling: the other session picks it up
at its board ceremony.

## Diagnostics

If the repo's `AGENTS.md` says `Diagnostics: on`, end with the diagnostic turn
([work-loop/references/diagnostics.md](../work-loop/references/diagnostics.md)).
