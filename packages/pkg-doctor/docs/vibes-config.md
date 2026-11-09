# The vibes.json check (`src/rules/vibes.ts`)

`pkg-doctor` reads the root `vibes.json` with `@heygrady/vibes-config` (the schema and reader;
that package's `docs/vibes-config.md` is the contract) and reports at the root (`.`):

- **Missing:** a `vibes-config` error. pkg-doctor runs only in adopted repos, and every adopted repo has a `vibes.json` (`repo-create` writes it; adopting a repo adds one). Loose mode can waive it while a repo is mid-adoption.
- **Off the schema:** one `vibes-config` error per problem, named by its path
  (`environments.worker:5090.host is required`).
- **A natural home copied** (`workspaces`, `scripts`, `tsconfig`, `slurm`...): a `vibes-home`
  error naming where it lives instead, in place of the schema's bare "is not a known key".
  `vibes.json` points at those files and never copies them.
- **A `docs` pointer to nothing:** a `vibes-home` warning (a `~/` pointer into another repo may
  be on another machine).
- **Cross-checks** (warnings): an `apps` key or an `index.models` path with no folder; `apps`
  targets with no `app` class in `environments`; a `github-packages` or `py-index` destination
  with no `release:destinations` script in `package.json`.
- **The moved pin:** `pin` defaults moved from `pkg-doctor.json` to `vibes.json`
  `crossRepo.pin` (one home); a `pin` still in `pkg-doctor.json` is an error, since `pin` no
  longer reads it (repo-doctor `docs/links.md`).

Both rules can be turned `off` in loose mode like any other.
