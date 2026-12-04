# vibes-config (Python)

The Python twin of `@heygrady/vibes-config` for Python commands: read `vibes.json` and decide
what an environment-sensitive command does here (explicit no-op). Full validation against the
schema is pkg-doctor's; this reads what commands need.

## What's here

- `read_vibes_config(root)`, `find_vibes_config(start)`: the config as a dict, or None.
- `declared_environments(config)`, `CLASSES`, `parse_env_name`: the six classes and instances.
- `detect_env`, `decide`, `guard`: the same rules and messages as the TS helper.

Docs: [docs/no-op.md](docs/no-op.md). Consumers pin it as a git source at its
`vibes-config-py@<version>` tag in [heygrady/vibes-repo](https://github.com/heygrady/vibes-repo)
(`repo-doctor pin`), and link a local checkout only for active development (`repo-doctor link`;
cross-repo skill).
