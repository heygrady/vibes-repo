# Board

Open work, one row per ticket. Tracks in [README.md](README.md).

**Now:** football-scans is the focus. Here (2026-11-09): the test-tiers rework (261109-test-tiers-slow-needs, closed) and the reports triage (16 reports folded into three new standards tickets). Next there: the rented-gpu manifest (in progress), then the rented-gpu splits after the live GPU runs. Here: the repo-survey standards tickets are all closed (2026-11-07); text-geometry is done and is the repo template; stock-vibes is adopted on its branch `chore/vibes-adoption` (not merged; waits on publishing the tools).

**Waiting on the owner:** the stock-vibes merge, when its branch is ready (tools are published; [261107-standards-publish-tools](tickets/open/261107-standards-publish-tools.md), last box); cross-repo questions ([261107-standards-cross-repo](tickets/closed/261107-standards-cross-repo.md), final report): remotes for no-remote hosts, scope renames; vibes-scheduler plan, seven decisions ([261108-standards-vibes-scheduler](tickets/open/261108-standards-vibes-scheduler.md)): prefer-5090 threshold, where the block store is built, shared host asset root, a second copy of the archive record, the Marker queue's home, scheduler home, local budget numbers.

## workflow

| Ticket | Summary |
| --- | --- |
| [261109-flow-ceremony-automation](tickets/open/261109-flow-ceremony-automation.md) | Flow: take sub-steps out of the agent's view, hand back at checkpoints and surprises |

## standards

| Ticket | Summary |
| --- | --- |
| [261108-standards-vibes-scheduler](tickets/open/261108-standards-vibes-scheduler.md) | vibes-scheduler: portable jobs and asset sync across local, the 5090, RunPod and CI; plan drafted in project 05, owner read next |
| [261108-standards-package-policy-handover](tickets/open/261108-standards-package-policy-handover.md) | Hand package policy and package tools over to vibes-package (revised for the layer model; nothing moved) |
| [261108-standards-repo-doctor-split](tickets/open/261108-standards-repo-doctor-split.md) | Repo job: split repo tooling out of pkg-doctor into a repo-doctor workspace (approved; defect fixed, split planned) |
| [261109-standards-pkg-doctor-demux](tickets/open/261109-standards-pkg-doctor-demux.md) | Demux pkg-doctor in place: the repo half goes to repo-doctor, the core package rules stay |
| [261109-standards-code-organization-demux](tickets/open/261109-standards-code-organization-demux.md) | Demux code-organization: the repo half stays, the package half joins split-file |
| [261109-standards-test-tiers-reabsorb](tickets/open/261109-standards-test-tiers-reabsorb.md) | Re-absorb test-tiers into toolchain, work-loop and test-doctor |
| [261109-standards-package-kind-in-manifest](tickets/open/261109-standards-package-kind-in-manifest.md) | Record the package kind in the manifest |
| [261109-standards-brand-extension-point](tickets/open/261109-standards-brand-extension-point.md) | Brand extension point and `vibes.json` `brands` (how a brand repo supplies kinds, templates, rules and ceremony steps) |
| [261107-standards-publish-tools](tickets/open/261107-standards-publish-tools.md) | Publish code-rules, pkg-doctor, vibes-hooks, vibes-publish, vibes-config to GitHub Packages (private); owner go-ahead and names; blocks the stock-vibes merge |
| [261107-standards-code-rules-file-bytes](tickets/open/261107-standards-code-rules-file-bytes.md) | code-rules rule for files over a byte limit (stock-vibes' 1 MB gate), lockfiles and `.yarn/releases` exempt |
| [261107-standards-github-mode-for-vibes-repos](tickets/open/261107-standards-github-mode-for-vibes-repos.md) | Move vibes-repo and vibes-model to GitHub mode: PRs to `main`, customers pin versions instead of hotlinking; first trial PR from disk-upkeep |
| [261107-standards-tecmo-disk-burndown](tickets/open/261107-standards-tecmo-disk-burndown.md) | tecmo disk burndown: `docs/storage.md` designations, about 18 GB expirable scratch and research, leak fixes, duplicate caches (for tecmo's agent) |
| [261109-standards-flow-hooks-report-snags](tickets/open/261109-standards-flow-hooks-report-snags.md) | vibes-flow `unhold` short form; optional commit-msg hook in vibes-hooks |
| [261108-publish-unique-tag-names](tickets/open/261108-publish-unique-tag-names.md) | vibes-publish and pkg-doctor: folder names unique across apps/packages/tools, plan all tags before any version commit (track `tooling`) |
| [261108-standards-pin-same-tag-for-workspace-deps](tickets/open/261108-standards-pin-same-tag-for-workspace-deps.md) | pkg-doctor pin: one tag for Python packages that depend on each other, and agree with a tagged link's own pins |
| [261108-standards-github-mode-hot-pr-branch](tickets/open/261108-standards-github-mode-hot-pr-branch.md) | GitHub mode: a shared hot PR branch, released per milestone and recycled (variant written; one box open) |
| [261108-standards-keychain-secrets-bin](tickets/open/261108-standards-keychain-secrets-bin.md) | Keychain secrets bin (`pkg-doctor gh secrets`): built and live-tested on vibes-package; waits on the VIBES_REPO_GIT_TOKEN rollout, then close |
| [261108-standards-local-repos-feature-branch](tickets/open/261108-standards-local-repos-feature-branch.md) | Local-only repos (text-geometry...) move to a feature-branch hot branch at their next ceremony |
| [261107-standards-libraries-publish](tickets/open/261107-standards-libraries-publish.md) | Every workspace outside apps/ publishes; pkg-doctor rule done, customers and template still to follow |
| [261107-standards-transitive-links-and-backends](tickets/open/261107-standards-transitive-links-and-backends.md) | `cross-repo-link` follows a linked package's own links; one Python build backend across linked packages |
| [261109-standards-domain-split-watch](tickets/open/261109-standards-domain-split-watch.md) | Domain-split watch: when a vibes-repo domain gets its own repo, and today's candidates (owner call pending) |
| [261109-standards-agy-jobs-to-vibes-model](tickets/open/261109-standards-agy-jobs-to-vibes-model.md) | Move agy-jobs to vibes-model as a labeller-runtime skill (agy, codex, claude); pointer filed there |
| [261109-standards-py-model-package-to-vibes-model](tickets/open/261109-standards-py-model-package-to-vibes-model.md) | pkg-doctor's py-model-package kind moves to vibes-model; vibes-model owns an hf skill (3 boxes open, pointer ticket first) |

## adoption

| Ticket                                                                 | Summary                                                    |
| ---------------------------------------------------------------------- | ---------------------------------------------------------- |
| [261106-adoption-stock-vibes](tickets/open/261106-adoption-stock-vibes.md) | Rebase stock-vibes on the standard, keeping its GitHub mode (adopted on its branch; open until it merges) |
| [261106-adoption-tecmo](tickets/open/261106-adoption-tecmo.md) | tools ready (steps 4-5 unblocked); owner questions open; step 8: deno task rename onto the command contract |

## Parked

| Ticket | Summary |
| --- | --- |
| [261107-standards-devnotes-layout-check](tickets/parked/261107-standards-devnotes-layout-check.md) | code-rules check: no images, data or unknown top-level entries under `.devnotes/` (reopen when a repo drifts) |
| [261107-standards-merge-tool-config-into-vibes-json](tickets/parked/261107-standards-merge-tool-config-into-vibes-json.md) | Fold `pkg-doctor.json` and `code-rules.json` into `vibes.json` sections (a small win, not worth the churn now) |
