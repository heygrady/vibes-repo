# Track: documents

**Purpose:** documents (skills, references, docs, devnotes, READMEs) organized like code: each
document a module with one domain, a clear reading path, a place for new facts, and routes to its
neighbours; sized to respect the next agent's context. **Status:** active (opened 2026-11-18).

## Scope

The `doc-rework` skill, which since 2026-12-25 owns the whole document standard: what a good
document is, content review, the kinds of documents, and how the process runs with workers. Not
here: what any one skill teaches (its own track).

## Now

- 2026-12-25: `doc-rework` rewritten and `docs/documents.md` folded into it. The process now starts
  from a purpose card and a content review, writes from the source, and checks facts against the
  source instead of against the old text. First use at scale: the neat-js READMEs. Next: a survey of
  `skills/` and `docs/` with the new content review, worst first.

## History

- 2026-11-18 (restart, Sonnet manager from football-scans): four contradictions settled and
  ten skill reworks installed and committed on `fix/worker-turn-limit` (toolchain commands split into
  ci/formatter-scope/apps; agent-workers, agy-jobs, work-loop, github-mode, disk-upkeep, sharing,
  cross-repo, code-organization); toolchain/SKILL.md not installed. `doc-rework` has `scripts/rig.py`.
  Next: the lead reads the ticket's restart log; a survey of the rest of `skills/` and `docs/`.
  vibes-model label-rig additions still need their own commit pass.

- 2026-11-18: opened from football-scans' block-type session; sol manages the rig and the policy
  work: [261118-documents-domain-hierarchy-and-length](../tickets/closed/261118-documents-domain-hierarchy-and-length.md).
- Owner's named launcher workaround resolves module discovery. Still blocked on 2026-11-18:
  actual terra launch fails with Codex `Operation not permitted`; quota also cannot write
  `~/.cache/rig-core/`. Stopped under the owner's explicit rule; no rework or audit started.
  See the ticket's sandbox snag. Resume the two policy docs, queue item 1, then the survey once
  worker runtime permissions are available; do not fix the dependency in this pass.
