---
name: domain-review
description: Cross-layer domain review and systemic burn-down for vibes-style monorepos - finding mixed, hidden and shadow domains that pressured earlier code into compromises (dropped or mutated IDs, middle-format churn, magic sentinels, silent fallbacks, duplicated mechanics, downstream echoes), using parallel read-only researchers to catalog every occurrence, sequencing dependency-ordered wave burn-downs with green checkpoints, and running a post-polish echo audit. Use when doing a "domain review", hunting systemic bugs across layers, noticing entities or IDs mutating through the stack, after a big feature lands, or before a major release.
---

# Domain review

A domain review looks across the seams of a codebase to find **systemic compromises** — places
where a missing dependency edge, unowned domain, or legacy assumption pressured earlier code into
workarounds that then rippled through every downstream layer.

**Why:** Local bug fixes patch the leaf while the root pressure stays intact. An agent that cannot
import a canonical ref drops an ID; the next layer invents a name-based key to work around the
missing ID; a third layer invents a sentinel string when the name is blank; a fourth layer patches
the raw payload back in so write verification still works. Fixing the domain boundary once removes
the entire chain of hacks.

- **References:**
  - Read [references/pattern-catalog.md](references/pattern-catalog.md) for concrete before/after
    examples of each pattern class, the domain blocker that caused it, and how the fix works.
- **Neighbours:** Read [code-organization](../code-organization/SKILL.md) and its
  [hidden-and-shadow-domains.md](../code-organization/references/hidden-and-shadow-domains.md) for
  package ownership rules; [package-create](../package-create/SKILL.md) when a shadow domain needs
  its own workspace; [delegate](../delegate/SKILL.md) for choosing worker tiers and writing briefs;
  [work-loop](../work-loop/SKILL.md) and [commit-everything](../commit-everything/SKILL.md) for
  tickets, repo jobs, and atomic commits.

## Why these bugs exist (domain pressure)

Every recurring bug pattern has a structural cause. Before fixing a symptom, ask **what blocked the
original author from doing it cleanly**:

- **Missing package edge (mixed or hidden domain):** Package B needed a type or rule owned by
  Package A, had no dependency edge to A, and copied a local approximation instead. Over time the
  copy drifted into 3–5 incompatible shapes across the repo.
- **Unowned shared mechanic (shadow domain):** Paging, bucketing, response envelopes, text
  matching, ID resolution, or write verification had no owner, so every caller re-implemented a
  slightly different version—and each missed a different edge case.
- **Legacy assumption baked into a contract:** An early shortcut (hardcoded timezone, v1.0 endpoint
  that ignores filters, synthetic `"Unknown"` / `"User #N"` fallback, eager display string inside a
  normalizer) became an implicit contract that downstream callers had to work around.

Fix the blocker first (add the edge, extract the contract, drop the sentinel), then remove every
workaround in the same wave.

## The six pattern classes to hunt for

1. **Identity & keying drift:** Entity IDs dropped, coerced (`"" -> 0`), mutated across stages, or
   split into shadow `*_id` + `*_name` pairs; downstream code re-keying or joining by display name
   instead of ID.
2. **Middle-format churn & entity mutation:** The same entity reshaped 3–4 times across layers
   (`Raw -> Normalized -> Card -> WorkItem -> Payload`); eager display formatting baked into domain
   normalizers instead of the rendering edge; write-path helpers (like blank-strippers) mutating
   canonical records so write responses no longer match read responses.
3. **Fallback footguns & magic sentinels:** `"unknown"`, `"Unassigned"`, `id: 0`, `"Item #N"`,
   `"(no title)"`, or silent `[]` / `0` returned on failed reads instead of honest `null` plus a
   structured completeness/error report; silent defaults (timezone, locale, page total) instead of
   reporting what was assumed or unknown.
4. **Shadow & hidden mechanics:** The same technique re-implemented across files (paging, grouping,
   error classification, response envelopes, ID-or-number lookup, post-write checks) or centralized
   poorly so callers have to work around it.
5. **External boundary & protocol blind spots:** Guessing at upstream API/data contracts instead of
   verifying them—missing view/compact params, delta filters (`updated_at`), option/lookup endpoints
   for valid IDs, redirect auth stripping, streaming memory caps, or schema contract tests.
6. **Downstream echoes (one step deeper):** A fix landed in layer N, but layer N+1 still patches
   around the old bug, drops a newly added honesty field (`time_zone_note`, `truncated`,
   `not_saved`), or misses a cache/invalidation/config hook (e.g. a `scheduled()` handler with no
   cron trigger in config).

## The repeatable 5-phase workflow

### Phase 1: Cross-layer diagnosis

Read across the stack in one pass—never audit one package in isolation, because entity mutation and
dropped IDs only show up at package boundaries.

1. Read the repo's ownership map (`AGENTS.md` / `docs/code-organization.md`) and recent devnotes.
2. Trace 2–3 core entities end-to-end from source/wire format → domain normalizer → composition/rollup
   layer → app/CLI output. Note every place an ID disappears, a type is re-declared, a fallback is
   invented, or a read/write helper is copied.
3. Classify each finding as **mixed**, **hidden**, or **shadow** domain, and note the blocker that
   caused it.

### Phase 2: Parallel research fan-out

When a pattern looks widespread or touches external contracts, do not guess from one file—fan out
2–3 **read-only researchers** (mid-medium tier, e.g. Helium Medium) in parallel, each owning one
concrete question:

- **Internal spread:** every file/caller that implements or drops a pattern (e.g. every list tool
  envelope, every `.catch()`, every entity normalizer).
- **External/platform surface:** every endpoint, schema, view parameter, delta filter, or lookup
  option that could eliminate guesswork or payload bloat.
- **State/cache/invalidation interactions:** how keys, TTLs, topics, and triggers line up across
  reads and writes.

Require each researcher to return a Markdown table with exact `file:line` evidence, recommended
action, and confidence (`verified` vs `needs live check`).

### Phase 3: Document & sequence into dependency-ordered waves

Write one ticket in `.devnotes/tickets/open/` with:
- The findings grouped by pattern class and the research catalogs.
- The exact target contracts (types, signatures, honesty rules—no shims or aliases).
- A **wave plan ordered strictly bottom-up along the dependency graph**:
  1. **Wave 1 — Leaf & contract packages** (parallel, strictly disjoint folders).
  2. **Wave 2 — Domain packages** (consume Wave 1 contracts; delete local copies).
  3. **Wave 3 — Composition / rollup / pipeline packages** (consume Wave 2; unify cross-domain logic).
  4. **Wave 4 — App / CLI / smoke tools** (wire thin edge, unify envelopes, update contract tests).

Never let two parallel workers edit the same package or let a downstream worker start before its
upstream contract wave is green.

### Phase 4: Wave burn-down with green checkpoints

Run each wave with high-capability workers (e.g. Neon Medium) briefed with:
- Strict directory ownership ("own ONLY `packages/foo/`").
- Exact upstream signatures already landed in the workspace.
- Concrete **gotchas** from earlier passes or live runs (so workers don't repeat known traps).
- Required verification (`check` + package `test` green before reporting).

After each wave lands green:
- Run repo-wide `check`, `test`, and build if needed.
- Commit atomically by package (`commit-everything`) before starting the next wave. Small green
  checkpoints keep diffs reviewable and make regressions trivial to isolate.

### Phase 5: Post-polish echo sweep

After the burn-down finishes, run one fast final fan-out of **2–3 read-only auditors** (mid-medium
tier) hunting specifically for **echoes one step deeper or adjacent** in both new and untouched code:

- **Entity & honesty auditor:** any remaining dropped IDs, synthetic strings, failed reads
  coalescing to `[]`/`0`, or dropped metadata (`truncated`, `time_zone_note`, `not_saved`).
- **Write & boundary safety auditor:** contract-test gaps, error-swallowing mismatches, streaming /
  memory / redirect / auth limits, unhoisted schemas, file-size warnings.
- **State, cache & config auditor:** write→read invalidation parity, missing config wiring (crons,
  bindings, routes), key-format edge cases.

Fix the real bugs caught in one short cleanup pass and commit; leave low-value nits noted, not
over-engineered.

## When to stop

Stop refactoring when:
- Canonical entity IDs and types flow untouched from source to edge.
- Every shared mechanic has one clear owner and callers stop working around it.
- Failures, truncations, and assumptions are surfaced honestly (`null` + report), never disguised.

Past that point, **external contract verification** (checking against real schemas, live data, or
production/sandbox smoke runs) has far higher leverage than another internal refactor.

## Diagnostics

If the repo's `AGENTS.md` says `Diagnostics: on`, end with the diagnostic turn
([work-loop/references/diagnostics.md](../work-loop/references/diagnostics.md)).
