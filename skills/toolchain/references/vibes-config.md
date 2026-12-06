# vibes.json: the repo config

One root file for decisions that are about the repo and live nowhere else (owner, 2026-11-07:
"do not gobble config that naturally lives elsewhere"). JSON with a `$schema`, never code. The
schema and reader are vibes-repo `packages/vibes-config` (`vibes.schema.json`; the contract in
its `docs/vibes-config.md`); `pkg-doctor` validates the file on every `yarn check`.

## Sections

| Key            | Holds                                                                                   |
| -------------- | --------------------------------------------------------------------------------------- |
| `kind`         | `standards`, `template`, `library`, `app` or `workbench` (a data repo)                  |
| `visibility`   | `private` (default; private repos get private packages) or `public`, a future decision |
| `publish`      | `strategy`, `destinations`, and the github stage: `push`, `remote` (`none` opts out of GitHub), `prs` (GitHub mode: the ceremony versions on its PR, CI tags and publishes on `main`) |
| `crossRepo`    | `pin`: `repo-doctor pin`'s backend (`git`, `index`) and index name                      |
| `apps`         | per `apps/<name>`: `host` (cloudflare, vercel, firebase...), `project`, `environments`; the web host stage |
| `environments` | the classes the repo supports, `<class>` or `<class>:<name>`, with the facts a job needs |
| `admission`    | shared resources: the booking `ledger`, each resource's busy line and environment       |
| `archive`      | the archive `root` (`.archive`) and its `target` ([storage.md](storage.md))             |
| `index`        | entries other skills read: `models` (the model-package skill)                           |
| `committed`    | what may be committed: `maxMB` (default 1) and `exempt` globs beyond lockfiles ([storage.md](storage.md)) |
| `ageGate`      | the age gate's opt-out: `disabled` (the reason), `docs`; a default, so only turning it off is written ([sharing.md](sharing.md), The age gate) |
| `brands`       | the brands the repo uses, by package name: each adds package kinds, rules keyed by kind, release steps per environment and its skills; installed like any tool (pinned, or linked), and one not installed is an error (vibes-repo pkg-doctor `docs/brands.md`) |

## Environment classes

Kept by the owner, 2026-11-07 ("good names, keep"). A repo may have several of a class under names
(`worker:5090`, `worker:lab`).

| Class    | What                                              | Promise                                          | Facts                                     |
| -------- | ------------------------------------------------- | ------------------------------------------------ | ----------------------------------------- |
| `local`  | the developer's machine                           | immediate; memory-capped; shared by sessions     | memory, budget, reserve, a raised disk floor, hosts |
| `worker` | a job server you own on the tailnet               | queued, minutes                                  | host, scheduler, queue, gpu, sharedWith, lease |
| `cloud`  | rented compute placed on demand (RunPod)          | minutes to place, billed per hour, needs a go    | provider, budgetPerWeek, `needsGo`        |
| `ci`     | checks and gates (hooks, workflows)               | seconds; never heavy                             | runners, workflows                        |
| `app`    | a deployed app's runtime                          | request time; reads published data; never trains | (targets are in `apps`)                   |
| `agent`  | hosted model calls by CLI or SDK (Codex, agy, Claude SDK) | per request; spends a quota              | providers                                 |

Any entry may say `disabled: "<reason>"` (declared but off: the no-op helper refuses it with
that reason; e.g. a cloud provider disabled while a worker covers the jobs), and a worker `lease:
true` (it may go away: a job that needs it gets a notice). The commit hooks run their gates with
`VIBES_ENV=ci`. Commands that depend on the class declare what they do in each (cli-feature skill,
Explicit no-op).

## Not in it

Anything with a natural home: names, versions, scripts and workspaces (`package.json`,
`pyproject.toml`), locks, tsconfig, Vite+ (`vite.config.ts`: fmt, lint, test), ruff, pytest and
ty settings, loose-mode `off` entries (`code-rules.json`, `pkg-doctor.json`), version overrides in `.changeset/`, the
Slurm config. `vibes.json` names them with a `docs` pointer when a job needs to find them;
`pkg-doctor` says where a copied key lives (`vibes-home`). Rules and protocols stay in
`AGENTS.md` and the repo's docs; `vibes.json` holds the facts they act on.

## Example

```json
{
  "$schema": "./node_modules/@heygrady/vibes-config/vibes.schema.json",
  "kind": "library",
  "visibility": "private",
  "publish": { "strategy": "tags", "push": false, "destinations": ["tags"] },
  "environments": {
    "local": { "memoryGiB": 24, "reserveGiB": 6, "accelerator": "mps" },
    "ci": { "runners": ["hooks"] }
  }
}
```

The `$schema` path resolves once `@heygrady/vibes-config` is linked like the other standard
tools (repo-create `references/adopting.md`, "Link the packages"); `pkg-doctor` and
`vibes-publish` need it linked anyway.
