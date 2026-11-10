# vibes.json (`vibes.schema.json`, `src/config.ts`, `src/schema.ts`, `src/homes.ts`)

One root file for the decisions about the repo that have no other home. Owner, 2026-11-07:
"Rely on natural configs for viteplus and whatever other decisions, do not gobble config that
naturally lives elsewhere, but add a config contract for the repo level decisions." JSON, not
TS: no code in repo config.

## Sections

| Key            | Required | What it holds                                                                 | Read by |
| -------------- | -------- | ----------------------------------------------------------------------------- | ------- |
| `kind`         | yes      | `standards`, `template`, `library`, `app`, `workbench`                        | agents-doctor, repo-create |
| `visibility`   | yes      | `private` (the default) or `public` (a future, explicit owner decision)       | cross-repo, agents-doctor |
| `publish`      | yes      | `strategy` (`none`, `tags`, `registry`), `push`, `remote` (`none`: no GitHub), `prs`, `destinations` | vibes-publish release, publish skill |
| `crossRepo`    | no       | `pin`: the backend (`git`, `index`) and index for `repo-doctor pin`           | repo-doctor pin |
| `apps`         | no       | per `apps/<name>`: `host`, `project`, `environments`, `docs`                  | vibes-publish release (web host stage) |
| `environments` | yes      | `<class>` or `<class>:<name>` entries with that class's facts                 | the no-op helper, job skills |
| `admission`    | no       | the booking `ledger`, `resources` (busy line, environment, sharedWith), docs  | work-loop (shared resources) |
| `archive`      | no       | `root` (`.archive`), `target`, docs                                           | toolchain storage |
| `index`        | no       | `models`: the model packages (name, path, docs)                               | model-package skill |
| `committed`    | no       | `maxMB` (default 1) and `exempt` globs added to the defaults (lockfiles, `.yarn/releases`) | repo-doctor check (`commit-size`) |
| `ageGate`      | no       | the age gate's opt-out: `disabled` (required, the reason) and `docs`; the gate is a default | repo-doctor check (`age-gate`) |
| `brands`       | no       | the brands the repo uses, by package name (pkg-doctor `docs/brands.md`) | repo-doctor check (`brand`); pkg-doctor `new`, `check`; publish `release` |

Facts per class (the schema has each): `local` memory, budget, reserve, disk floor,
accelerator, hosts; `worker` host (required), scheduler, queue, gpu, gpuMemoryGiB, sharedWith,
`lease`; `cloud` provider (required), budgetPerWeek (USD; per-job hourly caps stay in the job
files), `needsGo: true`; `ci` runners, workflows;
`app` docs only (targets are in `apps`); `agent` providers. Every entry may have `docs` (a
pointer, repo-relative or `~/`), `notes`, and `disabled` (the reason it is off; docs/no-op.md).

## Rules

- **The schema is the one source.** `validate` walks it (type, enum, const, properties,
  required, patternProperties, additionalProperties, items, minimum, minLength, `$ref`), so
  there is no second copy of the rules and no ajv to install. Unknown keys are errors.
- **The class names live in `src/classes.ts` and the schema's `environments` keys**; a test
  holds them equal, and the Python package's `CLASSES` too. A rename is those three lines.
- **Point, never copy.** `NATURAL_HOMES` maps the keys that belong elsewhere (`scripts`,
  `workspaces`, `tsconfig`, `ruff`, `slurm`, `partitions`...) to their home, so pkg-doctor can
  say where a copied key lives. A top-level `name` is the repo's (package.json); a model's
  `name` is not.
- **Reading never throws** on a bad file: `readVibesConfig` returns `missing`, a JSON error,
  or the schema errors by path; `vibesConfigOrUndefined` is for callers with a default.
