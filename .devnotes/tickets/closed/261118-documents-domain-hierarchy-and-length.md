---
title: "Documents as domains: hierarchy, length policy, routing; the doc-rework rig"
status: closed
track: documents
created: 2026-11-18
updated: 2026-12-25
---

Owner, 2026-11-18 (from a football-scans block-type session):

"We need them to enhance the document refinement skill, which optimizes documents for
organization and clarity of purpose and ease of comprehension, not for length. But also for
length. We need a length policy for documents that follows the code policy and applies those
domain grouping rules to our vibes-repo and other docs. This is a document refinement skill that
knows how to optimize skills so as to manage context overload and increase on-policy alignment."

"Skill standards: https://github.com/anthropics/skills/blob/main/skills/skill-creator/SKILL.md.
And we want to be respectful of the agent's context. We expect the hydrogen writer to focus on
writing really good docs that preserve the facts but optimize them to be well understood and easy
to use: well organized; clear how to read it (related ideas and details are grouped and ordered
well); clear how to update it (new ideas or details have a place to go); to the point; redirect
well."

"The key next innovation is bouncing out to other files. In packages we have features. It sets
up the hierarchy for promotion of code from a function to a feature to a package to a repo. We
need the same for skills ... the exact same for docs we keep in devnotes or package docs or readme
files. The docs hierarchy: {docs,skills,devnotes/*}/ ; references/*.md ;
references/*/README.md; references/*/*.md ; or maybe it should be promoted. A doc should also be
a good router and point to its neighbors when that's what would get an agent to the right places.
Breaking things out is about: 1. file-size: the why. Be respectful of the next agent that needs to
bloat their context with this file. Extra stuff belongs somewhere else. 2. domains: the how. We
use domain-driven and package-workspace-driven principles to organize these docs like they are
code and each doc is a module that exports functions. A document is organized to explain its
domain, why this document exists and what it teaches you, and also to route you to sub-domains or
connected domains in case you need to dig deeper or search wider."

"Delegate the document maintenance work to a sol agent to manage. Then use the rig they set up to
do some document updates: hydrogen writes or updates the doc; terra double checks that no facts
were lost, domain policy is followed; hydrogen does a second pass."

## Done when

- `docs/documents.md` has the hierarchy, promotion rules (when a section becomes a reference,
  a reference a folder with a README, a folder its own skill/doc) and a length policy that mirrors
  the code policy (code-organization / split-file thresholds read for documents), plus the
  router duty (purpose, what it teaches, where neighbours are).
- `doc-rework` runs the rig: hydrogen writes, terra audits (facts kept, domain policy followed),
  hydrogen second pass; sol manages; checked against the skill-creator standard.
- First updates through the rig (queue below), each with its terra audit report.

## Update queue (from the football-scans block-type session)

1. (DONE 2026-11-18, see Log) `label-rig` skill (and `label-dataset` where it fits): mining policy. Owner, 2026-11-18:
   "Beautiful! This is the correct policy and vibes-repo should record it" for: a mining pool is
   bought only after the label policy is settled against the datasets it must agree with and the
   page miner is calibrated (rounds read in the main session); mining a cell that is a policy
   difference only adds labels that disagree again. Also: a holdout is shared with the
   downstream model's test split, so an upstream model never trains on the pages the downstream
   scoreboard reads (football-scans ticket 261118-block-type-role-policy-review).
2. Whatever the survey finds worst first in `skills/` (the manager's call). Surveyed 2026-11-18
   (terra read, full list in football-scans `.local/work/doc-rework-261118/survey.md`). Queue,
   worst first, each a split to `references/` unless noted:
   1. `toolchain/references/commands.md` (476 lines): CI, formatter scope and app commands.
   2. `agent-workers/SKILL.md` (216): sandbox and launcher mechanics out of the worker path;
      its own 8 h default vs the table's "60 min" (fix first).
   3. `agy-jobs/SKILL.md` (192): execution-space and quota rules out, path forward.
   4. `work-loop/SKILL.md` (219): shared-branch coordination out of the main path.
   5. `disk-upkeep/SKILL.md` (205): agent state and machine cleanup out.
   6. `work-loop/references/github-mode.md` (276): portability diagnosis and GitHub setup.
   7. `toolchain/references/sharing.md` (197): dependency age gate and registry setup.
   8. `cross-repo/SKILL.md` (199): rework duplicated pin mechanics and publication detail.
   9. `toolchain/SKILL.md` (196): rework repeated contracts, hidden shell guidance.
   10. `code-organization/SKILL.md` (196): enforcement mechanics to a reference.
   Fixes first (a decision each, then no loop): `cross-repo/SKILL.md:73-75` (pin both Python
   siblings) vs `toolchain/references/sharing.md:156-157` (siblings come from the same commit,
   nothing more to declare); `work-loop/SKILL.md:81-84` (`main` moves only by merge) vs
   `work-loop/references/github-mode.md:27-29` (notes may be pushed straight to `main`);
   `agent-workers/SKILL.md` 8 h default vs 60 min (lines 25-27, 165, 182); the 15 GiB floor in
   `disk-upkeep/SKILL.md:20-24` and `work-loop/SKILL.md:30-31` (one home).

## Log

- 2026-11-18, sol manager (Codex), preflight: read vibes-repo's AGENTS.md, this ticket and track,
  docs/documents.md, doc-rework, code-organization, split-file, work-loop, agent-workers and
  delegate. Anthropic's linked skill-creator standard was fetched successfully. Existing tree
  is on `fix/worker-turn-limit`; no branch switch, stash or merge performed.
- **RED — stopped under the owner's explicit instruction.** From vibes-repo,
  `uv run python -m rig_core.worker --help` exits 1:
  `/Users/heygrady/projects/vibes-repo/.venv/bin/python: Error while finding module specification for 'rig_core.worker' (ModuleNotFoundError: No module named 'rig_core')`.
  Root pyproject.toml depends on vibes-scheduler and vibes-config, not rig-core. The prerequisite
  in skills/agent-workers/references/onboarding.md is therefore missing. No hydrogen or terra
  turn was launched; no policy document was edited; no audit or reader test ran.
- Unblock: make rig-core available to the launcher in vibes-repo. A candidate command to verify
  with vibes-model's existing workspace environment, while keeping the working directory here:
  `uv run --project /Users/heygrady/projects/vibes-model --package rig-core python -m rig_core.worker --help`.
  This alternate invocation has **not** been run: the owner required stopping at the blocker.
  A permanent installation should follow agent-workers onboarding / cross-repo policy rather
  than a hand-edited import path. Worker state/cache write permissions will still need proving
  when an actual turn starts; they have not been tested.
- No provisional policy decisions or fact-preservation claims made. The current policy's
  no-numbers language and skill's docs/ dependency / Claude-manager wording are inputs to the
  pending rig, not silently corrected here. Code thresholds read: 300 warning, 500 failure;
  split-file bands 300–500, 500–1,000, 1,000–3,000, 3,000+; AGENTS.md's existing SKILL.md budget
  is under 200 lines. Document equivalents remain undecided.
- Queue unchanged: first the two policy docs through the rig, then owner-approved label-rig /
  label-dataset mining and shared-holdout update (including the open calibration diagnostic),
  then survey skills/ and queue the worst documents. Survey not performed because of the stop.

## Snag: rig-core not in vibes-repo's environment (2026-11-18)

vibes-repo's relays (`.claude/agents/hydrogen.md`, `terra.md`) run `uv run python -m
rig_core.worker`, but rig-core is not a dependency here (`ModuleNotFoundError`). Workaround (off
policy, named): `uv run --project ~/projects/vibes-model --package rig-core python -m
rig_core.worker ...` from the vibes-repo root (verified `--help`). Fix: link or pin rig-core into
vibes-repo per the cross-repo skill, or have the relays say how to reach it.

### Resume and second snag: runtime sandbox permissions

- Owner explicitly verified the workaround and directed its use for every launcher operation;
  dependency repair is out of scope in this pass. Sol confirmed workaround `--help` exits 0.
- Actual initial terra ledger/diagnosis launch, from vibes-repo:

  ```sh
  uv run --project /Users/heygrady/projects/vibes-model --package rig-core python -m rig_core.worker terra --brief /private/tmp/vibes-documents-rig-261118/terra-01.md --out /private/tmp/vibes-documents-rig-261118/terra-01.json --detach
  ```

  Exits 1 before the worker starts:

  ```text
  worker failed: TransportClosedError: Codex process closed stdout. stderr_tail=WARNING: proceeding, even though we could not create PATH aliases: Operation not permitted (os error 1)
  Error: Operation not permitted (os error 1)
  ```

  No result JSON was created. Hydrogen was not started. The scratch brief asks terra only for
  original copies, fact ledgers, diagnosis and blind-reader question sets for the two policy
  documents; no live document edits were authorized to that worker.
- Quota prerequisite command also exits 1:

  ```sh
  uv run --project /Users/heygrady/projects/vibes-model --package rig-core rig-core quota
  ```

  It reports `Operation not permitted` writing
  `/Users/heygrady/.cache/rig-core/quota/agy.35672.8373281152.tmp` and
  `/Users/heygrady/.cache/rig-core/streams/codex.lock`.
- **Required unblock:** run this manager in a session whose permissions allow the launcher's
  runtime state writes under `/Users/heygrady/.cache/rig-core` and the signed-in Codex/agy CLI
  runtime state directories. The cache paths above are proven denials; the Codex error does
  not name its denied path, so the exact additional runtime path is not yet verified.
  Current session cannot request escalation (`approval_policy=never`); no permissions or
  worker settings were changed and no sandbox bypass attempted. Verifying `--help` alone is
  insufficient: both quota and an actual worker turn must succeed in the unblocked session.
- Stopped under the owner's original explicit rule. Updated only this ticket, the documents
  track Now and today's log. No provisional policy choices, policy edits, fact audit, reader
  tests, commits or push. Queue remains the two policy docs, mining/shared-holdout item 1,
  then a read-only skills survey and queued future reworks. This turn did not run the survey.
- Discovered for the next manager: `skills/label-rig` and `skills/label-dataset` do not exist
  in vibes-repo; the open calibration diagnostic points to their owning vibes-model package.
  Resolve their owning paths before queue item 1; do not create duplicate skill owners here.

## Resolution of the snag (owner, 2026-11-18)

Owner: "linking rig-core into vibes-repo ... is likely a circular dependency to avoid. I feel
like the correct option is to run it from this repo since we all are using football-scans as the
home base." So the rig runs from football-scans' root: its `.agents/` sandbox already lists
`~/projects/vibes-repo` as writable for codex and agy workers (`.git` closed). The manager is a
Claude agent (Sonnet, the skill's default), because a sandboxed Codex worker (sol) cannot launch
workers itself (`Operation not permitted`, quota cache unwritable). No rig-core link in
vibes-repo; the `--project vibes-model` workaround is retired. vibes-repo commits come from a
commit pass in vibes-repo.

## Log (rig run, 2026-11-18, Claude manager from football-scans)

- Rig ran from football-scans (Resolution above): hydrogen wrote `docs/documents.md` and
  `skills/doc-rework/SKILL.md` as scratch candidates (outline decided by the manager in the
  brief), terra audited, hydrogen made a second pass, the manager installed both live
  (uncommitted). Scratch: football-scans `.local/work/doc-rework-261118/`.
- `docs/documents.md`: hierarchy and promotion ladder (section -> references/*.md ->
  references/<domain>/README.md + files -> own skill or doc folder, mirroring function ->
  feature -> package -> repo), the router duty, and a length policy mirroring the code policy.
  **Provisional decisions** (the owner gave no numbers): the thresholds 300 warn / 500 split or
  recorded exemption / SKILL.md under 200 (AGENTS.md budget) with 500 the skill-creator's ideal
  maximum; a TOC past 300 lines for every document; the README-of-a-reference-folder row in the
  Kinds table; demotion of a one-file folder; no stubs after a move. Terra's remaining
  yellow: "aim well under 300" beside "never a target" reads as tension (it mirrors the code
  policy's "aim well under 300"); left, for the lead to read.
- `skills/doc-rework/SKILL.md`: rig roles (hydrogen writes, terra audits, hydrogen second pass,
  Claude manager; sol cannot manage), where it runs, the diagnosis and audit check the domain
  policy, a skill-standard section. Lead installs, formats and commits (restored after the audit).
- Item 1 landed in vibes-model (the label skills live there, not in vibes-repo):
  `skills/label-rig/references/mining-pool.md` (new), one line in `label-rig/SKILL.md` section 7,
  one line in `label-dataset/references/label-policy.md`. Provisional: "rank candidates by missing
  labels, not by disagreement alone" (a reading of the rule). vibes-model needs its own commit
  pass. The open calibration diagnostic (Snag note) is not done in this pass.
- Terra audit: low-effort terra did not finish atomic item-by-item verdicts (ledgers stayed
  drafts of 70 and 77 items); its verified findings were fixed or ruled on (see report). The
  manager's own diff of removed lines found nothing lost. Worth recording for the rig: terra
  low needs a narrower brief (ledger and audit as separate turns, one document each).

## First rig run (Sonnet manager, 2026-11-18): yellow

Done: docs/documents.md (hierarchy, promotion ladder, router duty, length policy mirroring the
code policy, provisional numbers), skills/doc-rework/SKILL.md (rig roles, runs from football-scans,
Claude manager), vibes-model label-rig `references/mining-pool.md` + label-dataset policy line.
Rig lesson: terra low never finished its kept/changed/moved/dropped audit on a whole document; brief
the ledger and the audit as separate turns, one document each (next run). The manager diffed the
removed lines itself: no rule, number, name or command lost. Lead probe: mining-pool.md matches the
owner's words. Fixes to settle before reworks (from the survey): cross-repo vs toolchain sharing on
Python siblings; work-loop vs github-mode on pushing notes to main; agent-workers' 8 h vs 60 min
limit; the 15 GiB floor's two homes.

## Restart (Sonnet manager, 2026-11-18): decisions

Owner: "delegate again to the sonnet agent... work out the kinks and make decisions." Decided:

1. **Python siblings pinned together** (cross-repo wins; `toolchain/references/sharing.md` fixed to
   point there): the pinning trap was an observed failure ("conflicting URLs"), the sharing claim
   was an untested assumption.
2. **`main` moves only by merge** (work-loop 1a wins; github-mode's "notes may skip the PR"
   removed): one baseline in every repo, and the pre-push guard refuses `main` anyway.
3. **Worker turn limit is 8 h, the default and ceiling** (agent-workers table fixed): matches
   `worker_policy.py` (`DEFAULT_MINUTES = 480`) and the owner's "unforced error" ruling; so reruns
   here use the default, never a short `--minutes`.
4. **The 15 GiB floor lives in `disk-upkeep` only**; `work-loop` (SKILL, resources, choices) now
   point to it without the number: one home per fact.

## Restart: the ten reworks (Sonnet manager, 2026-11-18): yellow

Run from football-scans with `skills/doc-rework/scripts/rig.py` (scratch
`.local/work/doc-rework-261118b/`): terra ledger and hydrogen outline+rewrite together, terra audit,
hydrogen second pass, terra re-audit, each its own turn. Every skill committed on
`fix/worker-turn-limit`. Lines before -> after (main file; references new):

| Skill / file | Before | After (new references) |
| --- | --- | --- |
| toolchain/references/commands.md | 476 | 271 (ci 146, formatter-scope 66, apps 59) |
| agent-workers/SKILL.md | 216 | 103 (sandbox 102, launcher 63) |
| agy-jobs/SKILL.md | 192 | 169 (quota 38) |
| work-loop/SKILL.md | 219 | 203 (hot-branch 49, worktree 65) |
| work-loop/references/github-mode.md | 275 | 224 (portability diagnosis moved to worktree.md) |
| disk-upkeep/SKILL.md | 205 | 135 (agent-cli-state 28, designations 59, survey 28, archiving 27) |
| toolchain/references/sharing.md | 198 | 203, routes only (one domain, under 300) |
| cross-repo/SKILL.md | 199 | 137 (linking-and-pinning 48, publishing 62) |
| code-organization/SKILL.md | 196 | 186 (enforcement 51) |
| toolchain/SKILL.md | 198 | NOT installed (candidate 209: a router table, longer than the original) |

Decisions (one line each):

- toolchain/SKILL.md not installed: three rounds made it longer for a router-only gain; the
  commands split already took the weight. Lead may revisit.
- Dated quotes and incident stories dropped where the rule stays (policy rule 4): agent-workers
  (60-minute sol incident, the hydrogen-rewrite incident, the 2-8 h cleanup quote), disk-upkeep
  (535 MB and 1 GB incident magnitudes, two owner endorsements), cross-repo (dated attributions),
  work-loop (the dated report quote), github-mode and code-organization (one incident each).
  Ledger audits found no rule, number, command or name lost in any of the ten.
- My own error, caught by the audit: a ruling that narrowed "Nobody merges by hand" was built on
  the auditor's reading of an inherited contradiction; the original is coherent, so the original
  wording was restored in work-loop. github-mode still has the inherited tension (the hand steps
  "stay as the fallback" beside "the command merges"); left as in the original, for the lead.
- Inbound links fixed by script and grep: ci/apps/formatter-scope headings (toolchain, work-loop,
  gh-repo, test-doctor, repo-create, git-hooks docs), github-mode "Access for collaborators" ->
  "Access and repo setup", agent-workers' state pointer.
- Reader tests (loop steps 3 and 9) skipped for these routine splits: the audit, the `lost`
  script and the link check found every real problem; the reader tests stay for policy pages.
- football-scans pins an older rig-core whose detached default is 60 minutes (the source says 480):
  `rig.py` passes `--minutes 480` itself. Bumping the pin is the lead's.

Kinks fixed in `skills/doc-rework/SKILL.md`: auditor one job per turn and the ledger run beside
the rewrite; the scripted rig (`scripts/rig.py`); the `--minutes` pin trap; the inbound-link list
from the script, not the writer; do not install a longer candidate; never rule from an auditor's
"contradiction" without reading the original; reader tests optional.
- 2026-12-04: triage 2, size L if restarted, no boxes left. The `doc-rework` skill exists (`skills/doc-rework/`) and the ten-skill rework above landed; nothing is waiting but a decision. Owner to decide: restart the document-domain work once worker permissions allow, or park it with `Reopen: worker permissions allow a helium writer`? (Asked earlier today, no answer yet.)
- 2026-12-04: the blocker (a Codex-driven manager session whose sandbox could not write `~/.cache/rig-core` and Codex runtime state, with `approval_policy=never`) is likely cleared: terra workers ran through Claude relays today (stock-vibes probe, commit 6365795). Restarting is a theme of its own, the owner's call.

## Closed 2026-12-25

The owner restarted this work with a wider goal: "review and make changes do our document review
guides so that they result in truly better documents when we follow them", and "Earlier version of
the document editing guides are all twisted up about not trying to lose facts. That invariably made
documents worse or ended up undoing the value of the edits."

- **Hierarchy, promotion and length** moved from `docs/documents.md` to
  `skills/doc-rework/references/good-documents.md`, with the same thresholds. `docs/documents.md` is
  gone.
- **The rig changed.** The fact ledger, the audit for lost facts and the second audit are gone. A
  checker compares the draft with the source and reports only what is wrong or has no source; what
  was left out is a cut list that the lead reads once.
- **New:** a content review step, and a page that says what a good document of each kind is.
- **How it was tested:** `docs/field-notes.md`, 2026-12-25.
- **Left:** the survey of the rest of `skills/` and `docs/`, in the documents track. The
  `toolchain/SKILL.md` rework was never installed and is part of that survey.
