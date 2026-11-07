# Explicit no-op in Python (`src/vibes_config/`)

Same contract as the TS helper; the spec is `packages/vibes-config/docs/no-op.md` and the rule
is the cli-feature skill's. Differences are only Python's:

- `detect_env(env, config, environ, hostname)` and `decide(command, plan, **options)` take the
  same options as keywords; `guard(command, plan, log=None, **options)` returns
  `(decision, exit_code)`.
- `find_vibes_config(start)` walks up from `start`: Python commands are often run from inside a
  package (`uv run`), where TS ones run from the root.
- `read_vibes_config` checks only that `environments` is an object; bad JSON raises ValueError.

The tests mirror the TS ones (`tests/test_no_op.py`) and hold `CLASSES` equal to the schema's
`environments` keys (`tests/test_config.py`, reading `../vibes-config/vibes.schema.json`).
