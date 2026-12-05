---
title: Rebase stock-vibes on the standard, keeping its GitHub mode
status: closed
track: adoption
created: 2026-11-06
updated: 2026-12-04
---

stock-vibes seeded the standard (code organization, toolchain, quality tiers) but leans PR-centric:
two humans, GitHub issues for claims, PR -> CI -> merge in its `handoff` skill, ADRs with a
proposed/accepted gate. Owner (2026-11-06): stock-vibes "wants more GitHub ceremony, which is
opt-in and is not appropriate for most repos ... find the baby in that bathwater for how to do the
local agent style in addition to the GitHub PR+CI ceremony."

Owner (2026-11-06): "Rebase stock-vibes: Eventually. Parked ticket. We want this but stay on football scans as this is closer to the default we want. Relaxed. Single developer. Minimal repo and branch ceremony. stock-vibes is out of scope except for inspiration right now."

Also carries the code-rules switch: stock-vibes moves to the shared `packages/code-rules` copy when this unparks.

## Done when

- [x] stock-vibes links the shared skills; its `handoff` becomes GitHub mode on top of `work-loop`.
- [x] `skills/work-loop/references/github-mode.md` refined from what stock-vibes actually does.
- [x] Its ADR process and the "decided when written" model reconciled (two humans).
- [x] stock-vibes switches to the shared code-rules copy (moved from the code-rules ticket). On its branch `chore/vibes-adoption`, not merged.
- [x] Its local-agent path (trunk or worktree, commit-everything) works alongside PRs: worktree plus per-worktree hooks.
- [x] The stock-vibes branch `chore/vibes-adoption` merges (2026-12-04: stock-vibes `9698375`, Merge PR #77). Blocked on publishing vibes-repo's tools ([261107-standards-publish-tools](../closed/261107-standards-publish-tools.md)) and the access steps in `~/projects/stock-vibes.vibes-adoption/.devnotes/tickets/open/261107-repo-collaborator-access.md`.

## Log

- 2026-11-06: filed.
- 2026-11-06: parked by the owner (see quote above); not on the board's Now.
- 2026-11-06: reopened as next after text-geometry. Owner: "Tomorrow (next): stock-vibes."
- 2026-11-07: stock-vibes adopted on its branch `chore/vibes-adoption` (not pushed). Skills linked (relative links), `handoff` retired into GitHub mode, `record-decision` is the shared optional skill; shared code-rules, pkg-doctor, vibes-hooks, vibes-publish and vibes-config linked as portals, `tools/code-rules` removed; vibes-hooks plus a commitlint commit-msg hook; root scripts on the command contract; `vibes.json`; `ci.yml` and `release.yml` (changesets action around vibes-publish); `docs/workflow.md` rewritten; its ADR 0015 records it; AGENTS.md redone by agents-doctor. Its check, test and build are green.
- 2026-11-07: `github-mode.md` rewritten from stock-vibes (opt-in via `vibes.json` `publish.prs` and an AGENTS.md line; no review round, CI is the merge gate; branches and worktrees; issues optional; finish via vibes-publish release or gh; approval with several humans; collaborator access; setup). New optional skill `record-decision`. Also: publish skill and `release.md` (repaired a corrupted sentence, changesets/action v2 input names, `fetch-depth: 0`); cross-repo (GitHub-mode repos pin vibes-repo's tools on `main`; the GitHub Packages path); commands.md CI contract (`release:destinations` allowed, extra checks go inside `check`); `docs/adopting.md` (relative skill links and `yarn link -r`, disk-upkeep in the core list, worktree hooks, GitHub-mode adoption on a branch, Customers row).
- 2026-11-07: two tool bugs found and fixed: code-rules flagged the publish skill's own `release:destinations` script (now a contract script; test added); `vibes-hooks install` in a linked worktree repointed the main checkout's hooks (now sets `core.hooksPath` with `--worktree`; tests added). vibes-repo check and test green (261 TS tests).
- 2026-11-07: stays open until the stock-vibes branch merges (last done-when line).
- 2026-11-09: pointer for stock-vibes: the general operator primer now exists (vibes-repo `docs/operating.md`, linked by URL from the agents-doctor template), so stock-vibes' `docs/operating.md` can shrink to its specifics (collaborators, `docs/accounts.md`, R2/Neon data, its GitHub mode) plus that link ([261109-standards-operator-primer](../closed/261109-standards-operator-primer.md)).
- 2026-11-09: owner: "keep stock vibes on a branch as it is. I'm handling that." The merge and caomania's access steps are the owner's; this ticket closes when the branch merges.
- 2026-12-04: closed (completed). Backlog close-out ([triage report](../../reports/261204-backlog-triage.md)): last box landed, stock-vibes `9698375` Merge pull request #77 from `chore/vibes-adoption`; its AGENTS.md runs the shared skills.
