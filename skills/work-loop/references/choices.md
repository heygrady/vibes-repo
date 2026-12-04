# What a repo declares

Every rule in the skills is in one of three states. A **default** applies to every repo on the
standard, and turning it off is declared. An **opt-in** is off until the repo declares it. A rule
**specific to one repo** stays in that repo's `AGENTS.md` or docs; the skills give it only as an
example ("e.g. tecmo"), after the general rule.

This page is the one list of the choices. Each line names where the repo writes the choice and
the skill that owns the rule. A repo's `AGENTS.md` names the opt-ins it has taken; nothing needs
a line for a default it keeps.

## Defaults, and how a repo opts out

| Default | Opt out | Owner |
| --- | --- | --- |
| A feature-branch hot branch; `main` moves only by merge, and the pre-push guard refuses a push to it | `vibes-hooks.json` `"protectedBranches": []` | work-loop (1a), toolchain |
| Commit hooks format, gate `check` and fast `test` within 60 s, and never block | `"block": true` blocks (an opt-in); `timeoutSeconds` changes the budget; `VIBES_HOOKS=off` for one commit | toolchain `references/hooks-and-versions.md` |
| Every code-rules and pkg-doctor rule runs | an `off` entry with a reason and a ticket (`code-rules.json`, `pkg-doctor.json`); a size exemption; a baseline in a legacy repo (loose mode) | code-organization, package-doctor |
| Orphan dependency checks | `pkg-doctor.json` `dependencies.exceptions`, each with its reason | toolchain `references/dependencies.md` |
| GitHub as backup and orchestration when there is a remote | `vibes.json` `publish.remote: "none"` (all of GitHub) or `publish.push: false` (no push) | publish |
| The "main by PR only" ruleset on every GitHub repo | none: a repo without GitHub has nothing to protect | gh-repo |
| Repos and packages are private | `vibes.json` `visibility: "public"` (a future, explicit decision) | cross-repo |
| Every workspace outside `apps/` is a versioned library | `vibes.json` `publish.strategy: "none"` (never versioned) | publish `references/contract.md` |
| Another repo's package is pinned to its published version | `repo-doctor link` per package while developing (no declaration; the `cross-repo-link` warning keeps it in view) | cross-repo |
| A Python pin is a git source at the version tag | `vibes.json` `crossRepo.pin.backend: "index"` (not yet set up) | cross-repo |
| No ML stacks, models or GPUs in the fast tier or CI | none; a test that needs them is slow-tier with its stated need, or an eval | test-doctor |
| The operator owns the dev servers | none | toolchain `references/apps.md` |
| A job reaps the processes it spawns; the finish kills this repo's orphans by the orphan test | `AGENTS.md` Rules names a process kept on purpose, or turns the sweep off | work-loop `references/processes.md` |
| Approval by default, stopping only for the stop list | the repo's `AGENTS.md` adds stop-list items; a floor it sets (memory, a raised disk floor) is a limit, not a stop | work-loop |
| A 7-day package age gate in `.yarnrc.yml` and on the machine, scopes routed to their own registry exempt | `vibes.json` `"ageGate": { "disabled": "<reason>" }` (the exemptions stay) | toolchain `references/sharing.md` |
| CI secrets come from the Keychain (`repo-doctor gh secrets`) | none for a repo with CI secrets; a repo without CI has nothing to set | gh-repo |

## Opt-ins, and where a repo declares them

| Opt-in | Declared in | Owner |
| --- | --- | --- |
| Pushing to a remote as a backup | the backup line in `AGENTS.md` (and `vibes.json` `publish.push`) | work-loop (6.8) |
| GitHub mode: PRs, CI, merge on green | `vibes.json` `publish.prs: true` and a line in `AGENTS.md`; the shared hot PR branch is that line's variant | work-loop `references/github-mode.md` |
| CI | `.github/workflows/`; it runs the CI contract and nothing more | toolchain `references/ci.md` |
| Versioning from git history | `vibes.json` `publish.strategy` (`tags` or `registry`; `none` is off) | publish |
| TS packages to GitHub Packages | `vibes.json` `publish.strategy: "registry"` and the root `release:destinations` script | publish, toolchain `references/sharing.md` |
| A deployed app | `vibes.json` `apps.<name>.host` | publish `references/contract.md` |
| Blocking commit hooks | `vibes-hooks.json` `"block": true` | toolchain `references/hooks-and-versions.md` |
| Turning the commit-msg check off (on by default: versions come from the messages) | `vibes-hooks.json` `"commitMsg": false`; the default `true` is the built-in strict conventional header, at most 100, and blocks (a `{ "command": ... }` still runs but repo-doctor warns: use `true`) | toolchain `references/hooks-and-versions.md` |
| Diagnostic reports to vibes-repo | `Diagnostics: on` in `AGENTS.md` | work-loop `references/diagnostics.md` |
| Decision records (ADRs) | `docs/decisions/README.md` and a line in `AGENTS.md` | record-decision |
| A slow tier, an e2e tier | the package: a `test:slow` script or `@pytest.mark.slow`; an app's `test:e2e` and `e2e/` | test-doctor |
| The Deno exception | the package's `deno.json` beside its `package.json`, and a README line saying which API | toolchain |
| Extras in the shared `.venv` | `AGENTS.md` says how to sync (`--extra`, `default-groups`, `--inexact`) | toolchain |
| A disk floor | none to choose: machine-wide for every repo (the number is in disk-upkeep); a repo may only raise it in `AGENTS.md` | disk-upkeep |
| An archive drive | the `.archive` link and `vibes.json` `archive`; then `archive-upkeep` applies | toolchain `references/storage.md` |
| Asset records under `.local/` | `docs/storage.md` and `.local/AGENTS.md`; then `local-upkeep` applies | disk-upkeep `references/asset-record.md` |
| A storage catalogue for tagging | the repo's `docs/storage.md` says where it is | disk-upkeep `references/asset-record.md` |
| Environments beyond `local` and `ci` (a worker, a cloud, a sync host) | `vibes.json` `environments`; commands declare what they do in each class | cli-feature (Explicit no-op) |
| Shared resources (a GPU, a memory budget, a store) | `vibes.json` `admission` and an `AGENTS.md` Shared resources bullet | agents-doctor |
| Nested `AGENTS.md` files | the folder, listed in the root's Layout | agents-doctor |
| Optional skills (`agy-jobs`, `record-decision`, `repo-create`) | read when the task comes up; not linked | skills catalog |

## Adding a rule

A new rule says which state it is in, in the skill that owns it, and gets a row here. A lesson
from one repo is written as the general rule first, with that repo as the example; what only one
repo needs stays there (cross-repo skill, Tickets).
