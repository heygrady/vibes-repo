---
title: "pkg-doctor pin: one tag for Python packages that depend on each other"
status: open
track: standards
created: 2026-11-08
updated: 2026-11-08
---

Found in football-scans' release rehearsal. Python packages from one host where one depends on another as a workspace (rig-core -> match-core) must be pinned at one tag, and `pin` does not choose it: football-scans pinned match-core with `--tag rig-core@0.2.0`.

Done on `fix/pkg-doctor-links`: `pin` of a TS tool adds the `npmScopes: <scope>` GitHub Packages block to `.yarnrc.yml` (shape from vibes-model's `.yarnrc.yml`), with a test. `link` with no `--to` now moves every member holding a pinned source.

Open: when the host's package declares a workspace dependency on another package that is also pinned, `pin` should pick the tag from the dependent (the tag both share), or warn when the tags differ. Needs a read of the host's pyproject workspace deps and a decision on which tag wins when versions differ.

## Done when

- `pin <name>` for a package with a workspace-dependent sibling pins both at one tag, or says why not; test beside "pins every member".

- 2026-11-09 (from a deleted flow report): a second tecmo snag. `embeddings@0.1.0` was tagged with `match-core = { git, tag = "rig-core@0.3.0" }` in its own pyproject (a wrong tag for match-core), so pinning it with `match-core@0.2.0` gave uv "conflicting URLs for match-core"; the producer needed `embeddings@0.1.1`. Suggest the pin step, or a release-first guard, check that a tagged link's own source pins agree with the batch being pinned. (`sameTags` ignoring the host repo is fixed.)
