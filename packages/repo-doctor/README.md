# repo-doctor

Repo-layer policy: what holds for a vibes-style repo as a whole, below any one package. Workspace
discovery, registration with Yarn and uv, links to other repos' packages, the GitHub doctor and
new repos live here; the repo's own rules move here from pkg-doctor pass by pass. pkg-doctor (the
package layer) builds on it, and `pkg-doctor check` stays the one entry until the move is done.

```sh
repo-doctor links                 # what this repo takes from other repos, linked and pinned
repo-doctor link ~/projects/other/packages/rig-core   # use another repo's package (into the member that declares it)
repo-doctor pin rig-core          # the portable form; a Python package with its host siblings, at one tag
repo-doctor pin --latest          # every pinned package behind its host checkout's newest tag
repo-doctor rename packages/x     # its published name, @heygrady/<repo>-x, on a first cross-repo customer
repo-doctor gh                    # the repo's GitHub side, read-only (--json, --repo; gh secrets, gh protect)
repo-doctor new-repo ~/projects/acme --name acme --keep ts,py   # a new repo from text-geometry (--keep none)
```

Links between repos, both languages: [docs/links.md](docs/links.md) (cross-repo skill). The
GitHub doctor: [docs/gh.md](docs/gh.md) (gh-repo skill). New repos:
[docs/new-repo.md](docs/new-repo.md) (repo-create skill). Skill links:
[docs/skills.md](docs/skills.md). How to run it: [docs/run.md](docs/run.md).

## What's here

- `src/workspaces.ts`: finding workspace folders (`findWorkspaceDirs`, `WorkspaceDir`): those under
  apps/, packages/ and tools/, plus any the root `workspaces` names by plain path (`skills`), with
  the kind a manifest records (`"vibes": { "kind": ... }`); and reading their files.
- `src/toml.ts`: just enough TOML for workspace manifests: sections, string arrays, table keys,
  and array edits that keep comments. `src/py-declared.ts`: a pyproject's declared distributions
  and external sources, PEP 503 names.
- `src/register.ts`: registering a workspace with uv (`registerPython`, `unregisterPython`,
  `dropMembers`) and a CLI's bin with the root (`registerBin`).
- `src/links/`: `link`, `pin`, `links`, `rename` (`ops.ts` the verbs, `ts.ts` and `py.ts` per
  language, `py-set.ts` and `py-agree.ts` the pin-as-a-set policy, `drift.ts`, `yarnrc.ts` the
  `.yarnrc.yml` the `yarn-github-scope` rule asks for).
- `src/gh/`: `gh` (`runner.ts` the one injectable door to `gh`; one module per family of rows).
- `src/new-repo/`: `new-repo` (`create.ts` runs it; `copy`, `prune`, `rename`, `reset`; the
  template's examples in `examples.ts`).
- `src/skills/`: `.agents/skills` links into a skills package, and its catalog.
- `src/cli.ts` and `src/commands/`: the command line (gunshi). pkg-doctor's aliases call `main`.
