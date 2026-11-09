# Board

Open work, one row per ticket. Tracks in [README.md](README.md).

**Now:** football-scans is the focus. Here (2026-11-09): the open tickets were reviewed against the domain rubric ([261109-standards-ticket-review-rubric](tickets/open/261109-standards-ticket-review-rubric.md)): reworked, merged or closed per the review; next the layer-model work (the pkg-doctor demux, brands, the skills demuxes). Next there: the rented-gpu manifest (in progress), then the rented-gpu splits after the live GPU runs. Here: the repo-survey standards tickets are all closed (2026-11-07); text-geometry is done and is the repo template; stock-vibes is adopted on its branch `chore/vibes-adoption` (not merged; waits on publishing the tools).

**Waiting on the owner:** the stock-vibes merge, when its branch is ready (tools are published; [261106-adoption-stock-vibes](tickets/open/261106-adoption-stock-vibes.md), last box); how customers pin a version of the skills ([261107-standards-github-mode-for-vibes-repos](tickets/open/261107-standards-github-mode-for-vibes-repos.md), needs research); cross-repo questions ([261107-standards-cross-repo](tickets/closed/261107-standards-cross-repo.md), final report): remotes for no-remote hosts, scope renames; vibes-scheduler plan, seven decisions ([261108-standards-vibes-scheduler](tickets/open/261108-standards-vibes-scheduler.md)): prefer-5090 threshold, where the block store is built, shared host asset root, a second copy of the archive record, the Marker queue's home, scheduler home, local budget numbers.

## workflow

| Ticket | Summary |
| --- | --- |
| [261109-flow-ceremony-automation](tickets/open/261109-flow-ceremony-automation.md) | Flow: take sub-steps out of the agent's view, hand back at checkpoints and surprises |
| [261109-skills-orphaned-process-cleanup](tickets/open/261109-skills-orphaned-process-cleanup.md) | Clean up orphaned processes on sight: prevention first (jobs reap their children), then a kill recipe tied to the orphan test |

## standards

| Ticket | Summary |
| --- | --- |
| [261109-standards-ticket-review-rubric](tickets/open/261109-standards-ticket-review-rubric.md) | Review open tickets against the domain rubric; put the rubric where tickets are filed (review done; rubric home still to land) |
| [261108-standards-repo-doctor-split](tickets/open/261108-standards-repo-doctor-split.md) | Demux pkg-doctor in place: the repo half to repo-doctor, core package rules stay; layer tags (repo job; absorbs the old demux ticket) |
| [261109-standards-code-organization-demux](tickets/open/261109-standards-code-organization-demux.md) | Demux code-organization: the repo half stays, the package half joins split-file |
| [261109-standards-test-tiers-reabsorb](tickets/open/261109-standards-test-tiers-reabsorb.md) | Fold test-tiers into test-doctor; the root fan-out stays in toolchain |
| [261109-standards-package-kind-in-manifest](tickets/open/261109-standards-package-kind-in-manifest.md) | Record the package kind in the manifest (do with the brand extension point) |
| [261109-standards-brand-extension-point](tickets/open/261109-standards-brand-extension-point.md) | Brand extension point and `vibes.json` `brands` (how a brand repo supplies kinds, templates, rules and ceremony steps) |
| [261109-standards-local-secrets-ceremony](tickets/open/261109-standards-local-secrets-ceremony.md) | Local secrets: the keychain registration ceremony for every env-var secret (gh-repo section, a literal-token warning, `vibes-ci` vs `vibes-local`) |
| [261109-standards-operator-primer](tickets/open/261109-standards-operator-primer.md) | An operator's primer: what a session looks like from the human's side (first version in stock-vibes `docs/operating.md`) |
| [261108-standards-package-policy-handover](tickets/open/261108-standards-package-policy-handover.md) | Umbrella: package policy to vibes-package under the layer model (core rules stay here; the tickets above carry the work) |
| [261109-standards-agy-jobs-to-vibes-model](tickets/open/261109-standards-agy-jobs-to-vibes-model.md) | Move agy-jobs to vibes-model as a labeller-runtime skill (agy, codex, claude); pointer filed there |
| [261109-standards-py-model-package-to-vibes-model](tickets/open/261109-standards-py-model-package-to-vibes-model.md) | pkg-doctor's py-model-package kind moves to vibes-model, after the brand mechanism; vibes-model owns an hf skill |
| [261107-standards-github-mode-for-vibes-repos](tickets/open/261107-standards-github-mode-for-vibes-repos.md) | Customers pin a version of the skills (mechanism open; needs research); the PR ceremony itself is done |
| [261108-standards-vibes-scheduler](tickets/open/261108-standards-vibes-scheduler.md) | vibes-scheduler: portable jobs and asset sync; plan drafted, needs research: storage vs jobs, one domain or two |
| [261108-publish-unique-tag-names](tickets/open/261108-publish-unique-tag-names.md) | vibes-publish and pkg-doctor: folder names unique across apps/packages/tools, plan all tags before any version commit (track `tooling`) |
| [261108-standards-pin-same-tag-for-workspace-deps](tickets/open/261108-standards-pin-same-tag-for-workspace-deps.md) | pkg-doctor pin: pin a host release as a set (Python workspace siblings at one tag), and a tagged package's own pins must agree |
| [261109-standards-links-second-hop-visibility](tickets/open/261109-standards-links-second-hop-visibility.md) | `pkg-doctor links` and `cross-repo-link` follow a linked package's own links (split from the transitive-links ticket) |
| [261107-standards-code-rules-file-bytes](tickets/open/261107-standards-code-rules-file-bytes.md) | Repo check: what may be committed (size, data in `.devnotes`, unknown top-level entries); homed in repo-doctor; folds in the parked devnotes-layout-check |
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
| [261107-standards-devnotes-layout-check](tickets/parked/261107-standards-devnotes-layout-check.md) | code-rules check: no images, data or unknown top-level entries under `.devnotes/` (reopen when a repo drifts) |
| [261107-standards-merge-tool-config-into-vibes-json](tickets/parked/261107-standards-merge-tool-config-into-vibes-json.md) | Fold `pkg-doctor.json` and `code-rules.json` into `vibes.json` sections (a small win, not worth the churn now) |
