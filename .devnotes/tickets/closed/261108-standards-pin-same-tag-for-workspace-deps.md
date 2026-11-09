---
title: "pkg-doctor pin: one tag for Python packages that depend on each other"
status: closed
track: standards
created: 2026-11-08
updated: 2026-11-09
---

**Diagnosis:** missing policy (what pinning a Python package means when its host has workspace siblings), not a tag-choosing heuristic. Found in football-scans' release rehearsal: rig-core depends on match-core as a workspace member, so both come from one host commit and must be pinned at one tag; `pin` does not choose it (football-scans pinned match-core with `--tag rig-core@0.2.0`).

The broad framing: a host release pins as a set. flow's `sameTags` already does this for a ceremony; `pin` should resolve a package's workspace siblings through the host's workspace graph and pin them together at one tag, and say why when the tags it is asked for disagree. A "pick the tag from the dependent" rule would be a workaround for the tag-per-package model. Also a release-time check in the host: a tagged package's own source pins (e.g. `embeddings@0.1.0` pinned `match-core` at `rig-core@0.3.0`, a wrong tag, which made uv report "conflicting URLs for match-core") must agree with the batch being pinned.

Done already on `fix/pkg-doctor-links`: `pin` of a TS tool adds the `npmScopes` block to `.yarnrc.yml`; `link` with no `--to` moves every member holding a pinned source.

## Done when

- [x] `pin <name>` for a package with a workspace-dependent sibling pins both at one tag, or says why not; test beside "pins every member".
- [x] A tagged package whose own pins disagree with the batch is refused at pin time (or at the host's release), naming both tags.

## Log

- 2026-11-09 (from a deleted flow report): the second tecmo snag, the wrong `match-core` tag in `embeddings@0.1.0`'s own pyproject, folded into the intro above. (`sameTags` ignoring the host repo is fixed.)
- 2026-11-09: reworked per the rubric review: reframed from a tag heuristic to pinning a host release as a set, plus a producer-side agreement check.
- 2026-11-09: built in repo-doctor (the links group moved there; `src/links/py-set.ts`, `py-agree.ts`, `docs/links.md`). `pin <name>` (`pinNamed`) reads the host's manifests at the tag and pins, with the package, each of the consumer's packages from that host that it depends on or that depends on it (through the host graph), at one tag through `pinMany`: `--tag` when given, else the newest tag of the set's dependent; two dependents whose newest tags are different commits are refused, naming both, asking for `--tag`. `pin --latest` moves a Python package with its set the same way. `pinMany` (so `pin`, `pin --latest` and the flow ceremony) refuses, restoring every manifest and naming both tags, a split set or a tagged package whose own pyproject pins a package at another tag than the batch. Tests beside "pins every member" (`tests/links/ops.test.ts`), plus `pin-many.test.ts` and `pin-latest.test.ts`. flow's `sameTags` is unchanged and agrees with it; it could now defer to `pinSet` (follow-up, not done).
- 2026-11-09: shipped in repo-doctor 0.3.0 (PR #31/#32). Closed (completed).
