# Decisions (ADRs)

One short file per decision that every repo on the standard lives under: what we decided, why,
and what we gave up. A decision is how we stop re-arguing. Write one with the `record-decision`
skill.

**What goes here.** Choices that span repos or that the customers inherit: how releases work,
how packages cross repos, how versions are made. A choice inside one package stays in that
package's `docs/` as `Owner (YYYY-MM-DD): "..."` beside the rule it sets (the bump table in
`packages/publish/docs/policy.md` is the model); a choice inside one ticket stays in its log.
Skills never link here (a skill may not depend on `docs/`): the skill states the rule, the ADR
keeps the why.

**Customers link, not copy.** A customer repo that keeps ADRs records its own choices (its
adoption of the standard, its exceptions) and links these for the standard's.

- File: `NNNN-<slug>.md`, numbered in order, never renumbered.
- Status: `decided (<whose word>, <date>)` when written; `superseded by NNNN` later. `proposed`
  only for a stop-list item still waiting on the owner.
- Founding records (0001-0003) were written on 2026-12-04 from the tickets and logs where the
  owner decided them; their dates are the decisions' own.
- Not recorded yet, add when someone would otherwise re-argue them: the shared hot PR branch,
  commits by package, the model tiers.

## Template

```markdown
# NNNN: Title

- Status: decided (<whose word>, YYYY-MM-DD) | proposed | superseded by NNNN
- Date: YYYY-MM-DD
- Ticket: <ticket id>

## Context

What forces the decision; what we know; the owner's words, quoted.

## Decision

What we will do.

## Consequences

What gets easier, what gets harder, what we give up. What would make us revisit it.
```

## Index

| ADR                                       | Title                                                        | Status                       |
| ----------------------------------------- | ------------------------------------------------------------ | ---------------------------- |
| [0001](0001-release-in-ci.md)             | Release in CI: a version PR on `main`, landed by `land`      | decided (heygrady, 2026-11-09); version PR superseded by 0004 |
| [0002](0002-cross-repo-link-and-pin.md)   | Packages across repos: link to develop, pin by tag to ship   | decided (heygrady, 2026-11-07) |
| [0003](0003-versions-from-git-history.md) | Versions from git history; vibes-publish, not changesets     | decided (heygrady, 2026-12-04) |
| [0004](0004-lean-ci-one-release-run.md)   | Lean CI: versions on the PR, one release run, CI on PRs only | decided (heygrady, 2026-12-06) |
| [0005](0005-storage-lifecycle-and-friendly-tools.md) | Storage lifecycle across five volumes and friendly, autofix-first tools | decided (heygrady, 2026-12-16) |
| [0006](0006-drive-is-the-home-everything-else-is-a-budgeted-cache.md) | Drive is the home; every other disk is a cache with a budget | proposed (2026-12-25) |
| [0007](0007-publish-ci-modes-and-standalone.md) | Configurable publish CI modes (`auto` and `pr-version`), native topological publishing, and standalone `@heygrady/publish` | decided (heygrady, 2026-12-27); amends 0004 |
