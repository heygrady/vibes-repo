---
title: "A content package's docs commits bump a patch (the skills package first)"
status: closed
track: tooling
created: 2026-11-09
updated: 2026-11-09
---

**Diagnosis:** bad policy for one kind of package. The bump table (publish `docs/policy.md`) treats
`docs` as no release, which is right for code packages, but in a package whose product is its
content (`"vibes": { "kind": "skills" }`, `@heygrady/vibes-repo-skills`) a docs commit is the
product changing, and customers who pin it never see it. Workaround so far: typing skill prose
changes `feat(<skill>)`.

Owner (2026-11-09): "Yes. It's confusing otherwise." Asked what a docs-only package is based on:
it is an npm package with no code (a `package.json`, no `main`, no build), installed by Yarn,
which every vibes repo has at its root; the content is language-neutral.

Decided: the rule follows the package's kind, not a list of names. A content kind (today only
`skills`) bumps a patch on `docs`; code packages are unchanged.

## Done when

- [x] publish's plan bumps a content-kind package a patch for `docs` commits touching it; test
      beside the bump table tests; `docs/policy.md` and toolchain Versions say so.
- [x] The commit guidance stops recommending `feat(<skill>)` for prose (field notes line amended).

## Log

- 2026-11-09: filed from the owner's answer (board, Waiting on the owner).
- 2026-11-09: built on `feat/age-gate-and-docs-bumps`, tests first (beside the bump table: `tests/policy.test.ts`; also `pending.test.ts`, `hook.test.ts`, `changelog.test.ts`), gates green. publish `src/policy.ts`: `CONTENT_KINDS = ["skills"]`, the one list, and `bumpOf(commit, content)` gives `docs` a patch in a content package; `findPackages` marks a node package whose `"vibes": { "kind" }` is a content kind (`content: true`); `pendingFor` and the post-commit changeset pass use it, so a `docs(<skill>)` commit in `skills/` writes and commits `.changeset/skills.md` (verified by test); code packages are unchanged. The CHANGELOG lists such commits under Docs. `docs/policy.md` and toolchain `references/hooks-and-versions.md` (Versions) say so; `docs/field-notes.md` "A commit's type is its release" amended: skill prose is `docs(<skill>)` again. Closed (completed).
