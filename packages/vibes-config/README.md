# @heygrady/vibes-config

The `vibes.json` contract: repo-level decisions that live nowhere else (repo kind, visibility,
publishing, deployment targets, environment classes, shared-resource admission, the archive
root, the index other skills read). Its Python twin is `packages/vibes-config-py`.

## What's here

- `vibes.schema.json`: the JSON Schema, the one source of the rules (`$schema` in a repo:
  `./node_modules/@heygrady/vibes-config/vibes.schema.json`).
- `readVibesConfig(root)`, `vibesConfigOrUndefined(root)`: read and validate `<root>/vibes.json`.
- `validate(value)`: every way a value breaks the schema, by path.
- `checkHomes(root, raw)`, `NATURAL_HOMES`: keys that belong in another file, and `docs`
  pointers that resolve to nothing (pkg-doctor reports them).
- `ENV_CLASSES`, `parseEnvName`, `declaredEnvironments`: the six classes and named instances.
- `detectEnv`, `decide`, `guard`: explicit no-op for environment-sensitive commands.

Docs: [docs/vibes-config.md](docs/vibes-config.md) (the contract),
[docs/no-op.md](docs/no-op.md) (the helper). Customers link it like the other standard tools
(vibes-repo `skills/repo-create/references/adopting.md`, 1a); `pkg-doctor` and `publish`
depend on it.
