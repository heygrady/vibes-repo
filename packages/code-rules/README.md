# code-rules

The mechanical checks behind the `code-organization` skill: file size, entry files, folder shapes,
import boundaries, dependency direction and the ownership map, for TypeScript and Python
workspaces under `apps/`, `packages/`, `tools/` and `templates/`. Ported from stock-vibes.

```sh
yarn check:rules        # "code rules: ok", or each finding with its rule and severity
```

- **Errors fail the check:** a file over 500 lines (unless `code-rules.json` records why), relative
  or deep imports into another workspace, importing an undeclared workspace, a package depending on
  an app or tool, dependency cycles.
- **Warnings do not:** a file over 300 lines, re-exports or code outside entry files, a folder
  wrapping one module, bucket names (`utils`, `helpers`...), a workspace missing from the ownership
  map.

## Using it in a repo

```sh
yarn link ~/projects/vibes-repo/packages/code-rules
```

Then `"check:rules": "code-rules"` in the root `package.json`, added to `check`. It checks the
directory it runs in. Optional `code-rules.json` at the repo root:

```json
{
  "ownershipDoc": "AGENTS.md",
  "sizeExemptions": { "packages/x/src/big.ts": { "max": 650, "reason": "one solver loop" } }
}
```

Without `ownershipDoc` the map is looked for in `docs/code-organization.md`, then `AGENTS.md`; with neither, the hint names `AGENTS.md`.

## Layout

- `src/check.ts`: `checkRepo(root)` runs every rule; `src/cli.ts` (gunshi) and
  `src/commands/check.ts` print and set the exit code ([docs/run.md](docs/run.md)).
- `src/rules/`: one file per rule (`size`, `entry-files`, `folders`, `imports`, `dependencies`,
  `ownership`).
- `src/workspaces.ts`, `src/sources.ts`, `src/syntax.ts`: finding workspaces, their files and
  their imports.
