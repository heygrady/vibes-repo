# vibes-config (Python)

The Python twin of `@heygrady/vibes-config` for Python commands: read `vibes.json` and decide
what an environment-sensitive command does here (explicit no-op). Full validation against the
schema is pkg-doctor's; this reads what commands need.

## What's here

- `read_vibes_config(root)`, `find_vibes_config(start)`: the config as a dict, or None.
- `declared_environments(config)`, `CLASSES`, `parse_env_name`: the six classes and instances.
- `detect_env`, `decide`, `guard`: the same rules and messages as the TS helper.

Docs: [docs/no-op.md](docs/no-op.md). Consumers link it with a uv editable path source
(`repo-doctor link ~/projects/vibes-repo/packages/vibes-config-py`): vibes-repo has no remote,
so there is no portable pin yet (cross-repo skill).
