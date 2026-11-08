# repo-create: snags starting vibes-package (2026-11-08)

- `new-repo --keep` needs at least one example; a repo with no workspaces had to delete `example-py` and hand-edit the root `pyproject.toml` (dependencies, members, sources). A `--keep none` would save that.
- The new AGENTS.md still carried app text (Astro check, `yarn dev` operator paragraph, Deno note); code-rules failed `agents-md` on `yarn dev` and the 150-line budget. The report's "still naming dropped example" list did not include the `yarn dev` line.
- The vibes-hooks first commit in a fresh repo stages and commits the whole tree, so atomic commits for the root commit are not possible; the message must describe everything.
- `uv`/`yarn check` print a VIRTUAL_ENV mismatch warning when run from another repo's shell (noise).
