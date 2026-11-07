# Board

Open work, one row per ticket. Tracks in [README.md](README.md).

**Now:** football-scans is the focus. Next there: the rented-gpu manifest (in progress), then the rented-gpu splits after the live GPU runs. Here: the repo survey is decided and ticketed (standards tickets below); text-geometry is done and is the repo template; next is stock-vibes.

**Waiting on the owner:** nothing.

## workflow

None open.

## standards

| Ticket | Summary |
| ------ | ------- |
| [261106-standards-release-versioning](tickets/open/261106-standards-release-versioning.md) | Versions from conventional commits; built (`packages/publish`), first real version landed in text-geometry (football-scans still open) |
| [261106-standards-ticket-lifecycle](tickets/open/261106-standards-ticket-lifecycle.md) | Parked reopen condition, completed/cancelled/superseded, reuse a ticket first |
| [261106-standards-side-quest-rule](tickets/open/261106-standards-side-quest-rule.md) | work-loop: file discoveries as linked tickets, keep going |
| [261106-standards-storage-safety](tickets/open/261106-standards-storage-safety.md) | Symlink preflight, unmounted archive is a blocker, verify before delete |
| [261106-standards-ratcheting-guard-tests](tickets/open/261106-standards-ratcheting-guard-tests.md) | Guard tests whose allowlist only shrinks (guidance) |
| [261106-standards-fragile-gates-ledgers](tickets/open/261106-standards-fragile-gates-ledgers.md) | Principles: no fragile gates, append-only ledgers |
| [261106-standards-ticket-template-additions](tickets/open/261106-standards-ticket-template-additions.md) | "Not doing" section and a spike template |
| [261106-standards-readme-whats-here](tickets/open/261106-standards-readme-whats-here.md) | Package README "What's here" section |
| [261106-standards-code-rules-init-message](tickets/open/261106-standards-code-rules-init-message.md) | code-rules: clearer Python `re-exports` message (after the CLI work) |
| [261106-standards-tree-identity-report](tickets/open/261106-standards-tree-identity-report.md) | Commit pass report names the tree id checked |
| [261106-standards-legacy-mode](tickets/open/261106-standards-legacy-mode.md) | Loose mode: Deno manifests, a baseline that only shrinks, rules off with reason and ticket, changed files (after the CLI work) |

## adoption

| Ticket                                                                 | Summary                                                    |
| ---------------------------------------------------------------------- | ---------------------------------------------------------- |
| [261106-adoption-stock-vibes](tickets/open/261106-adoption-stock-vibes.md) | Rebase stock-vibes on the standard, keeping its GitHub mode (next) |
| [261106-adoption-tecmo](tickets/open/261106-adoption-tecmo.md) | Onboard tecmo in loose mode, the legacy canary (planned; owner questions open) |

## Parked

| Ticket                                                                         | Summary                                   |
| ------------------------------------------------------------------------------ | ----------------------------------------- |
| [261106-standards-blocking-hooks-pr-ceremony](tickets/parked/261106-standards-blocking-hooks-pr-ceremony.md) | Blocking hooks, PR ceremony (reopen: collaborator or PR workflow) |
| [261106-standards-feature-branches-publish](tickets/parked/261106-standards-feature-branches-publish.md) | Feature branches in publish (reopen: first publish in a repo that pushes to a shared remote or registry) |
| [261106-standards-deno-first-variant](tickets/parked/261106-standards-deno-first-variant.md) | Deno-first toolchain variant (reopen: webgpu repo active) |
| [261106-standards-adrs](tickets/parked/261106-standards-adrs.md) | ADRs (reopen: decisions ticket logs do not hold) |
