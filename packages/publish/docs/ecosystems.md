# Polyglot Ecosystems (`node`, `uv`, and `cargo`)

`@heygrady/publish` treats every language through one `Ecosystem` adapter interface
(`src/ecosystems/types.ts`). Conventional commit parsing, bump policy (`0.x` breaking → minor,
hand-written `.changeset/*.md` overrides), `CHANGELOG.md` generation, `<folder>@<version>` tags,
and GitHub Releases are **100% shared** across languages.

| Stage | Node (Yarn 4) | Python (`uv`) | Rust (`Cargo`) |
| --- | --- | --- | --- |
| **Manifest** | `package.json` (+ `deno.json` if versioned) | `pyproject.toml` (`[project]`) | `Cargo.toml` (`[package]`) |
| **Workspace deps** | `workspace:` in runtime/peer/optional deps | `[project]` runtime deps & extras | `[dependencies]` `path = "..."` |
| **Lockfile** | `yarn.lock` (`0.0.0-use.local`; no-op) | `uv.lock` (`uv lock --offline`, then online) | `Cargo.lock` (`cargo update --workspace`) |
| **Verification (`vibes-publish verify`)** | Manifest parity, `yarn pack`, isolated dep store, runtime `import`, `tsc` (`bundler` + `nodenext`), `bin --help` | `uv build --package <name>` into temp dir (when `[build-system]` is present) | `cargo check --workspace` (when `cargo` is installed) |
| **Distribution** | Topological `yarn npm publish` to GitHub Packages (`https://npm.pkg.github.com`) | Annotated `<folder>@<version>` git tags (consumers pin git source via `uv`) | Annotated `<folder>@<version>` git tags (consumers pin git source via `Cargo.toml`) |

## Opinionated Cargo Workspace Standard

When adding Rust to a Yarn/uv monorepo (such as `hexagonoids`'s `hexagonoids-wasm` /
`hexagonoids-napi`):

1. **Workspace layout:** Keep Rust crates under `crates/<name>` (or `packages/<name>`) and list
   them in a root `Cargo.toml` `[workspace] members = [...]`. Keep each crate's folder name unique
   across the entire repo so `<folder>@<version>` tags never collide with Node or Python packages.
2. **Versioning:** Declare an explicit `version = "0.1.0"` in each publishable crate's
   `[package]` table (rather than `version.workspace = true`) so `vibes-publish` can version crates
   independently from conventional commits. Set `publish = false` on internal/private crates so
   dependents do not cascade into them.
3. **Cross-language boundaries (WASM / N-API):** When a Rust crate compiles into a Node package
   (e.g. `.wasm` or `.node` copied into `packages/<ts-pkg>/dist/`), treat the Rust crate as an
   internal build producer (`publish = false` if not consumed as a crate directly) and commit
   changes that affect the JS consumer with a bumping commit touching the JS package (or wire the
   build into root `yarn build`).
4. **Lockfile & CI:** Commit `Cargo.lock` at the repo root. `vibes-publish version` refreshes it
   via `cargo update --workspace --offline` (falling back to online). `vibes-publish verify` runs
   `cargo check --workspace` when `cargo` is installed (explicit no-op when `cargo` is absent).
5. **Registry policy:** Internal and personal crates distribute by `<folder>@<version>` git tags
   (never auto-publishing to crates.io without an explicit owner decision).
