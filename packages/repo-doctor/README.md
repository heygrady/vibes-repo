# repo-doctor

Repo-layer policy: what holds for a vibes-style repo as a whole, below any one package. Workspace
discovery, registration with Yarn and uv, the repo rules, links to other repos' packages, the
GitHub doctor, the machine's registry config, the storage doctor and new repos live here.
pkg-doctor (the package layer) builds on it, and `pkg-doctor check` stays the one entry: it runs
these rules and its own, with one baseline.

```sh
repo-doctor check                 # the repo layer's findings alone, strict (no baseline); exit 1 on errors
repo-doctor links                 # what this repo takes from other repos, linked and pinned
repo-doctor link ~/projects/other/packages/rig-core   # use another repo's package (into the member that declares it)
repo-doctor pin rig-core          # the portable form; a Python package with its host siblings, at one tag
repo-doctor pin --latest          # every pinned package behind its host checkout's newest tag
repo-doctor rename packages/x     # its published name, @heygrady/<repo>-x, on a first cross-repo customer
repo-doctor gh                    # the repo's GitHub side, read-only (--json, --repo; gh secrets, gh protect)
repo-doctor new-repo ~/projects/acme --name acme --keep ts,py   # a new repo from vibes-repo-example (--keep none)
repo-doctor registry              # ~/.yarnrc.yml and ~/.npmrc from one policy; dry run (--apply writes)
repo-doctor storage               # the storage doctor, read-only: .local and .archive assets (--json)
repo-doctor machine               # what the agent CLIs keep on this machine (--json; --prune [--apply])
```

The repo rules: [docs/check.md](docs/check.md). The machine's registry config:
[docs/registry.md](docs/registry.md). The machine check: [docs/machine.md](docs/machine.md). The storage doctor: [docs/storage.md](docs/storage.md)
(disk-upkeep skill). Links between repos, both languages: [docs/links.md](docs/links.md) (cross-repo skill). The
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
- `src/check.ts`: `checkRepo` and `fixRepo`, the repo layer's findings and fixes, over
  `src/rules/` (one file per family: `manifest`, `registration`, `members`, `hooks`, `links`,
  `repo-doctor-dep`, `vibes`, `yarnrc`, `age-gate`, `committed`: what may be committed) and `src/deps/` (`level`, `locks`; the exceptions, declared names and TS
  import scan pkg-doctor's orphan rules share). `src/finding.ts`: `REPO_RULES`, the `Finding`
  shape both doctors report, and its format.
- `src/age-gate/`: the age gate both levels share (`policy.ts` the days and floors, `scopes.ts`
  the routed scopes and exemptions, `yarn.ts` the repo's Yarn version, `dependabot.ts` the
  cooldown, `repo.ts` the repo's state and its fix).
- `src/registry/`: `registry` (`policy.ts` the one source; `plan.ts` the two files' plans and the
  write; `home.ts` the literal-token and drift reads the gh doctor's machine rows use; `yaml.ts`,
  `npmrc.ts` just enough of each format).
- `src/storage/`: `storage` (`asset.ts` the record, `table.ts` the tracked table, `check.ts` the
  walk and the findings).
- `src/machine/`: `machine` (`system.ts` the one interface to commands and files; `check.ts` the
  sizes and settings; `agy.ts`, `codex.ts`, `claude-temp.ts` one prune each).
- `src/links/`: `link`, `pin`, `links`, `rename` (`ops.ts` the verbs, `ts.ts` and `py.ts` per
  language, `hops.ts` a linked package's own links, `py-set.ts` and `py-agree.ts` the pin-as-a-set policy, `drift.ts`, `yarnrc.ts` the
  `.yarnrc.yml` the `yarn-github-scope` rule asks for).
- `src/gh/`: `gh` (`runner.ts` the one injectable door to `gh`; one module per family of rows).
- `src/new-repo/`: `new-repo` (`create.ts` runs it; `copy`, `prune`, `rename`, `reset`; the
  template's examples in `examples.ts`).
- `src/brands/`: the brand extension point both doctors and publish load (`api.ts` the `Brand`
  interface and `BRAND_API`; `load.ts` resolving the declared brands from the root, and the
  `brand` findings). The contract: pkg-doctor `docs/brands.md`.
- `src/skills/`: `.agents/skills` links into a skills package, and its catalog.
- `src/main.ts` (the route table and `main`) and `src/commands/`: the command line (gunshi); pkg-doctor's aliases call `main`. `src/cli.ts` is the bin alone: it only runs `main`, and nothing imports it.
