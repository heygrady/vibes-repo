# 0002: Packages across repos: link to develop, pin by tag to ship

- Status: decided (heygrady, 2026-11-06 and 2026-11-07)
- Date: 2026-11-07
- Ticket: `261106-standards-python-sharing`, `261107-standards-cross-repo`

## Context

Repos use each other's packages (a shared core from a model-hosting repo in downstream data and ML repos and
others), in both languages. Yarn has a link and publish story; uv has the pieces (editable path
sources, git sources) but no `link` command. Owner (2026-11-06): "For uv, follow uv
conventions." Owner (2026-11-07): "while working across repos, use `yarn link`" and uv's
equivalent; TS libraries go to GitHub Packages, private by default; "formalize how Yarn's link
and portal model maps onto uv, and make it easy in our tooling". Carrying Python on Yarn was
rejected. Then: git tags are the bridge for now; a private index (GitLab, pyx) later must be
configuration, not a rewrite.

## Decision

- **One verb set for both languages** in `repo-doctor`: `link`, `pin` (`unlink`), `links`,
  `rename`. A **link** is a local folder standing in for a package (TS: a `portal:` resolution;
  uv: an editable `path` source in the member that declares it). A **pin** is the portable form.
- **TS ships to GitHub Packages**, private, as `@heygrady/<repo>-<folder>`; a pin is a caret
  range.
- **Python ships as its git tag:** `{ git, tag = "<folder>@<version>", subdirectory }`. A
  package and its workspace siblings from one host pin as a set at one tag (uv refuses two URLs
  for one package). The index backend (`pin --backend index`) is configuration, ready, unused.
- **Links are for development.** A link is a `cross-repo-link` warning, never an error; the
  ceremony pins links before a PR (a local folder fails CI) and relinks after.

## Consequences

- Python consumers need git access to the host repo (`VIBES_REPO_GIT_TOKEN` in CI); no index to
  run or pay for.
- A Python pin is exact by nature; drift (`links`) and `pin --latest` keep pins from going stale.
- The tag name `<folder>@<version>` is shared with [0003](0003-versions-from-git-history.md): a
  package's folder name must be unique in its repo.
- Revisit when a Python package needs an outside consumer or version ranges: switch the backend
  to an index (one line in `vibes.json`).
