# Board

Open work, one row per ticket. Tracks in [README.md](README.md).

**Now:** football-scans is the focus. Next there: the rented-gpu manifest (in progress), then the rented-gpu splits after the live GPU runs. Here: the repo-survey standards tickets are all closed (2026-11-07); text-geometry is done and is the repo template; stock-vibes is adopted on its branch `chore/vibes-adoption` (not merged; waits on publishing the tools).

**Waiting on the owner:** the publish go-ahead and the package names ([261107-standards-publish-tools](tickets/open/261107-standards-publish-tools.md); it blocks the stock-vibes merge); cross-repo questions ([261107-standards-cross-repo](tickets/closed/261107-standards-cross-repo.md), final report): remotes for no-remote hosts, publishing vibes-repo's tools, scope renames; vibes-scheduler plan, seven decisions ([261108-standards-vibes-scheduler](tickets/open/261108-standards-vibes-scheduler.md)): prefer-5090 threshold, where the block store is built, shared host asset root, a second copy of the archive record, the Marker queue's home, scheduler home, local budget numbers.

## workflow

None open.

## standards

| Ticket | Summary |
| --- | --- |
| [261108-standards-vibes-scheduler](tickets/open/261108-standards-vibes-scheduler.md) | vibes-scheduler: portable jobs and asset sync across local, the 5090, RunPod and CI; plan drafted in project 05, owner read next |
| [261108-standards-package-policy-handover](tickets/open/261108-standards-package-policy-handover.md) | Hand package policy and pkg-doctor to vibes-package (plan and repo jobs live there; nothing moved) |
| [261108-standards-repo-doctor-split](tickets/open/261108-standards-repo-doctor-split.md) | Repo job: new-repo, gh and the vibes.json rule move out of pkg-doctor into a repo-doctor workspace (approved; defect fixed, split planned) |
| [261107-standards-publish-tools](tickets/open/261107-standards-publish-tools.md) | Publish code-rules, pkg-doctor, vibes-hooks, vibes-publish, vibes-config to GitHub Packages (private); owner go-ahead and names; blocks the stock-vibes merge |
| [261107-standards-code-rules-file-bytes](tickets/open/261107-standards-code-rules-file-bytes.md) | code-rules rule for files over a byte limit (stock-vibes' 1 MB gate), lockfiles and `.yarn/releases` exempt |
| [261107-standards-github-mode-for-vibes-repos](tickets/open/261107-standards-github-mode-for-vibes-repos.md) | Move vibes-repo and vibes-model to GitHub mode: PRs to `main`, customers pin versions instead of hotlinking; first trial PR from disk-upkeep |
| [261107-standards-tecmo-disk-burndown](tickets/open/261107-standards-tecmo-disk-burndown.md) | tecmo disk burndown: `docs/storage.md` designations, about 18 GB expirable scratch and research, leak fixes, duplicate caches (for tecmo's agent) |

## adoption

| Ticket                                                                 | Summary                                                    |
| ---------------------------------------------------------------------- | ---------------------------------------------------------- |
| [261106-adoption-stock-vibes](tickets/open/261106-adoption-stock-vibes.md) | Rebase stock-vibes on the standard, keeping its GitHub mode (adopted on its branch; open until it merges) |
| [261106-adoption-tecmo](tickets/open/261106-adoption-tecmo.md) | tools ready (steps 4-5 unblocked); owner questions open; step 8: deno task rename onto the command contract |

## Parked

| Ticket                                                                         | Summary                                   |
| ------------------------------------------------------------------------------ | ----------------------------------------- |
