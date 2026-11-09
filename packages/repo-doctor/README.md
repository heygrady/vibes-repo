# repo-doctor

Repo-layer policy: what holds for a vibes-style repo as a whole, below any one package. Workspace
discovery, registration with Yarn and uv, and the repo's own rules move here from pkg-doctor, pass by
pass; pkg-doctor (the package layer) builds on it, and `pkg-doctor check` stays the one entry until
the move is done.

```sh
yarn repo-doctor --help
```

## What's here

- `src/workspaces.ts`: finding workspace folders (`findWorkspaceDirs`, `WorkspaceDir`): those under
  apps/, packages/ and tools/, plus any the root `workspaces` names by plain path (`skills`), with
  the kind a manifest records (`"vibes": { "kind": ... }`); and reading their files.
- `src/toml.ts`: just enough TOML for workspace manifests: sections, string arrays, table keys,
  and array edits that keep comments.
- `src/register.ts`: registering a workspace with uv (`registerPython`, `unregisterPython`,
  `dropMembers`) and a CLI's bin with the root (`registerBin`).
- `src/cli.ts`: the CLI shell, `--help` and `--version`. Its commands arrive as they move from
  pkg-doctor.

How to run it: [docs/run.md](docs/run.md).
