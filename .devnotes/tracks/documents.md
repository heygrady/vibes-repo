# Track: documents

**Purpose:** documents (skills, references, docs, devnotes, READMEs) organized like code: each
document a module with one domain, a clear reading path, a place for new facts, and routes to its
neighbours; sized to respect the next agent's context. **Status:** active (opened 2026-11-18).

## Scope

The `doc-rework` skill and the document policy ([docs/documents.md](../../docs/documents.md));
the documents hierarchy and its promotion rules (document -> `references/*.md` ->
`references/<domain>/README.md` + its files -> its own skill or doc folder), the length policy
that mirrors the code policy, and the rig that applies them (hydrogen writes, terra audits,
hydrogen's second pass, sol manages). Not here: what any one skill teaches (its own track).

## Now

- 2026-11-18 (rig run, Claude manager from football-scans): `docs/documents.md` (hierarchy,
  promotion, router duty, length policy, thresholds provisional) and `skills/doc-rework/SKILL.md`
  (the rig) rewritten through hydrogen + terra + second pass; label-rig mining-pool additions in
  vibes-model. All uncommitted: commit passes in vibes-repo and vibes-model. Next: the survey queue
  in the ticket (fixes first, then `toolchain/references/commands.md`), one document per rig run.

- 2026-11-18: opened from football-scans' block-type session; sol manages the rig and the policy
  work: [261118-documents-domain-hierarchy-and-length](../tickets/open/261118-documents-domain-hierarchy-and-length.md).
- Owner's named launcher workaround resolves module discovery. Still blocked on 2026-11-18:
  actual terra launch fails with Codex `Operation not permitted`; quota also cannot write
  `~/.cache/rig-core/`. Stopped under the owner's explicit rule; no rework or audit started.
  See the ticket's sandbox snag. Resume the two policy docs, queue item 1, then the survey once
  worker runtime permissions are available; do not fix the dependency in this pass.
