# Field notes

What works and what does not, as the standard is used. Dated, newest last. Each lesson that
changed a skill says which.

## 2026-11-06: bootstrap, example-ml as first customer

**Works**

- *Haiku commit pass in example-ml.* Three clean commits by scope, symlinks committed as
  links, format/check/test re-run and green, about 25 s.
- *Trunk with many agents.* Another agent committed its own documents-track work in the middle of
  the session; nothing collided.
- *`vp fmt` does not follow the skill symlinks*, so customers' formatters leave vibes-repo alone.
- *The finish found real problems.* `yarn check` had been red on `main` since 2026-11-05 (a dead
  `rg.UPLOAD_PARTS` assignment in example-ml's `gpu_host.py`) and 122 commits had never been
  pushed. Both fixed in the first loop run. Running check and push every time is what catches these.

**Does not work (yet)**

- *The coordinator re-checked and reworded a Haiku commit body* (vibes-repo, last bootstrap
  commit). Not worth it. Owner (2026-11-06): "Do not alter commit bodies manually ... The contract
  is 'Haiku low made this commit and no one double checked it' ... we trust that haiku is
  capable." Changed `commit-everything`: every commit carries a `Committed-by:` trailer naming the
  model and effort, and good enough is the bar. Changed `work-loop`: delegates run at low effort
  and their commits are not re-checked.
- *Over-briefed delegates.* The coordinator wrote long briefs with the grouping spelled out. The
  owner's practice is one line: "get everything in this repo committed using atomic conventional
  commits by package". The skill should carry the guidance and the brief should stay short. Changed
  `work-loop`: the table of delegate briefs. Next: try the bare one-line brief and record it here.
- *Coordinator doing ceremony itself.* The first session wrote ticket, board and log edits by hand.
  Owner (2026-11-06): "offload most ceremony tasks to the haiku agents for conventional commits
  and sonnet agents for managing the board." Added `board-upkeep`; `work-loop` now delegates both.
- *Rule-heavy tone.* The first drafts led with "never" lists. Owner: skills "should really trust
  the agents, be nice and guide people to the happy path." Rewrote `commit-everything` and
  `board-upkeep` happy-path first, with the reason next to each caution; trimmed `work-loop`.
  `code-organization` and `toolchain` followed the same day: a happy-path section first, a reason
  beside each rule.

**Still unverified**

- Other agents (Codex, agy) are not tested, by choice: Claude is the mainline. `AGENTS.md` asks
  one to log whether the skills loaded when it next opens a repo.
- Claude Code is confirmed: it loaded the per-skill symlinks
  from example-ml's `.agents/skills/` mid-session
  (`.devnotes/tickets/closed/261106-adoption-skill-links-load.md`).

## 2026-11-06: second pass, ceremony delegated

**Works**

- *The bare one-line brief.* Haiku given only "get everything in this repo committed using atomic
  conventional commits by package" found `commit-everything` itself, ran format/check/test and
  made clean commits in both repos (2 in example-ml, 6 here). Briefs can stay one line.
- *Sonnet board upkeep from a short brief*, in parallel across two repos, about 20 s each; no
  collisions with other agents' devnotes edits.
- *Claude Code loads per-skill symlinks* and picks up new ones mid-session.

**Does not work (yet)**

- *Partial link checks.* The Sonnet upkeep agent checked only the links it wrote, and the
  coordinator ran the full check anyway. Same lesson as the commit body: trust the delegate, and
  let a later pass catch a stray broken link.
- *Push is easy to drop.* Haiku correctly does not push; the coordinator has to remember the
  backup push after the commit pass.

## 2026-11-06: third pass, the commit contract and code-rules

- *The brief names the skill.* Owner: "Use the commit-everything skill to get everything committed
  using atomic conventional commits by package." The skill now opens with the situation (any
  number of agents in any state), the promise (everything committed, by package, good enough,
  nothing moved) and the edges. Commits need only the code; intent lives in `.devnotes/`. Grouping
  stops at whole files: no surgical splitting inside a file. Small files keep collisions rare.
- *code-rules through `yarn link`.* `yarn link` alone writes only a `resolutions` entry with a
  `portal:` path; the customer also needs a devDependency (`"@heygrady/code-rules": "*"`) and
  `--private` for a private package. Node runs the linked `.ts` bin fine (the link resolves outside
  `node_modules`). The CLI checks the directory it runs in.
- *First run in example-ml:* 5 errors (4 deep imports into `corpus_units` and
  `keyed_sources`, one 601-line test file), 13 warnings. Imports fixed by widening the two entry
  files; the test file exempted with a reason until block-store is quiet. Gap: `tools/rented-gpu`
  is scripts without a manifest, so the check does not see its two largest files.

## 2026-11-06: fourth pass, split-file and the hot branch

- *`split-file` skill* written from the owner's earlier notes in an earlier physics repo
  (`docs/domain-organization.md`; the risks-and-pitfalls notes of projects 128 and 130: split-file
  trap, barrel trap, mixed-file rewrite creep, cycles, fake autonomy), plus size tiers (550 vs
  6,000 lines are different jobs), the feature-folder vs package test, and Python-specific traps
  seen in example-ml (module state assigned from outside, files shipped to a host).
- *Hot branch, not trunk.* Owner: "we're all working on a hot branch and we all agree on how to
  schedule the branch lifecycle." Big changes are repo jobs, scheduled like RunPod, heavy-local
  and Tailscale jobs, with REPO JOB lines in the log. Worktrees are for the rare exception.
- *First scheduling call:* the block-store test split ran at once (track quiet); the two
  rented-gpu files waited, because two live `gpu_host.py` runs had `rented_gpu.py` loaded.
- *First split by a Sonnet agent* (example-ml `test_block_store.py`, 601 lines): 15 test files,
  largest 104, 38 tests before and after, exemption removed. Its feedback went into `split-file`:
  a multi-module test goes with the module whose result it asserts, run the linter's autofix after
  a move, count tests before and after, moved tests need no caller updates.

## 2026-11-06: fifth pass, pkg-doctor and diagnostics

- *pkg-doctor* (manypkg in spirit, for Yarn + uv hybrids): check, fix, new. First run on
  example-ml found only `tools/rented-gpu` (no manifest) and a missing README; on itself it
  caught its own missing README. New names and build backends copy the repo's siblings, so the
  tool follows each repo's conventions instead of imposing one.
- *The setuptools trap*, found by testing before handing the fix to an agent: a uv member with no
  `[build-system]` makes uv build it with setuptools once the root depends on it, and `uv sync`
  fails for everyone. `[tool.uv] package = false` (a virtual member) registers it safely. Now a
  pkg-doctor error and a migration note. Worth testing destructive-looking fixes in scratch first.
- *Diagnostics turned on in example-ml:* every agent files a report in `.devnotes/reports/`
  here after each task. Owner: "Diagnostics is opt in but it's the best way to improve the
  policy, as it's right now not imagining every real world use case."

## 2026-11-06: sixth pass, triage and set-it-and-forget-it

- Owner: red is usually a normal goof, so **just fix it**; ticket what is hot onto the track that
  holds it; raise the alarm only when it is broken for real. Written into work-loop step 3 and
  `references/triage.md`, with a short test audit for your own tests.
- What it corrected: I had deferred the rented-gpu splits correctly (two live GPU jobs load the
  files) but treated "who will pick it up" as my problem. The answer is a bullet in the holding
  track's Now (paddle-ocr here); its agent sees it at its own board ceremony. No watchers.
- Diagnostic reports keep paying off: a Haiku commit pass flagged the missing scope for skill
  links and the unstated trailer effort, both fixed in commit-everything the same hour.

## 2026-11-06: one place for tests

- Owner: "We need to pick the policy and make package doctor fix it." Picked `tests/` at the
  workspace root, mirroring `src/`, for TS and Python alike: pytest's and Rust's convention, one
  place agents always look, and tests never land on a JS export path or in a build. Not `test/`,
  `__tests__/` or colocated.
- pkg-doctor: `tests-layout` (fixable) replaces the earlier "accept any location" fix; `fix` moves
  stray tests, rewrites relative TS imports and mocks, and leaves Python tests with relative imports
  in place with the reason.

## 2026-11-06: test-doctor, docs/ and the alarm

- Owner: really broken means **stop and tell the operator**, with a message they can forward to
  the owning track's agent ("Please pass this message to the foo track agent..."). Triage reference
  updated with the template.
- Owner: tests need a design goal, and the goal is written down: each package gets `docs/`
  mirroring `src/` (`docs/foo.md`, `docs/foo/bar.md`). New `test-doctor` skill sorts tests into
  keep, document, merge or drop, fix; no chasing coverage. It is step 2 of the finish now.
- pkg-doctor warns on a workspace with no `docs/` (not fixable; the content is the point).

- Low-effort commit passes skipped `yarn check`/`yarn test` when the diff looked like docs (once
  with another agent's block-store code in it), and skipped the diagnostic report. Both are now
  stated as required in commit-everything; the checks were green when run afterwards.

## 2026-11-06: commit hooks and test tiers

- Owner: "Adopt commit hooks for this and make slow tests a standard gate with a skill", with
  hooks that are fast, quiet, format and commit formatting with a standard message, and surface
  errors and warnings; the commit agent fixes the easy stuff and elevates per triage.
- Built `packages/git-hooks` (`vibes-hooks`): pre-commit formats staged files in the working tree,
  runs check and fast tests in parallel within 60 s, once per tree (a tree-hash cache, so a pass
  of eight commits checks once), and prints one line per gate; post-commit commits the formatting
  as `style(<scope>): format`. Surfaces, does not block, because red work is still committed.
- New `test-tiers` skill: `@pytest.mark.slow` and `*.slow.test.ts`, deselected by default,
  `yarn test:slow` as a gate at the finish, before a release and in test-doctor, run by a delegate.
- Diagnostics: the reports were used (both addressed), but nothing made anyone read new ones. Any
  agent starting work in vibes-repo now sweeps unaddressed reports first.

- Four Haiku-low commit passes in a row skipped the diagnostic report, even once it was step 8.
  What a low-effort delegate does is the brief, not the skill's later steps. Fix: in
  `Diagnostics: on` repos the brief ends with "then write the diagnostic report" (work-loop,
  Delegate the ceremony; example-ml `AGENTS.md`).

- Versioning (2026-11-06): the owner wanted lerna's conventional-commit autoversioning in
  changesets' shape. What worked: deriving the changeset files from git instead of appending to
  them (idempotent, so concurrent agents and skipped hooks cannot drift them), path-based package
  matching (lerna's rule) instead of scopes, and a post-commit follow-up commit like the format
  pass. What did not fit: changesets cannot see uv members, and a top-level changeset naming one
  makes `changeset version` throw; they live in `.changeset/python/`, which changesets skips.
  The owner's vocabulary (version, release, publish) arrived mid-build and renamed the package
  and commands; settle words before naming code.

- A brief asked board-upkeep to quote the owner's filter in all 13 survey tickets; the delegate rightly called it noise. Quote a decision once, in its record, and link to it.

- Three commit passes reported "the skill does not say where a cross-repo report goes" while two places said it. Low-effort agents doubt an instruction that looks like an oversight (leaving a file uncommitted); say plainly that it is by design.

## 2026-11-06: diagnostics triaged, narrowed and given a retention rule

- Owner: "decide if we still want those diagnostic reports or if they are no longer finding useful
  stuff ... update the policies to keep the reports from getting out of hand"; earlier, "don't add
  ceremony where we write something no one will ever care to read."
- *Where they paid off:* working agents and skill-driven delegates on skills new that day.
  Six test-doctor passes gave that skill about ten changes; one package-doctor pass gave the
  exemption shape, the deep-import fix and pkg-doctor's virtual-member hint; a Haiku pass found
  another agent's staged files leaking into its commit (`git commit -- <paths>` now). Nothing else
  would have surfaced these: the agents' final reports go to a caller who is not editing skills.
- *Where they were noise:* commit and board passes, 14 of 25 reports. Mostly "it just worked" and
  the same three questions repeated across passes, answered once in the skill the first time.
- *Decided:* keep them, written only when a skill got in the way; ceremony passes report back to
  their caller instead. `.devnotes/reports/` holds only open reports: each is fixed, ticketed,
  folded here or closed with no change, then deleted (git history keeps it). An agent changing a
  skill reads the reports that name it; past about ten, the next session triages. All 25 deleted
  in this pass (`261106-workflow-diagnostics-triage`).

## 2026-11-06: a CLI framework for the shared tools

- Owner: "CLI tools in vibes repo should adopt a CLI framework ... Pick something modern and
  light and easy and try not to have it eat the world ... (citty is maybe a good one?) ... We want
  to be able to configure the routes and keep the features self contained." The four CLIs
  (`code-rules`, `pkg-doctor`, `vibes-hooks`, `vibes-publish`) moved to gunshi; the Python
  template uses cyclopts. New skill `cli-feature`; `pkg-doctor new ts-cli|py-cli`; text-geometry
  has `tools/example-cli-ts` and `tools/example-cli-py`.
- *Probe the edge cases before choosing.* citty looked right on paper (35 KB, lazy commands, the
  owner's pick) and failed the first probe: `--bogus`, a missing value and an extra argument all
  pass silently, the same class of bug as pkg-doctor's hand-rolled parser. Ten argv cases in a
  scratch project per framework took minutes and decided it.
- *Every framework left something to the caller.* gunshi: exit codes, stderr for validation
  messages, extra positionals, and a mutable `lazy()` (two routes sharing one loader share a
  name). The answer is one standard entry, written once in `pkg-doctor new ts-cli` and copied, not
  a shared runtime package: a customer's tool should not need vibes-repo at runtime.
- *Lazy routes made the hook faster.* `vibes-hooks post-commit` 91 to 85 ms, the usage path 66 to
  50 ms (Node 24.11); `yarn` itself is about 230 ms of every hook run, the next place to look if
  hook time matters.
- *A template is proven by generating it into a real repo*, not by its unit tests: the first
  run found `yarn <bin>` does not reach a workspace's own bin (now `new ts-cli` adds the root
  devDependency), a too-long generated line, and a code-rules warning on a one-command
  `commands/` folder (now exempt).

## 2026-11-07: loose mode for legacy repos (example-legacy as the canary)

- Owner (2026-11-06): "For these kinds of legacy repos where there are many many policy
  violations you take the approach of policing new work and defining clearly where the refactor
  boundaries are." Built as three opt-in pieces on the existing tools, no mode flag: a baseline
  that only shrinks (`code-rules baseline --init`, `pkg-doctor baseline --init`), `off` entries
  with a required reason and ticket, and `--changed`/`--staged`; plus Deno members read as
  workspaces and `vibes-hooks install --runner node` for a repo without Yarn.
- *Seeing the repo comes before relaxing it.* Reading `deno.json` and manifest-less folders took
  example-legacy from 505 to 1,438 code-rules errors: the tools had been under-reporting by two thirds. A
  loose mode built on the old view would have baselined the wrong debt.
- *Baseline by stable keys, not messages.* Each finding is recorded as `<rule> <key>` (`deep
  <specifier>`, the line count for size), so rewording a message never turns debt into new
  errors across hundreds of files.
- *Measure a live repo through `--config`.* Pointing both tools at a config and baseline in
  scratch gave example-legacy's real numbers (2,109 code-rules entries, 136 pkg-doctor) with nothing
  written there; its `git status` was the same before and after.
- *Running the new code on the customer found the bugs the unit tests missed:* a workspace
  compared by object identity (article-corpus "imported itself" 87 times), git-ignored build
  output counted as source, `fix` registering a uv member whose rule was off, a `--config` typo
  silently meaning strict mode, and a bucket-named module of my own (`commands/shared.ts`).

## 2026-11-07: moving tickets, and summaries from slugs

- *Closing or parking a ticket is where delegates break the board.* Three example-ml reports
  in one day: agents wrote throwaway mover scripts, and two bulk `sed` link fixes over `.devnotes`
  rewrote `board.md` (a `grep -v '^./board.md'` exclusion missed because `grep -rl` prints no
  `./`). Changed `board-upkeep`: list hits with `grep -rln`, edit each with the editor, check
  `git diff --stat`, and loop over the board's ticket links afterwards. A `devnotes move` tool
  was weighed and left out (patterns over wrappers); more mover scripts after this would argue
  for it.
- *Board rows written from slugs are wrong.* Two reports: board-upkeep delegates summarized new
  tickets from their ids without opening them, and one row was wrong. Changed `board-upkeep`:
  open each ticket you add or reword a row for.
- *Board-upkeep delegates check by eye what the skill's check does not cover.* One report: the
  link check named only `board.md`, so a new ticket's links and a label link went unchecked, and
  the template had no place for "open for the owner". Changed `board-upkeep`: the link check
  includes tickets (relative to `tickets/open/`); owner questions go in a last log line and
  under Waiting on the owner.

## 2026-11-07: package-declared tiers, slow as a smell, an e2e pathway

- Owner: "package makes a tests:slow promise if it needs it ... seriously consider the validity
  of a slow test. That's a real smell ... only keep if there a real need for it, not as a
  dumping ground for poorly written tests", and "e2e ... maybe deserves an e2e pathway".
- Changed `test-tiers` (slow is a narrow exception with a stated need; "takes 40 s" is a bug; a
  package declares `test:slow` or `test:e2e` itself; e2e in `e2e/` with Playwright on its own
  port), the command contract (one form per language for a package's command; root `test:slow`
  and `test:e2e` fan out), test-doctor, the work loop's finish, code-rules `root-fanout`,
  pkg-doctor `slow-script` and `e2e-script`, and text-geometry's example app (a Playwright smoke).
- *The colon trap.* The first root fan-out recursed without end: `yarn run` runs a colon-named
  script from the one workspace that declares it, and `foreach` skips nobody in that case, so a
  root `test:slow` fanning out to `test:slow` with no package declaring it re-ran itself in every
  workspace. A fan-out exists only beside a declarer; code-rules fails one without.
- *`vp run` is not a fan-out:* it fails when no package has the task, and `-r` includes the root.

## 2026-11-07: disk-upkeep's first use (example-legacy)

- Owner: "this is our first time applying that skill so we want to be sure we like what it's
  doing and refine it rather than obey something that doesn't align with reality or best
  practices." The agent ran it as a draft under test and wrote two reports; both changed
  `disk-upkeep`.
- *The first scan ranked the wrong things.* Hugging Face and uv caches topped the list; every
  model had a reader. Owner: "hugging face and uv are not the issue ... silence this false
  alarm." Model and package caches are now keep-and-ignore; the target is old, untouched
  research and model folders.
- *Measurement lied twice.* Per-folder `du` counted hard links in every folder, and 6 GiB of
  prunes moved `df` by nothing (Time Machine local snapshots, APFS clones). One `du` call, and
  logical bytes freed are the measure.
- *A full-path grep missed the readers* of a folder holding paid ledgers (the path was built
  from segments). Archiving now finds readers by segment and manifests and repoints them all,
  which is most of the work.
- *One ticket per item was too heavy* for 30 folders: one burndown ticket with a TSV row each.

## 2026-11-09: dogfooding the release ceremony

Five releases in one session (PRs #22-#28), measured for agent effort.

- *The ceremony was never the cost; the steps around it were.* First release: two denied
  delegate attempts, a stray announce commit on a dirty-tree refusal, a commit plan hand-edited as
  JSON. After the fixes: a delegate's commit pass in 4-7 commands, the ceremony to a
  ready-to-merge checkpoint in about 3 minutes, `--merge` from the main session in 10 seconds.
- *Approval is local to the conversation.* In auto mode a subagent cannot run the merge even with
  an allow rule; the owner's "yes" lives in the main session. So the tool then stopped at a checkpoint (since 2026-12-04 opt-in, `publish.checkpoint`; the owner found the stop unnecessary) and
  the main session merges: the agent drives, the tool owns the sub-steps, and control comes back at
  the decision point.
- *A flaky gate costs a whole round.* Tests green at the commit pass timed out at the ceremony's
  gate twice. They were end-to-end tests re-proving git; making the decisions pure and copying a
  template repo halved the suite (23 s to 11 s).
- *Delegated skill edits need a stricter brief.* Sonnet skipped the end-to-end read three times
  and twice dropped a rule's reason while trimming to the line budget. The brief now says a trim
  that removes a rule or its reason is a content change to flag. It skipped the read once more
  with that brief in hand, so skill rewrites customers depend on now go to Opus; Sonnet keeps
  devnotes, triage and pointers, where it was reliable.
- *Tickets are symptoms.* A review of 25 open tickets against the domain rubric reworked 10 and
  dropped 3 before any were built.
- *A commit's type is its release.* PR #31 shipped a feature (pin a host release as a set) and
  fixes (new-repo), but the coordinator's brief grouped them under `refactor(...)` headers, and
  the ceremony correctly versioned nothing. Recovered with hand-written changesets on the next
  branch. A move that also changes behavior gets its own `feat`/`fix` commit, or the group takes
  the strongest type in it; the commit plan cannot tell a move from a feature, so the brief must.
  Since the same day a content package (`"vibes": { "kind": "skills" }`) bumps a patch on `docs`,
  so skill prose is `docs(<skill>)` again, and `feat(<skill>)` is kept for a change customers act on.

## 2026-11-09: a published bin that did nothing

repo-doctor 0.11.0 shipped a `dist/cli.js` that only re-exported a chunk: pkg-doctor imports
`main` from repo-doctor's index, so the bundler moved `cli.ts` (guard included) into a shared
chunk, and `import.meta.main` was false in every customer install. `--help` printed nothing and
exited 0; a customer found it, not us.

- *The workspace never runs what customers run.* Our bins point at `src/cli.ts` and the
  published manifest swaps in `dist/`, so every test and every dogfood run exercised the source.
  What the build changes (chunking, the `publishConfig` swap) was untested.
- *Catch the cause in source when it has one.* The shape that breaks the build (a bin file that
  another module imports) is visible without building, so it became a pkg-doctor error,
  `bin-entry`, in the fast tier. A build-and-run smoke (`node dist/cli.js --help` per bin) would
  catch causes we have not named; it belongs in the release path (CI before publishing), not on
  every commit. Open question, not built.

## 2026-12-25: the document guide, tested on real documents

Setting: `doc-rework` was rewritten around the reader's purpose, then tried on three documents: a
package README, a skill and a devnotes project page. Helium medium wrote; a fresh Sonnet reader got
the old and the new version as A and B, without knowing which was which, and did the reader's tasks
with both.

- *All three readers chose the new version* and called the difference clear.
- *Guarding against lost facts was the wrong safeguard.* The old process kept a ledger of every fact
  and audited the draft against it, so each round put text back. Now the checker compares with the
  source only, and the lead reads one list of what was left out.
- *Writers keep what the fact sheet had.* Drafts grew between rounds (executor README 542 to 891
  words, the skill 707 to 1,051). A word limit would have cut the wrong things. What worked: every
  heading names the task it serves, and the editor does the tasks with the draft; what no task
  touched goes first.
- *A purpose card written by the writer leans toward the rewrite.* The lead writes or checks the
  card that a blind reader gets.
- *Not tested yet:* the last revision, which came out of these trials, has not had a blind
  comparison of its own.

Changed `doc-rework` (all of it) and removed `docs/documents.md`.
