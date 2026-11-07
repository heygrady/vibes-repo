# vibes.json: the repo config

One root file for decisions that are about the repo and live nowhere else (owner, 2026-11-07:
"do not gobble config that naturally lives elsewhere"). JSON with a `$schema`, never code. The
schema and reader are vibes-repo `packages/vibes-config` (`vibes.schema.json`; the contract in
its `docs/vibes-config.md`); `pkg-doctor` validates the file on every `yarn check`.

## Sections

| Key            | Holds                                                                                   |
| -------------- | --------------------------------------------------------------------------------------- |
| `kind`         | `standards`, `template`, `library`, `app` or `workbench` (a data repo)                  |
| `visibility`   | `private` (default) or `public` by the owner's decision; packages take it (cross-repo)  |
| `publish`      | `strategy` (`none`, `tags`, `registry`), `push` (the backup), `remote`, `destinations`  |
| `crossRepo`    | `pin`: `pkg-doctor pin`'s backend (`git`, `index`) and index name                       |
| `apps`         | per `apps/<name>`: `host` (cloudflare, vercel, firebase...), `project`, `environments`  |
| `environments` | the classes the repo supports, `<class>` or `<class>:<name>`, with the facts a job needs |
| `admission`    | shared resources: the booking `ledger`, each resource's busy line and environment       |
| `archive`      | the archive `root` (`.archive`) and its `target` ([storage.md](storage.md))             |
| `index`        | entries other skills read: `models` (the model-package skill)                           |

## Environment classes

Adopted 2026-11-07, pending the owner's review. A repo may have several of a class under names
(`worker:5090`, `worker:lab`).

| Class    | What                                              | Promise                                          | Facts                                     |
| -------- | ------------------------------------------------- | ------------------------------------------------ | ----------------------------------------- |
| `local`  | the developer's machine                           | immediate; memory-capped; shared by sessions     | memory, budget, reserve, disk floor, hosts |
| `worker` | a job server you own on the tailnet               | queued, minutes                                  | host, scheduler, queue, gpu, sharedWith   |
| `cloud`  | rented compute placed on demand (RunPod)          | minutes to place, billed per hour, needs a go    | provider, priceCeilingPerHour, `needsGo`  |
| `ci`     | checks and gates (hooks, workflows)               | seconds; never heavy                             | runners, workflows                        |
| `app`    | a deployed app's runtime                          | request time; reads published data; never trains | (targets are in `apps`)                   |
| `agent`  | hosted model calls by CLI or SDK (Codex, agy, Claude SDK) | per request; spends a quota              | providers                                 |

Commands that depend on the class declare what they do in each (cli-feature skill, Explicit
no-op).

## Not in it

Anything with a natural home: names, versions, scripts and workspaces (`package.json`,
`pyproject.toml`), locks, tsconfig, Vite+ (`vite.config.ts`: fmt, lint, test), ruff, pytest and
ty settings, loose-mode `off` entries (`code-rules.json`, `pkg-doctor.json`), changesets, the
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
tools (`docs/adopting.md`, 1a); `pkg-doctor` and `vibes-publish` need it linked anyway.
