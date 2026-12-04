# Board

Open work, one row per ticket. Tracks in [README.md](README.md).


**Waiting on the owner:** a cross-package move in a commit plan lands whole or split ([261203-flow-commit-cross-package-moves](tickets/open/261203-flow-commit-cross-package-moves.md)).

## workflow

| Ticket | Summary |
| --- | --- |
| [261203-flow-commit-cross-package-moves](tickets/open/261203-flow-commit-cross-package-moves.md) | Flow commit plan: a cross-package move is split in two (owner picks whole or split); ignore rules hide new folders |
| [261109-flow-ceremony-automation](tickets/open/261109-flow-ceremony-automation.md) | Flow: take sub-steps out of the agent's view, hand back at checkpoints and surprises |

## standards

| Ticket | Summary |
| --- | --- |
| [261203-repo-doctor-link-pin-every-declarer](tickets/open/261203-repo-doctor-link-pin-every-declarer.md) | repo-doctor `link`/`pin` rewrite only some declaring workspaces (uv lock fails); `pin --latest` misses new tags |
| [261203-scheduler-self-resume-and-ghost-jobs](tickets/open/261203-scheduler-self-resume-and-ghost-jobs.md) | Scheduler: `--resume` for self-checkpointing jobs; flag ghost RUNNING jobs after a host reboot |
| [261111-standards-machine-disk-burndown](tickets/open/261111-standards-machine-disk-burndown.md) | Machine disk burndown: Chrome clones 88.8 GB and $TMPDIR leaks 19 GB (owner runs the deletes), snapshots, owner decisions |
| [261111-standards-test-tmpdir-leaks](tickets/open/261111-standards-test-tmpdir-leaks.md) | vibes-repo tool tests leak mkdtemp folders into $TMPDIR (flow, publish, repo-doctor fixtures and more) |
| [261111-standards-chrome-code-sign-clones-leak](tickets/open/261111-standards-chrome-code-sign-clones-leak.md) | Agent-launched Google Chrome leaks code_sign_clone folders (chrome-devtools MCP, tecmo web-fetch) |
| [261109-standards-ticket-review-rubric](tickets/open/261109-standards-ticket-review-rubric.md) | Review open tickets against the domain rubric; put the rubric where tickets are filed (review done; rubric home still to land) |
| [261108-standards-repo-doctor-split](tickets/open/261108-standards-repo-doctor-split.md) | Demux pkg-doctor in place: the repo half to repo-doctor, core package rules stay; layer tags (repo job; absorbs the old demux ticket) |
| [261109-standards-code-organization-demux](tickets/open/261109-standards-code-organization-demux.md) | Demux code-organization: the repo half stays, the package half joins split-file |
| [261109-standards-brand-extension-point](tickets/open/261109-standards-brand-extension-point.md) | Brand extension point and `vibes.json` `brands` (how a brand repo supplies kinds, templates, rules and ceremony steps) |
| [261108-standards-package-policy-handover](tickets/open/261108-standards-package-policy-handover.md) | Umbrella: package policy to vibes-package under the layer model (core rules stay here; the tickets above carry the work) |
| [261109-standards-agy-jobs-to-vibes-model](tickets/open/261109-standards-agy-jobs-to-vibes-model.md) | Move agy-jobs to vibes-model as a labeller-runtime skill (agy, codex, claude); pointer filed there |
| [261109-standards-agy-jobs-budget-table](tickets/open/261109-standards-agy-jobs-budget-table.md) | agy-jobs budget table per effort (medium runs 130-218 s, 19-28k thinking, healthy)  |
| [261109-standards-py-model-package-to-vibes-model](tickets/open/261109-standards-py-model-package-to-vibes-model.md) | pkg-doctor's py-model-package kind moves to vibes-model, after the brand mechanism; vibes-model owns an hf skill |
| [261108-standards-vibes-scheduler](tickets/open/261108-standards-vibes-scheduler.md) | vibes-scheduler: portable jobs and asset sync; plan drafted, needs research: storage vs jobs, one domain or two |
| [261107-standards-libraries-publish](tickets/open/261107-standards-libraries-publish.md) | Every workspace outside apps/ publishes; pkg-doctor rule done, only the text-geometry template left |
| [261108-standards-local-repos-feature-branch](tickets/open/261108-standards-local-repos-feature-branch.md) | Feature-branch hot branch for local-only repos; only the text-geometry template left |

## adoption

| Ticket | Summary |
| --- | --- |
| [261106-adoption-stock-vibes](tickets/open/261106-adoption-stock-vibes.md) | Rebase stock-vibes on the standard, keeping its GitHub mode (adopted on its branch; open until it merges, the owner's word) |
| [261106-adoption-tecmo](tickets/open/261106-adoption-tecmo.md) | Pointer: tecmo's adoption (steps 1-5 done; steps 6-8 are tecmo's own tickets); owner questions and a Customers row left |

## Parked

| Ticket | Summary |
| --- | --- |
| [261107-standards-devnotes-layout-check](tickets/closed/261107-standards-devnotes-layout-check.md) | code-rules check: no images, data or unknown top-level entries under `.devnotes/` (reopen when a repo drifts) |
| [261107-standards-merge-tool-config-into-vibes-json](tickets/parked/261107-standards-merge-tool-config-into-vibes-json.md) | Fold `pkg-doctor.json` and `code-rules.json` into `vibes.json` sections (a small win, not worth the churn now) |
