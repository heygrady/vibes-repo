---
name: cross-repo
description: Work that spans vibes-style repos - using one repo's package in another, pinned to its published version by default and linked by choice for active development (yarn link; a uv editable path source), publishing for other repos (TS to GitHub Packages as @heygrady/<repo>-<package>, private; Python as a git source pinned to the <folder>@<version> tag), the rename on a package's first cross-repo customer (repo-doctor rename), the one verb set for both languages (repo-doctor link, pin or unlink, links), the consumer bump, which repo holds the ticket, each repo's own commit pass, board and log, and handoff messages to another repo's active session. Use when code in one repo needs a package from another, "link X into Y", "pin it", "unlink it", "use rig-core from data-labelling-skill", a cross-repo-link warning, releasing a package another repo uses, bumping one another repo published, filing work in another repo, or handing something to another repo's session.
---

# Cross-repo

Repos use each other's packages all the time. Each package lives in the repo that owns it, and
other repos (its consumers) take it in one of two ways: **pinned** to its published version,
the default, or **linked** to the owner's local checkout, by choice. Owner, 2026-11-07: "Even on
local, it's often better to stay on the upstream published tag rather than the local branch
unless you are doing active dev and you want to opt into local branch for a hot local
integration." **Repos must never be paired so that they have to sit side by side long term**:
that is the antipattern the registry exists to end. GitHub is the bridge: a repo with
cross-repo customers gets a private remote (owner, 2026-11-07).

One verb set covers both languages, from the consumer's root (`rename` from the owner's): repo-doctor's
(`skills` is pkg-doctor's). Each runs the install after; `--no-sync` prints it instead. Until the repo
adds `@heygrady/repo-doctor`, `yarn pkg-doctor <verb>` runs the same command after a `moved:` line.

| Command | TypeScript | Python |
| --- | --- | --- |
| `yarn repo-doctor link <path to the package> [--to <workspace>]` | a `portal:` in the root `resolutions`, as `yarn link` writes | an editable path source in the `[tool.uv.sources]` of the member that declares it (`--to` names it when none does yet) |
| `yarn repo-doctor pin <name>` (or `unlink`) | the portal dropped; `^<version>` from GitHub Packages | a git source at the host's newest `<folder>@<version>` tag |
| `yarn repo-doctor pin <name> --tag <folder>@<version>` | that version | that tag: the bump |
| `yarn repo-doctor links` | linked and pinned packages from other repos, both languages | |
| `yarn pkg-doctor skills [--add <name>]` | `.agents/skills/<name>` linked relatively into `@heygrady/vibes-repo-skills` (pinned like a tool): the core skills, plus `--add` optional ones; repairs absolute links | — |
| `yarn repo-doctor rename <folder>` (owner repo) | `@<owner>/<repo>-<folder>` everywhere in the repo | — (names stay) |

What each writes and when it refuses: repo-doctor `docs/links.md`. The config files, auth and
traps behind it: toolchain skill, [references/sharing.md](../toolchain/references/sharing.md).
Which manifest a dependency or source belongs in (the member, not the root), the Yarn-to-uv
table and the lock rule: [references/dependencies.md](../toolchain/references/dependencies.md).
This skill is the policy and the workflow around them.

## Pinned by default, linked by choice

- **Pin** (`repo-doctor pin <name>`) is the default way to take another repo's package, on
  local as everywhere: you get the published tag, and the owner's branch can move without
  moving you. Bump with `--tag` when you want the new version.
- **Because GitHub is the registry for both languages** (GitHub Packages for TS, git tags for
  Python; all private), a fresh clone or worktree resolves to the pinned published versions by
  default and only gets live code from another checkout when it chooses to hot-link
  (`repo-doctor link`). Pinned is the default; linking is a choice (owner, 2026-11-08: "worktrees
  naturally get pinned externals unless they hot link").
- **Link** (`repo-doctor link <path>`) is an opt-in for active development: a hot local
  integration while both sides are moving. No ticket or ceremony to opt in, and no hard guard:
  the check (`yarn pkg-doctor`) lists each link as a `cross-repo-link` warning, so the way back to the pin
  stays in view. Pin again when the hot part is over.
- **uv has no link command**: the editable path source is its `yarn link` (`repo-doctor link` writes it), and
  nothing local-only exists (sharing.md, Python). A Python package never gets a `package.json`
  to ride on Yarn's links: sharing.md says why that was rejected.
- **Before the owner has published** there is nothing to pin, so a link is the only way in;
  `pin` refuses and keeps it. Publishing it (below) is the way out.
- **A committed link is allowed on a hot branch** in a repo with no collaborators or CI (e.g.
  football-scans, tecmo) while the integration is hot; the warning is the reminder to pin.
- **In a repo that collaborates or runs GitHub workflows** (e.g. stock-vibes), `main`
  never depends on a link: other people and CI cannot resolve it. Needing a link there is the
  signal to cut a branch (work-loop, GitHub mode); the branch merges when the linked packages
  are published and the link is swapped for the published version. That includes vibes-repo's
  own tools: such a repo pins them from GitHub Packages on `main` and links them only on a
  branch.
- **The GitHub Packages path for a collaborating repo:** the owner publishes (private, from its
  own workflow with `GITHUB_TOKEN`); the consumer's CI installs with a `read:packages` repo
  secret (`gh-repo` skill); each collaborator has read on the owner repo (packages inherit it) and a classic
  `read:packages` token in `~/.yarnrc.yml`. The consumer's docs list these
  (work-loop `references/github-mode.md`, Access for collaborators).
- **Link a package with what it depends on in its repo** (TS: Yarn's `Workspace not found`
  trap). uv resolves a member's own workspace siblings for you.
- **Pinning traps** (each failed a first pin):
  - The consumer's `.yarnrc.yml` block, preapproval included: toolchain
    [references/sharing.md](../toolchain/references/sharing.md) (rules `yarn-github-scope`, `age-gate`).
  - A pinned Python package's `workspace = true` sibling (e.g. rig-core's match-core) cannot be
    resolved by a consumer, so pin both together: `repo-doctor pin <each> --no-sync`, then one
    install. Pinning one at a time fails with "conflicting URLs" (uv) or "Workspace not found"
    (Yarn, tools still on a `portal:`).
  - A caret on a 0.x version (`^0.1.0`) never reaches the next minor, and the lock holds
    whatever was installed: nothing moves until a bump. `repo-doctor links` marks a pin `behind:`
    its host checkout's newest tag, and `repo-doctor pin --latest` bumps every one that is.
- **Unlinking is pinning**: `repo-doctor pin <name>` puts the published form in the link's place,
  and refuses, leaving the link, when there is none yet (no tag, no remote, not set up to
  publish). Never `yarn unlink --all`: it also drops the standing links to vibes-repo's tools.

## Publishing for other repos

- **The burden is on the owner repo.** Once a package has a consumer in another repo, the owner
  publishes it (the `publish` skill) so the consumer can pin; until then the consumer's ticket
  records its link and the pin step for later. Nobody is forced to unlink now.
- **The name.** GitHub Packages requires the owner's namespace for npm packages
  (`@<account or org>/<name>`), so every repo's packages share one namespace and the repo goes
  in the name: **`@heygrady/<repo>-<package>`** (e.g. `@heygrady/football-scans-corpus-units`).
  Verbose but clear. This is a vendor constraint of the registry host, not a style: a different
  host would change it (and `publishedName` in repo-doctor `src/links/rename.ts`). An org's repos
  use the org's scope (`@neat-evolution/...`).
- **Renamed on the first cross-repo customer**, not before: inside its repo a workspace keeps
  its repo-scoped name (e.g. `@football-scans/corpus-units`). `repo-doctor rename <folder>` (owner's
  repo, from the root) writes `@<owner>/<repo>-<folder>` (`--to` for another) into its
  `package.json`, every dependency key on it, the import specifiers and the docs (whole-name
  matches only), runs `yarn` for the lock, and prints what is left: drop `"private": true`, add
  `publishConfig` (toolchain `references/sharing.md`), and re-link any consumer that linked the
  old name. Commit it as its own `refactor(<folder>)`. Python packages keep their names: a git
  source has no namespace (repo-doctor `docs/links.md`).
- **TS libraries go to the GitHub Packages registry**, scope `@heygrady` (an org's repos use the
  org's scope, as neat-js does `@neat-evolution`). Yarn is set up for it in every repo: the
  `npmScopes` block in `.yarnrc.yml`, from the template.
- **Private repos get private packages.** GitHub sets a package's visibility from the repo it
  links to (`repository`); unlinked, it is private. Public is a future, explicit decision, to be
  worked out when it comes (owner, 2026-11-07); `vibes.json` `visibility` records it. The model
  is a shared library a repo subscribes to (e.g. the blog's), managing its own versions through the
  yarn contract (a `^` range, `yarn up`); for uv the same contract runs on git sources and tags.
  vibes-repo publishes its own tools to GitHub Packages this way, privately.
- **Python packages are a git source pinned to the version tag** (`<folder>@<version>`, which
  `vibes-publish version` already writes), with `subdirectory`: our private registry for now.
  The release is the push of the tag. Honest differences from a registry: no version ranges
  (you pin a tag); `uv.lock` pins the commit; two pins of different tags of one package (yours
  and a dependency's) conflict, and uv says so ("conflicting URLs"); auth is git credentials.
- **A private index may come later** (future, not yet set up): GitLab's free PyPI registry
  (private and works with uv today, but a second account and token) or Astral's pyx (uv-native,
  but beta behind a waitlist, and Astral is joining OpenAI). Switching is configuration:
  `vibes.json` `{ "crossRepo": { "pin": { "backend": "index", "index": "<name>" } } }`, then `pin` writes a
  named explicit `[[tool.uv.index]]` and a version range, and publishing becomes
  `uv publish --index <name>` with the token from the environment.
- **The token** is the owner's, at user level (`~/.yarnrc.yml` `npmRegistries`, or
  `YARN_NPM_AUTH_TOKEN` in CI), never in a repo. Python's git source uses the machine's git (ssh).

**A change that spans repos lands in the owner first:** commit it there, publish it, then the
consumer bumps in its own commit (`repo-doctor pin <name> --tag <new tag>`, or `yarn up`). While
both are moving fast, link instead and publish when it settles.

## Repos with no remote

Remotes are for repos with cross-repo customers (owner, 2026-11-07). A repo with no remote, or one
that opts out (`vibes.json` `publish.remote: "none"`), treats the remote and registry stages of
publishing as no-ops, with the reason printed (publish skill, The stages): its versions and tags are
local.

- **Nothing in it can be pinned from another machine.** `repo-doctor pin` says so and keeps the
  link: TS has no registry release (the registry step needs the github stage), and Python has
  no fetchable tag. A git source at the local checkout
  (`git = "file:///<path to its checkout>"`, by hand) pins and reproduces, but only on
  this machine; it becomes the ssh URL once the repo has a remote.
- **A customer in another repo is the reason to add a remote**: a private GitHub remote is the
  bridge. Adding one is the owner's call (stop list: outward-facing), so it goes in the repo's
  ticket as a question.

vibes-repo's own tools (code-rules, pkg-doctor, repo-doctor, git-hooks, publish, vibes-config)
are the standing exception: linked into every hot-branch customer (repo-create
[references/adopting.md](../repo-create/references/adopting.md), 1a), not listed by `links`. A
GitHub-mode customer pins them instead (above); `links` lists a pinned one when it is behind.

## Tickets: one home per fact

- **The owner repo holds the work ticket**: the code, the done-when, the log. The consumer holds
  a pointer: a ticket or a line in its own ticket saying what it waits on, the other ticket's
  id and path (`~/projects/<repo>/.devnotes/tickets/open/<id>.md`; grep the id if it moved), and
  what it does when that lands (bump, unlink). It does not copy the spec.
- **Our reach into a consumer repo is two things** (owner, 2026-11-09: we do not maintain those
  repos, except to fix the integration for a newly launched feature): (a) a pointer ticket, or a
  line on one of its existing tickets, plus a log line; (b) the integration work for a feature we
  just launched (the bump, the link, the wiring it needs). A consumer that is off spec under a
  changed skill fixes it itself: file it, do not do it, and do not triage for it (sorting its
  tests file by file is its agent's job). On its terms: read its `AGENTS.md` and its tracks'
  Now, leave in-flight work alone. A repo whose `AGENTS.md` restricts who writes there, or a
  rule in yours that keeps you out of it, gets a message instead (below).

## Ceremonies across repos

Each repo keeps its own; nothing is shared but the skills.

| Ceremony | Across repos |
| --- | --- |
| Commits | One commit pass per repo touched, from that repo's root: `cd` into it, then the usual Haiku brief. Push only where that repo's `AGENTS.md` says it pushes. |
| Board upkeep | Per repo: the brief names the repo, and each repo's board, track Now and log get only their own facts, with the other repo's ticket linked. |
| Publish and bump | The owner runs `publish`; then the consumer bumps in its own commit and closes or updates its pointer ticket. |
| Remove or rename a skill | A customer that links the checkout loses the skill at once, not at its next pin: file its pointer in the same round (the new name, or what replaced it), until it pins the skills package. |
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
