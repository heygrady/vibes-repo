# Sharing across repos

- Skills and standards: symlinks to vibes-repo (its `docs/adopting.md`).
- **TS packages** follow Yarn's conventions and stay compatible with `yarn pack`/`yarn npm publish`
  and `yarn link`. Inside the repo, internal dependencies are `"workspace:*"` (pack and publish
  rewrite it to the real version; pkg-doctor's `node-internal-dep` requires it), so a shared
  package depends on another shared package normally, not as an optional peer. A customer uses
  them with `yarn link --private <path>` (a `portal:` resolution in `resolutions` plus a `"*"`
  devDependency). A linked package's own `workspace:*` descriptor resolves through the
  customer's `resolutions` entry for the dependency, so **link a package together with
  everything it depends on** (git-hooks needs publish); linking one alone fails with
  `Workspace not found`. Verified with a scratch customer (`yarn install`, then importing the
  linked package).
- **Python packages** follow uv's conventions. Inside a repo: `[tool.uv.sources] x = { workspace
  = true }` (and `dependencies = ["x"]`). Across repos for local development: a path source,
  `x = { path = "../other/packages/x", editable = true }`. Published: from an index, by version.
  No shared Python package exists yet, so no code is written for this.

